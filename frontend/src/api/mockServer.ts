import * as engine from "@mafia/shared/engine";
import { EntryError, entryProblem } from "@mafia/shared/room";
import type { EntryInput } from "@mafia/shared/room";
import type { Rng } from "@mafia/shared/types";
import { INITIAL_FRIEND_COUNT, mockFriends, mockHost } from "../mocks/players";
import { sceneState } from "../mocks/scenes";
import type { SceneName } from "../mocks/scenes";
import type { RoomApi } from "./gameApi";
import { ROOM_STORAGE_KEY, createMockRoom } from "./mockGameApi";
import { recentMockRecords } from "./mockRecords";
import type { MockRoom, MockSnapshot } from "./mockGameApi";

const SESSION_KEY = "mafia-mock-session-v1";

// 다른 팀이 이미 만들어 둔 방을 흉내 낸다. 입장 코드 → 비밀번호
export const SEEDED_ROOMS: Record<string, string> = { MOCK: "0000" };

// 내가 방을 만들면 들어오는 봇 친구 수
const ARRIVALS = INITIAL_FRIEND_COUNT;

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

type MockServerOptions = {
  storage?: StorageLike | null;
  // 요청이 서버에 다녀오는 시간을 흉내 낸다
  latencyMs?: number;
  rng?: Rng;
  now?: () => number;
  botDelayMs?: number;
};

export type MockSession = {
  roomCode: string;
  password: string;
  playerId: string;
};

export type MockEntry = {
  session: MockSession;
  room: MockRoom;
};

// 서버 없이 한 브라우저 안에서 방 만들기와 입장을 흉내 낸다.
// 내가 들어가 있는 방 하나만 봇과 타이머를 돌린다.
export function createMockServer(options: MockServerOptions = {}) {
  const storage = options.storage ?? null;
  const latencyMs = options.latencyMs ?? 400;
  const rng = options.rng ?? Math.random;

  const listeners = new Set<() => void>();
  let entry: MockEntry | null = restore();

  function notify() {
    for (const listener of listeners) listener();
  }

  function openRoom(session: MockSession, initial?: () => MockSnapshot, arrivals = 0): MockEntry {
    const room = createMockRoom({
      storage,
      initial,
      arrivals,
      onLeave: leave,
      rng,
      now: options.now,
      botDelayMs: options.botDelayMs,
    });
    return { session, room };
  }

  // 새로고침해도 들어가 있던 방으로 돌아온다
  function restore(): MockEntry | null {
    try {
      const raw = storage?.getItem(SESSION_KEY);
      if (!raw || !storage?.getItem(ROOM_STORAGE_KEY)) return null;
      return openRoom(JSON.parse(raw) as MockSession);
    } catch {
      return null;
    }
  }

  function enter(next: MockEntry) {
    entry?.room.dispose();
    entry = next;
    try {
      storage?.setItem(SESSION_KEY, JSON.stringify(next.session));
    } catch {
      // 저장소를 쓸 수 없어도 게임은 계속한다
    }
    notify();
  }

  function forget() {
    try {
      storage?.removeItem(SESSION_KEY);
      storage?.removeItem(ROOM_STORAGE_KEY);
    } catch {
      // 지우지 못해도 다음에 들어갈 때 덮어쓴다
    }
  }

  function leave() {
    entry?.room.dispose();
    entry = null;
    forget();
    notify();
  }

  function wait() {
    if (latencyMs === 0) return Promise.resolve();
    return new Promise<void>((resolve) => setTimeout(resolve, latencyMs));
  }

  function newPlayerId() {
    return `me-${Math.floor(rng() * 36 ** 6).toString(36)}`;
  }

  function checked(input: EntryInput): EntryInput {
    const normalized = { ...input, nickname: input.nickname.trim() };
    const problem = entryProblem(normalized);
    if (problem) throw problem;
    return normalized;
  }

  async function createRoom(input: EntryInput) {
    const { nickname, roomCode, password } = checked(input);
    await wait();
    if (roomCode in SEEDED_ROOMS) {
      throw new EntryError("roomCode", "이미 있는 입장 코드예요. 다른 코드를 써 주세요.");
    }
    const me = { id: newPlayerId(), name: nickname };
    forget();
    const initial = () => ({ state: engine.createGame(roomCode, me), humanId: me.id });
    enter(openRoom({ roomCode, password, playerId: me.id }, initial, ARRIVALS));
  }

  // 미리 있던 방: 방장과 친구들이 준비를 마치고 기다리고 있다
  function seededState(roomCode: string) {
    let state = engine.createGame(roomCode, mockHost);
    for (const friend of mockFriends.slice(0, INITIAL_FRIEND_COUNT)) {
      state = engine.setReady(engine.addPlayer(state, friend), friend.id, true);
    }
    return state;
  }

  async function joinRoom(input: EntryInput) {
    const { nickname, roomCode, password } = checked(input);
    await wait();
    const expected = SEEDED_ROOMS[roomCode];
    if (expected === undefined) {
      throw new EntryError("roomCode", "그런 방이 없어요. 입장 코드를 확인해 주세요.");
    }
    if (expected !== password) throw new EntryError("password", "비밀번호가 맞지 않아요.");
    const me = { id: newPlayerId(), name: nickname };
    let state = seededState(roomCode);
    try {
      state = engine.addPlayer(state, me);
    } catch (error) {
      // 같은 닉네임은 닉네임 칸에, 꽉 찬 방은 코드 칸에 알린다
      const message = error instanceof Error ? error.message : "들어갈 수 없어요.";
      throw new EntryError(message.includes("닉네임") ? "nickname" : "roomCode", message);
    }
    forget();
    enter(openRoom({ roomCode, password, playerId: me.id }, () => ({ state, humanId: me.id })));
  }

  // 연출만 따로 볼 수 있도록 고른 장면의 방에 바로 들어간다 (목업 전용)
  function openScene(name: SceneName) {
    const me = { id: newPlayerId(), name: "나" };
    forget();
    enter(
      openRoom({ roomCode: "DEMO", password: "0000", playerId: me.id }, () => ({
        state: sceneState(name, me),
        humanId: me.id,
      })),
    );
  }

  async function recentGames(nickname: string) {
    await wait();
    return recentMockRecords(nickname);
  }

  const api: RoomApi = { createRoom, joinRoom, recentGames };

  return {
    api,
    openScene,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getEntry: () => entry,
    // 목업은 들어가 있던 방을 바로 되살리므로 기다릴 일이 없다
    isRestoring: () => false,
    dispose() {
      entry?.room.dispose();
      listeners.clear();
    },
  };
}

export type MockServer = ReturnType<typeof createMockServer>;
