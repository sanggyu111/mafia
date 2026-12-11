import { applyAction } from "@mafia/shared/actions";
import * as engine from "@mafia/shared/engine";
import { toGameRecord } from "@mafia/shared/record";
import { ABSTAIN, MAX_PLAYERS, MIN_PLAYERS } from "@mafia/shared/rules";
import type { GameState, Rng } from "@mafia/shared/types";
import { toPlayerView } from "@mafia/shared/view";
import type { PlayerView } from "@mafia/shared/view";
import { INITIAL_FRIEND_COUNT, mockFriends, mockHost } from "../mocks/players";
import { gameApiFrom } from "./actionApi";
import type { GameApi } from "./gameApi";
import { saveMockRecord } from "./mockRecords";

// 저장하는 상태의 모양이 바뀌면 숫자를 올려 예전 저장분을 버린다
export const ROOM_STORAGE_KEY = "mafia-mock-room-v4";

type MockRoomOptions = {
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
  // 저장된 상태가 없을 때 시작할 상태. 없으면 방장과 친구 5명이 있는 대기실이다.
  initial?: () => MockSnapshot;
  // 대기실에 봇 친구가 이만큼 한 명씩 들어온다
  arrivals?: number;
  // 내가 방에서 나간 뒤 부른다
  onLeave?: () => void;
  rng?: Rng;
  now?: () => number;
  botDelayMs?: number;
};

export type MockSnapshot = {
  state: GameState;
  // 지금 내가 조종하는 플레이어. 나머지는 봇이 대신 행동한다.
  humanId: string;
};

