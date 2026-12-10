import type { SupabaseClient } from "@supabase/supabase-js";
import type { GameRecord, SavedGame } from "@mafia/shared/record";
import { EntryError } from "@mafia/shared/room";
import type { EntryInput } from "@mafia/shared/room";
import type { PlayerView } from "@mafia/shared/view";
import type { RoomApi } from "../gameApi";
import { AuthLostError, gameCaller } from "./call";
import { createRemoteGame } from "./remoteGame";
import type { RemoteGame } from "./remoteGame";

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;


export type RemoteSession = {
  roomCode: string;
  password: string;
  playerId: string;
};

export type RemoteEntry = {
  session: RemoteSession;
  game: RemoteGame;
};

type SupabaseServerOptions = {
  client: SupabaseClient;
  storage: StorageLike | null;
  // 같은 브라우저에서 여러 사람을 흉내 낼 때 저장 칸 이름을 나눈다 (개발용 ?as=2)
  storageSuffix?: string;
};

// 첫 화면의 RoomApi와, 들어간 방의 GameApi를 Supabase로 연결한다. 목업 서버와 같은 모양이다.
export function createSupabaseServer({ client, storage, storageSuffix = "" }: SupabaseServerOptions) {
  const sessionKey = `mafia-session${storageSuffix}`;
  const call = gameCaller(client);
  const listeners = new Set<() => void>();
  let entry: RemoteEntry | null = null;
  // 들어가 있던 방이 기억돼 있을 때만 확인하는 동안 기다리는 화면을 보여 준다
  let restoring = storedSession() !== null;

  function storedSession(): string | null {
    try {
      return storage?.getItem(sessionKey) ?? null;
    } catch {
      return null;
    }
  }

  function notify() {
    for (const listener of listeners) listener();
  }

  function remember(session: RemoteSession | null) {
    try {
      if (session) storage?.setItem(sessionKey, JSON.stringify(session));
      else storage?.removeItem(sessionKey);
    } catch {
      // 기억하지 못해도 이번 접속은 계속된다
    }
  }

  function leave() {
    entry?.game.dispose();
    entry = null;
    remember(null);
    notify();
  }

  function open(session: RemoteSession, initial: { view: PlayerView; version: number; serverNow: number }) {
    entry?.game.dispose();
    const game = createRemoteGame({
      client,
      call,
      userId: session.playerId,
      roomCode: session.roomCode,
      initial,
      onLeft: leave,
    });
    entry = { session, game };
    remember(session);
    notify();
  }

  // 회원가입 없이 익명으로 로그인한다. 이미 로그인했으면 그 사람 그대로 쓴다.
  async function signIn(): Promise<string> {
    const { data } = await client.auth.getSession();
    if (data.session) return data.session.user.id;
    const signedIn = await client.auth.signInAnonymously();
    if (signedIn.error || !signedIn.data.user) {
      throw new Error("로그인하지 못했어요. 잠시 뒤 다시 해 주세요.");
    }
    return signedIn.data.user.id;
  }

  // 미리 로그인하는 중에 입장 버튼을 눌러도 익명 계정이 둘 생기지 않게, 진행 중인 로그인을 함께 기다린다
  let signingIn: Promise<string> | null = null;
  function userId(): Promise<string> {
    signingIn ??= signIn().finally(() => {
      signingIn = null;
    });
    return signingIn;
  }

  async function enter(action: "createRoom" | "joinRoom", input: EntryInput) {
    let playerId = await userId();
    let reply;
    try {
      reply = await call({ action, ...input });
    } catch (error) {
      if (!(error instanceof AuthLostError)) throw error;
      // 저장된 로그인이 쓸 수 없게 됐으면, 첫 화면에서는 새로 로그인해 그대로 다시 한다
      playerId = await userId();
      reply = await call({ action, ...input });
    }
    if (!reply.ok) throw new EntryError(reply.field ?? "roomCode", reply.message);
    if (!reply.view) throw new EntryError("roomCode", "방에 들어가지 못했어요.");
    open({ roomCode: input.roomCode, password: input.password, playerId }, {
      view: reply.view,
      version: reply.version,
      serverNow: reply.serverNow,
    });
  }

  // 입장 버튼을 누르기 전에 익명 로그인을 해 두고, 한동안 안 쓰여 잠든 서버 함수를 깨워 둔다.
  // 그래야 첫 "방 만들기"·"입장"이 바로 된다. 실패해도 입장할 때 다시 하므로 그냥 둔다.
  async function warmUp() {
    try {
      await userId();
      await call({ action: "ping" });
    } catch {
      // 입장할 때 다시 시도한다
    }
  }

  // 새로고침했거나 폰이 잠겼다 돌아왔을 때 들어가 있던 방으로 돌아간다
  async function restore() {
    try {
      const raw = storedSession();
      if (!raw) return;
      const { data } = await client.auth.getSession();
      if (!raw || !data.session) return;
      const session = JSON.parse(raw) as RemoteSession;
      if (session.playerId !== data.session.user.id) return remember(null);
      const { data: row, error } = await client
        .from("player_views")
        .select("view, version")
        .eq("room_code", session.roomCode)
        .eq("player_id", session.playerId)
        .maybeSingle<{ view: PlayerView | null; version: number }>();
      // 잠깐 연결이 안 된 것이면 기억은 남겨 두고 다음에 다시 시도한다
      if (error) return;
      // 아무도 없어 끝난 방은 서버가 지우므로, 줄이 남아 있으면 아직 살아 있는 방이다
      if (row?.view) {
        open(session, { view: row.view, version: row.version, serverNow: Date.now() });
      } else remember(null);
    } catch {
      // 돌아가지 못하면 첫 화면에서 다시 들어가면 된다
    } finally {
      restoring = false;
      notify();
      if (!entry) void warmUp();
    }
  }

  async function recentGames(nickname: string): Promise<SavedGame[]> {
    const { data, error } = await client.rpc("recent_game_records", { p_nickname: nickname.trim() });
    if (error) throw new Error("기록을 불러오지 못했어요. 잠시 뒤 다시 해 주세요.");
    return (data as { finished_at: string; record: GameRecord }[]).map((row) => ({
      finishedAt: row.finished_at,
      record: row.record,
    }));
  }

  const api: RoomApi = {
    createRoom: (input) => enter("createRoom", input),
    joinRoom: (input) => enter("joinRoom", input),
    recentGames,
  };

  void restore();

  return {
    api,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getEntry: () => entry,
    // 들어가 있던 방을 확인하는 중이면 첫 화면 대신 잠깐 기다리는 화면을 보여 준다
    isRestoring: () => restoring,
    dispose() {
      entry?.game.dispose();
      listeners.clear();
    },
  };
}

export type SupabaseServer = ReturnType<typeof createSupabaseServer>;
