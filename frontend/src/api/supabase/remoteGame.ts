import type { SupabaseClient } from "@supabase/supabase-js";
import type { GameAction } from "@mafia/shared/actions";
import { nightStepDueAt } from "@mafia/shared/engine";
import type { PlayerView } from "@mafia/shared/view";
import { gameApiFrom } from "../actionApi";
import type { GameApi } from "../gameApi";
import { AuthLostError } from "./call";
import type { GameCall } from "./call";

// 생각 시간이 끝난 뒤 시간 확인을 보내기까지 더 기다리는 시간. 폰마다 달리 해 한꺼번에 몰리지 않게 한다.
const TICK_SPREAD_MS = 300;
// 시간 확인을 보냈는데도 넘어가지 않았으면 다시 보내기까지 기다리는 시간
const TICK_RETRY_MS = 700;
// 그래도 안 넘어가면 이만큼만 다시 보낸다. 그 뒤는 안전 확인(아래)에 맡긴다.
const TICK_RETRY_LIMIT = 20;
// Realtime 알림을 놓쳤을 때를 대비해 내 화면 데이터를 다시 읽는 간격 (함수 호출이 아니라 DB 읽기)
const SAFETY_REFRESH_MS = 10_000;
// 화면이 켜져 있는 동안 "아직 있어요" 신호를 보내는 간격. 신호가 끊기면 대기실은 3분 뒤 방이 지워진다.
const HEARTBEAT_MS = 60_000;

type ViewRow = { room_code: string; view: PlayerView | null; version: number };

type RemoteGameOptions = {
  client: SupabaseClient;
  call: GameCall;
  userId: string;
  roomCode: string;
  // 방을 만들거나 들어갈 때 받은 내 화면 데이터
  initial: { view: PlayerView; version: number; serverNow: number };
  // 내보내졌거나 나가서 방에 더는 없을 때
  onLeft: () => void;
};

export type RemoteGame = GameApi & { dispose: () => void };