// 서버 없이 한 브라우저 안에서 방 하나를 흉내 낸다.
export function createMockRoom(options: MockRoomOptions = {}) {
  const storage = options.storage ?? null;
  const rng = options.rng ?? Math.random;
  const now = options.now ?? Date.now;
  const botDelayMs = options.botDelayMs ?? 700;

  const listeners = new Set<() => void>();
  const views = new Map<string, PlayerView>();
  const apis = new Map<string, GameApi>();
  let botTimer: ReturnType<typeof setTimeout> | undefined;
  let nightTimer: ReturnType<typeof setTimeout> | undefined;
  let pendingArrivals = options.arrivals ?? 0;
  let snapshot = load() ?? initial();

  function initial(): MockSnapshot {
    if (options.initial) return options.initial();
    let state = engine.createGame("MOCK", mockHost);
    for (const friend of mockFriends.slice(0, INITIAL_FRIEND_COUNT)) {
      state = engine.addPlayer(state, friend);
    }
    return { state, humanId: mockHost.id };
  }

  function load(): MockSnapshot | null {
    try {
      const raw = storage?.getItem(ROOM_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as MockSnapshot) : null;
    } catch {
      return null;
    }
  }

  function save() {
    try {
      storage?.setItem(ROOM_STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // 저장소를 쓸 수 없어도 게임은 계속한다
    }
  }

  function publish(next: MockSnapshot) {
    if (snapshot.state.phase !== "gameOver" && next.state.phase === "gameOver") {
      const record = toGameRecord(next.state);
      if (record) saveMockRecord(record);
    }
    snapshot = next;
    views.clear();
    save();
    for (const listener of listeners) listener();
    scheduleBot();
    scheduleNight();
  }

  function commit(state: GameState) {
    publish({ ...snapshot, state });
  }

  function pickRandom(ids: string[]): string {
    return ids[Math.floor(rng() * ids.length)];
  }

  // 봇이 밤에 누를 사람. 2차에는 대체로 1차 선택을 지키고, 가끔 하얀불을 따라가거나 마음을 바꾼다.
  function botNightPick(state: GameState, botId: string): string {
    const targets = engine.nightTargets(state, botId);
    const first = state.night?.firstPicks[botId];
    const white = state.night?.whiteLights[botId];
    if (state.night?.step === "pick2") {
      const roll = rng();
      if (first && roll < 0.6) return first;
      if (white && targets.includes(white) && roll < 0.85) return white;
    }
    return pickRandom(targets);
  }

  // 대기실의 봇: 친구가 한 명씩 들어오고, 들어온 친구는 준비완료를 누르고,
  // 방장이 봇이면 모두 준비되었을 때 시작한다.
  function runLobbyBot() {
    const { state, humanId } = snapshot;
    if (pendingArrivals > 0) {
      pendingArrivals -= 1;
      if (nextFriend()) return addFriend();
    }
    const waiting = engine.notReadyIds(state);
    const botId = waiting.find((id) => id !== humanId);
    if (botId) return commit(engine.setReady(state, botId, true));
    if (waiting.length === 0 && hostId() !== humanId && state.players.length >= MIN_PLAYERS) {
      commit(engine.startGame(state, hostId(), rng));
    }
  }

  // 아직 행동하지 않은 봇 한 명을 행동시킨다. 한 번에 한 명씩이라 기다리는 화면이 자연스럽게 보인다.
  function runBot() {
    const { state, humanId } = snapshot;
    if (state.phase === "lobby") return runLobbyBot();
    const done = engine.submittedActors(state);
    const botId = engine
      .requiredActors(state)
      .find((id) => id !== humanId && !done.includes(id));
    if (!botId) return;
    switch (state.phase) {
      case "roleReveal":
        return commit(engine.confirmRole(state, botId, now(), rng));
      case "night":
        return commit(
          engine.submitNightAction(state, botId, botNightPick(state, botId), now()),
        );
      case "vote": {
        // 기권이 허용되면 봇도 가끔 기권한다
        const abstain = state.settings.allowAbstain && rng() < 0.15;
        const target = abstain ? ABSTAIN : pickRandom(state.voteCandidates.filter((id) => id !== botId));
        return commit(engine.submitVote(state, botId, target, now()));
      }
      case "judgment":
        return commit(engine.submitJudgment(state, botId, rng() < 0.5));
    }
  }

  // 대기실은 사람이 들어오고 준비하는 모습이 보이도록 천천히 움직인다
  function botDelay(): number {
    return snapshot.state.phase === "lobby" ? botDelayMs * 2 : botDelayMs;
  }

  function scheduleBot() {
    clearTimeout(botTimer);
    botTimer = setTimeout(runBot, botDelay());
  }

  // 서버 대신 밤의 생각 시간을 잰다. 끝날 시각에 선택 단계로 넘긴다.
  function scheduleNight() {
    clearTimeout(nightTimer);
    const { state } = snapshot;
    const dueAt = engine.nightStepDueAt(state.phase, state.night?.step ?? null, state.phaseEndsAt);
    if (dueAt === null) return;
    nightTimer = setTimeout(() => {
      const next = engine.tickNight(snapshot.state, now(), rng);
      if (next === snapshot.state) scheduleNight();
      else commit(next);
    }, Math.max(0, dueAt - now()));
  }

  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function getView(playerId: string): PlayerView {
    let view = views.get(playerId);
    if (!view) {
      view = toPlayerView(snapshot.state, playerId);
      views.set(playerId, view);
    }
    return view;
  }

  function hostId(): string {
    return snapshot.state.players.find((player) => player.isHost)!.id;
  }

  // 화면의 요청은 서버와 똑같이 applyAction()으로 처리한다
  function createApi(playerId: string): GameApi {
    const api = gameApiFrom({
      subscribe,
      getView: () => getView(playerId),
      send: async (action) => {
        const next = applyAction(snapshot.state, playerId, action, now(), rng);
        if (next !== snapshot.state) commit(next);
      },
    });
    return {
      ...api,
      // 나갈 수 있는 때인지만 규칙으로 확인하고, 방은 목업 서버가 통째로 정리한다
      leaveRoom: async () => {
        applyAction(snapshot.state, playerId, { type: "leaveRoom" }, now(), rng);
        options.onLeave?.();
      },
    };
  }

  function apiFor(playerId: string): GameApi {
    let api = apis.get(playerId);
    if (!api) {
      api = createApi(playerId);
      apis.set(playerId, api);
    }
    return api;
  }

  // 아래는 목업에서만 쓰는 조작이다.
  function setHumanId(playerId: string) {
    publish({ ...snapshot, humanId: playerId });
  }

  // 방에 더할 수 있는 다음 가짜 친구. 방이 꽉 찼거나 남은 친구가 없으면 undefined.
  function nextFriend() {
    const { players } = snapshot.state;
    if (players.length >= MAX_PLAYERS) return undefined;
    return mockFriends.find((friend) =>
      players.every((player) => player.id !== friend.id && player.name !== friend.name),
    );
  }

  function addFriend() {
    const friend = nextFriend();
    if (friend) commit(engine.addPlayer(snapshot.state, friend));
  }

  // 방장이 아닌 시점으로 보고 있을 때 방장 대신 다음 단계로 넘긴다
  function hostAdvance() {
    const { state } = snapshot;
    commit(
      state.phase === "gameOver"
        ? engine.resetToLobby(state, hostId())
        : engine.advance(state, hostId(), now(), rng),
    );
  }

  // 생각 시간이나 다른 사람의 선택을 기다리지 않고 바로 다음 단계로 넘긴다.
  // 선택 단계는 모두 눌러야 넘어가므로, 아직 안 누른 사람은 무작위로 누른 것으로 친다.
  function skipNightStep() {
    const { state } = snapshot;
    if (state.phase !== "night" || !state.night) return;
    commit(engine.forceNightStep(state, now(), rng));
  }

  function reset() {
    pendingArrivals = options.arrivals ?? 0;
    publish(initial());
  }

  function dispose() {
    clearTimeout(botTimer);
    clearTimeout(nightTimer);
    listeners.clear();
  }

  // 방을 막 만든 직후에 새로고침해도 돌아올 수 있게 처음 상태도 저장해 둔다
  save();
  scheduleBot();
  scheduleNight();

  return {
    subscribe,
    getSnapshot: () => snapshot,
    apiFor,
    setHumanId,
    nextFriend,
    addFriend,
    hostAdvance,
    skipNightStep,
    reset,
    dispose,
  };
}

export type MockRoom = ReturnType<typeof createMockRoom>;
