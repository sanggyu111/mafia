import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EntryError } from "@mafia/shared/room";
import type { PlayerView } from "@mafia/shared/view";
import type { SceneName } from "../mocks/scenes";
import { createMockServer } from "./mockServer";

function memoryStorage() {
  const saved = new Map<string, string>();
  return {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
    removeItem: (key: string) => void saved.delete(key),
  };
}

// 실패한 요청이 어느 칸의 어떤 문제인지 꺼낸다
async function entryErrorOf(request: Promise<void>) {
  try {
    await request;
  } catch (error) {
    if (error instanceof EntryError) return { field: error.field, message: error.message };
    throw error;
  }
  throw new Error("실패해야 하는 요청이 성공했어요");
}

const ME = { nickname: "나", roomCode: "ABCD", password: "1234" };

describe("목업 서버", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("방을 만들면 내가 방장인 대기실에 들어가고 친구들이 한 명씩 들어온다", async () => {
    const server = createMockServer({ latencyMs: 0, botDelayMs: 10 });
    expect(server.getEntry()).toBeNull();
    await server.api.createRoom(ME);

    const entry = server.getEntry()!;
    expect(entry.session).toMatchObject({ roomCode: "ABCD", password: "1234" });
    const view = entry.room.apiFor(entry.session.playerId).getView();
    expect(view.roomCode).toBe("ABCD");
    expect(view.me).toMatchObject({ name: "나", isHost: true });
    expect(view.players).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(2000);
    expect(entry.room.getSnapshot().state.players).toHaveLength(6);
    server.dispose();
  });

  it("이미 있는 입장 코드로는 방을 만들 수 없다", async () => {
    const server = createMockServer({ latencyMs: 0 });
    const error = await entryErrorOf(server.api.createRoom({ ...ME, roomCode: "MOCK" }));
    expect(error.field).toBe("roomCode");
    expect(error.message).toContain("이미 있는");
    expect(server.getEntry()).toBeNull();
  });

  it("입장할 때 코드·비밀번호·닉네임이 틀리면 그 칸의 문제로 알려 준다", async () => {
    const server = createMockServer({ latencyMs: 0 });
    const join = (input: Partial<typeof ME>) =>
      entryErrorOf(server.api.joinRoom({ ...ME, roomCode: "MOCK", password: "0000", ...input }));

    expect((await join({ roomCode: "ZZZZ" })).field).toBe("roomCode");
    expect((await join({ password: "1111" })).field).toBe("password");
    expect((await join({ nickname: "지훈" })).field).toBe("nickname");
    expect((await join({ roomCode: "ab" })).field).toBe("roomCode");
    expect((await join({ password: "12" })).field).toBe("password");
    expect(server.getEntry()).toBeNull();
  });

  it("미리 있던 방에 들어가면 인원이 한 명 늘고 나는 준비 전이다", async () => {
    const server = createMockServer({ latencyMs: 0 });
    await server.api.joinRoom({ ...ME, roomCode: "MOCK", password: "0000" });
    const { room, session } = server.getEntry()!;
    const view = room.apiFor(session.playerId).getView();
    expect(view.players).toHaveLength(7);
    expect(view.me).toMatchObject({ isHost: false, ready: false });
    expect(view.players.filter((player) => player.ready)).toHaveLength(5);
    server.dispose();
  });

  it("방에서 나가면 첫 화면으로 돌아가고, 만들었던 코드를 다시 쓸 수 있다", async () => {
    const server = createMockServer({ latencyMs: 0 });
    await server.api.createRoom(ME);
    const { room, session } = server.getEntry()!;
    await room.apiFor(session.playerId).leaveRoom();
    expect(server.getEntry()).toBeNull();
    await server.api.createRoom(ME);
    expect(server.getEntry()).not.toBeNull();
    server.dispose();
  });

  it("연출 미리보기 장면마다 그 결과가 담긴 화면을 연다", () => {
    const server = createMockServer({ latencyMs: 0 });
    const expected: Record<SceneName, (view: PlayerView) => unknown> = {
      shot: (view) => view.lastNight?.killedId,
      saved: (view) => view.lastNight?.saved,
      burn: (view) => view.lastExecution?.outcome === "executed",
      spared: (view) => view.lastExecution?.outcome === "spared",
      tie: (view) => view.lastExecution?.outcome === "tie",
      citizen: (view) => view.winner === "citizen",
      mafia: (view) => view.winner === "mafia",
    };
    for (const [name, check] of Object.entries(expected)) {
      server.openScene(name as SceneName);
      const { room, session } = server.getEntry()!;
      expect(check(room.apiFor(session.playerId).getView()), name).toBeTruthy();
    }
    server.dispose();
  });

  it("새로고침해도 들어가 있던 방으로 돌아온다", async () => {
    const storage = memoryStorage();
    const first = createMockServer({ storage, latencyMs: 0 });
    await first.api.createRoom(ME);
    const playerId = first.getEntry()!.session.playerId;
    first.dispose();

    const second = createMockServer({ storage, latencyMs: 0 });
    const entry = second.getEntry();
    expect(entry?.session.playerId).toBe(playerId);
    expect(entry?.room.apiFor(playerId).getView().me.isHost).toBe(true);
    second.dispose();
  });
});