// 방 안에서 화면이 쓰는 GameApi의 Supabase 구현.
// 내 화면 데이터는 서버 응답과 Realtime 두 길로 오고, 저장 버전이 더 새것만 받아들인다.
export function createRemoteGame(options: RemoteGameOptions): RemoteGame {
  const { client, call, userId, roomCode, onLeft } = options;
  const listeners = new Set<() => void>();
  // 서버 시계 - 폰 시계. 화면 데이터의 마감 시각을 폰 시계로 바꿀 때 쓴다.
  let offset = options.initial.serverNow - Date.now();
  let version = 0;
  let view = options.initial.view;
  let tickTimer: ReturnType<typeof setTimeout> | undefined;
  // 시간 확인을 보내려고 기다리는 중인지. 다시 보내기를 다 써서 멈췄으면 false.
  let tickPending = false;
  let disposed = false;

  function toLocalClock(next: PlayerView): PlayerView {
    return next.phaseEndsAt === null ? next : { ...next, phaseEndsAt: next.phaseEndsAt - offset };
  }

  function accept(next: PlayerView | null, nextVersion: number) {
    if (disposed || nextVersion <= version) return;
    version = nextVersion;
    if (next === null) {
      onLeft();
      return;
    }
    view = toLocalClock(next);
    scheduleTick();
    for (const listener of listeners) listener();
  }

  async function send(action: GameAction) {
    let reply;
    try {
      reply = await call({ action: "play", roomCode, move: action });
    } catch (error) {
      // 로그인이 풀렸으면 이 방에서는 더 할 수 없다. 첫 화면으로 돌아간다.
      if (error instanceof AuthLostError && !disposed) onLeft();
      throw error;
    }
    if (!reply.ok) throw new Error(reply.message);
    offset = reply.serverNow - Date.now();
    // 방에 더는 없으면 (나갔거나, 방이 끝나 없어졌으면) 버전과 상관없이 첫 화면으로 돌아간다
    if (reply.view === null) {
      if (!disposed) onLeft();
      return;
    }
    accept(reply.view, reply.version);
  }

  // 밤 생각 시간은 서버가 스스로 재지 못해서, 끝날 시각이 지나면 폰이 시간 확인을 보낸다
  function scheduleTick(retry = 0) {
    clearTimeout(tickTimer);
    tickPending = false;
    // 선택 단계는 보이는 마감보다 조금 늦게 넘어가므로(NIGHT_PICK_LATE_MS) 그 시각에 맞춰 보낸다
    const endsAt = nightStepDueAt(view.phase, view.night.step, view.phaseEndsAt);
    if (endsAt === null || retry > TICK_RETRY_LIMIT) return;
    tickPending = true;
    const wait =
      retry > 0 ? TICK_RETRY_MS : Math.max(0, endsAt - Date.now()) + Math.random() * TICK_SPREAD_MS;
    tickTimer = setTimeout(async () => {
      const before = version;
      await send({ type: "tick" }).catch(() => undefined);
      // 시계가 조금 어긋났거나 요청이 사라졌으면 다시 보낸다
      if (!disposed && version === before) scheduleTick(retry + 1);
    }, wait);
  }

  // Realtime이 놓친 변경을 메우려고 내 화면 데이터를 한 번 더 읽는다
  async function refresh() {
    const { data, error } = await client
      .from("player_views")
      .select("room_code, view, version")
      .eq("room_code", roomCode)
      .eq("player_id", userId)
      .maybeSingle<ViewRow>();
    if (error || disposed) return;
    if (!data) onLeft();
    else accept(data.view, data.version);
  }

  const channel = client
    // 같은 방에 다시 들어올 때 닫히는 중인 예전 채널을 돌려받지 않도록 이름을 매번 다르게 한다
    .channel(`player-views:${roomCode}:${userId}:${Math.random().toString(36).slice(2)}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "player_views", filter: `player_id=eq.${userId}` },
      (payload) => {
        const row = payload.new as Partial<ViewRow>;
        if (row.room_code === roomCode && typeof row.version === "number") {
          accept(row.view ?? null, row.version);
        }
      },
    )
    .subscribe((status) => {
      // 구독이 (다시) 연결되면 그사이 바뀐 것을 읽어 온다
      if (status === "SUBSCRIBED") void refresh();
    });

  const isVisible = () => typeof document === "undefined" || document.visibilityState === "visible";

  // 방에 아직 있다고 알린다. 방이 없어졌으면 화면 데이터를 다시 읽어 첫 화면으로 돌아간다.
  async function heartbeat() {
    if (disposed || !isVisible()) return;
    const { data, error } = await client.rpc("touch_room", { p_code: roomCode });
    if (!error && data === false) void refresh();
  }

  // 폰이 잠겼다 돌아오거나 인터넷이 다시 연결되면 신호를 보내고 내 화면 데이터를 다시 읽는다
  const onVisible = () => {
    if (!isVisible()) return;
    void refresh();
    void heartbeat();
  };
  if (typeof window !== "undefined") {
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
  }
  // Realtime이 잠깐 끊겨 알림을 놓쳐도 화면이 오래 멈춰 있지 않게 한다.
  // 서버가 잠깐 안 돼서 시간 확인을 멈췄는데 밤이 아직 그대로면 다시 보내기 시작한다.
  const heartbeatTimer = setInterval(() => void heartbeat(), HEARTBEAT_MS);
  const safetyTimer = setInterval(() => {
    if (isVisible()) void refresh();
    const overdue = view.phase === "night" && view.phaseEndsAt !== null && Date.now() > view.phaseEndsAt;
    if (overdue && !tickPending) scheduleTick();
  }, SAFETY_REFRESH_MS);

  accept(options.initial.view, options.initial.version);

  const api = gameApiFrom({
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getView: () => view,
    send,
  });

  return {
    ...api,
    dispose() {
      disposed = true;
      clearTimeout(tickTimer);
      clearInterval(safetyTimer);
      clearInterval(heartbeatTimer);
      listeners.clear();
      void client.removeChannel(channel);
      if (typeof window !== "undefined") {
        document.removeEventListener("visibilitychange", onVisible);
        window.removeEventListener("online", onVisible);
      }
    },
  };
}
