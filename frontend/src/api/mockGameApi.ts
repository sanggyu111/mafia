import * as engine from "@mafia/shared/engine";
import type { GameState, Rng } from "@mafia/shared/types";
import { toPlayerView } from "@mafia/shared/view";
import type { PlayerView } from "@mafia/shared/view";
import { INITIAL_FRIEND_COUNT, mockFriends, mockHost } from "../mocks/players";
import type { GameApi } from "./gameApi";

// 저장하는 상태의 모양이 바뀌면 숫자를 올려 예전 저장분을 버린다
const STORAGE_KEY = "mafia-mock-v2";

type MockRoomOptions = {
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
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
  let snapshot = load() ?? initial();

  function initial(): MockSnapshot {
    let state = engine.createGame("MOCK", mockHost);
    for (const friend of mockFriends.slice(0, INITIAL_FRIEND_COUNT)) {
      state = engine.addPlayer(state, friend);
    }
    return { state, humanId: mockHost.id };
  }

  function load(): MockSnapshot | null {
    try {
      const raw = storage?.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as MockSnapshot) : null;
    } catch {
      return null;
    }
  }

  function publish(next: MockSnapshot) {
    snapshot = next;
    views.clear();
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // 저장소를 쓸 수 없어도 게임은 계속한다
    }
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

  // 아직 행동하지 않은 봇 한 명을 행동시킨다. 한 번에 한 명씩이라 기다리는 화면이 자연스럽게 보인다.
  function runBot() {
    const { state, humanId } = snapshot;
    const done = engine.submittedActors(state);
    const botId = engine
      .requiredActors(state)
      .find((id) => id !== humanId && !done.includes(id));
    if (!botId) return;
    switch (state.phase) {
      case "roleReveal":
        return commit(engine.confirmRole(state, botId, now(), rng));
      case "night":
        return commit(engine.submitNightAction(state, botId, botNightPick(state, botId), now()));
      case "vote":
        return commit(
          engine.submitVote(
            state,
            botId,
            pickRandom(state.voteCandidates.filter((id) => id !== botId)),
            now(),
          ),
        );
      case "judgment":
        return commit(engine.submitJudgment(state, botId, rng() < 0.5));
    }
  }

  // 밤에는 선택 시간이 짧으니 봇들이 그 안에 모두 누를 수 있게 간격을 줄인다
  function botDelay(): number {
    const { state } = snapshot;
    if (state.phase !== "night") return botDelayMs;
    const pickWindowMs = state.settings.nightPickSeconds * 600;
    return Math.min(botDelayMs, Math.floor(pickWindowMs / state.players.length));
  }

  function scheduleBot() {
    clearTimeout(botTimer);
    botTimer = setTimeout(runBot, botDelay());
  }

  // 서버 대신 밤 시간을 잰다. 단계가 끝날 시각에 다음 단계로 넘긴다.
  function scheduleNight() {
    clearTimeout(nightTimer);
    const { state } = snapshot;
    if (state.phase !== "night" || state.phaseEndsAt === null) return;
    nightTimer = setTimeout(() => {
      const next = engine.tickNight(snapshot.state, now(), rng);
      if (next === snapshot.state) scheduleNight();
      else commit(next);
    }, Math.max(0, state.phaseEndsAt - now()));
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

  function createApi(playerId: string): GameApi {
    const run = async (change: (state: GameState) => GameState) => {
      commit(change(snapshot.state));
    };
    return {
      subscribe,
      getView: () => getView(playerId),
      updateSettings: (patch) => run((state) => engine.updateSettings(state, playerId, patch)),
      kickPlayer: (targetId) => run((state) => engine.removePlayer(state, playerId, targetId)),
      startGame: () => run((state) => engine.startGame(state, playerId, rng)),
      confirmRole: () => run((state) => engine.confirmRole(state, playerId, now(), rng)),
      submitNightAction: (targetId) =>
        run((state) => engine.submitNightAction(state, playerId, targetId, now())),
      advancePhase: () => run((state) => engine.advance(state, playerId, now(), rng)),
      submitVote: (targetId) => run((state) => engine.submitVote(state, playerId, targetId, now())),
      submitJudgment: (execute) =>
        run((state) => engine.submitJudgment(state, playerId, execute)),
      playAgain: () => run((state) => engine.resetToLobby(state, playerId)),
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

  function nextFriend() {
    const joined = snapshot.state.players.map((player) => player.id);
    return mockFriends.find((friend) => !joined.includes(friend.id));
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

  // 밤의 남은 시간을 기다리지 않고 바로 다음 단계로 넘긴다
  function skipNightStep() {
    const { state } = snapshot;
    if (state.phase !== "night") return;
    commit(engine.tickNight({ ...state, phaseEndsAt: now() }, now(), rng));
  }

  function reset() {
    publish(initial());
  }

  function dispose() {
    clearTimeout(botTimer);
    clearTimeout(nightTimer);
    listeners.clear();
  }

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
