import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGame, notReadyIds } from "@mafia/shared/engine";
import { createMockRoom } from "./mockGameApi";
import type { MockRoom } from "./mockGameApi";
import { playUntilGameOver } from "./playthrough";

// 테스트마다 같은 결과가 나오도록 씨앗이 정해진 난수를 쓴다
function seededRng(seed: number) {
  let value = seed;
  return () => {
    value = (value * 1664525 + 1013904223) % 4294967296;
    return value / 4294967296;
  };
}

// 봇 친구들이 모두 준비완료를 누를 때까지 기다렸다가 방장(p1)으로 시작한다
async function startWhenReady(room: MockRoom) {
  while (notReadyIds(room.getSnapshot().state).length > 0) await vi.advanceTimersByTimeAsync(50);
  await room.apiFor("p1").startGame();
}

describe("목업 방", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("방장과 친구 5명이 들어온 대기실에서 시작한다", () => {
    const room = createMockRoom();
    const view = room.apiFor("p1").getView();
    expect(view.phase).toBe("lobby");
    expect(view.players).toHaveLength(6);
    expect(view.me.isHost).toBe(true);
    room.dispose();
  });

  it("친구를 10명까지만 더할 수 있다", () => {
    const room = createMockRoom();
    for (let index = 0; index < 20; index++) room.addFriend();
    expect(room.getSnapshot().state.players).toHaveLength(10);
    expect(room.nextFriend()).toBeUndefined();
    room.dispose();
  });

  it("대기실의 봇 친구는 한 명씩 들어와 준비완료를 누른다", async () => {
    const room = createMockRoom({
      botDelayMs: 10,
      arrivals: 3,
      initial: () => ({
        state: createGame("ABCD", { id: "me", name: "나" }),
        humanId: "me",
      }),
    });
    const players = () => room.getSnapshot().state.players;
    expect(players()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(20);
    expect(players()).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1000);
    expect(players()).toHaveLength(4);
    expect(notReadyIds(room.getSnapshot().state)).toEqual([]);
    // 방장이 나라서 봇이 대신 시작하지 않는다
    expect(room.getSnapshot().state.phase).toBe("lobby");
    room.dispose();
  });

  it("봇 방장은 나까지 모두 준비하면 게임을 시작한다", async () => {
    const room = createMockRoom({ botDelayMs: 10 });
    room.setHumanId("p2");
    await vi.advanceTimersByTimeAsync(1000);
    expect(room.getSnapshot().state.phase).toBe("lobby");
    expect(notReadyIds(room.getSnapshot().state)).toEqual(["p2"]);
    await room.apiFor("p2").setReady(true);
    await vi.advanceTimersByTimeAsync(100);
    expect(room.getSnapshot().state.phase).toBe("roleReveal");
    room.dispose();
  });

  it("규칙에 어긋난 요청은 실패로 돌려준다", async () => {
    const room = createMockRoom();
    await expect(room.apiFor("p2").startGame()).rejects.toThrow("방장만 할 수 있어요.");
    room.dispose();
  });

  it("상태가 바뀌기 전에는 같은 화면 데이터를 돌려주고, 바뀌면 알려 준다", async () => {
    const room = createMockRoom();
    const api = room.apiFor("p1");
    const onChange = vi.fn();
    api.subscribe(onChange);
    const before = api.getView();
    expect(api.getView()).toBe(before);
    await api.updateSettings({ openVote: true });
    expect(onChange).toHaveBeenCalled();
    expect(api.getView()).not.toBe(before);
    expect(api.getView().settings.openVote).toBe(true);
    room.dispose();
  });

  it("봇들은 내가 행동할 때까지 기다린다", async () => {
    const room = createMockRoom({ botDelayMs: 10 });
    const api = room.apiFor("p1");
    await startWhenReady(room);
    await vi.advanceTimersByTimeAsync(1000);
    expect(api.getView().phase).toBe("roleReveal");
    expect(api.getView().submittedIds).toHaveLength(5);
    await api.confirmRole();
    expect(api.getView().phase).toBe("night");
    room.dispose();
  });

  it("시점을 바꾸면 그 전에 조종하던 플레이어는 봇이 이어받는다", async () => {
    const room = createMockRoom({ botDelayMs: 10 });
    await startWhenReady(room);
    room.setHumanId("p2");
    await vi.advanceTimersByTimeAsync(1000);
    const view = room.apiFor("p2").getView();
    expect(view.submittedIds).toContain("p1");
    expect(view.submittedIds).not.toContain("p2");
    room.dispose();
  });

  it("새로고침해도 저장된 상태에서 이어진다", async () => {
    const saved = new Map<string, string>();
    const storage = {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
    };
    const first = createMockRoom({ storage });
    await startWhenReady(first);
    first.dispose();

    const second = createMockRoom({ storage });
    expect(second.apiFor("p1").getView().phase).toBe("roleReveal");
    second.dispose();
  });

  it("밤 선택은 30초까지 기다리고, 모두 누르면 3초 뒤에, 안 누르면 30초 뒤에 넘어간다", async () => {
    const room = createMockRoom({ botDelayMs: 10 });
    const api = room.apiFor("p1");
    await startWhenReady(room);
    await vi.advanceTimersByTimeAsync(1000);
    await api.confirmRole();
    expect(api.getView().night.step).toBe("think1");

    // 달이 날아오는 연출 2.5초 + 생각 5초
    await vi.advanceTimersByTimeAsync(7400);
    expect(api.getView().night.step).toBe("think1");
    expect(api.getView().submittedIds).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1000);
    expect(api.getView().night.step).toBe("pick1");
    expect(api.getView().submittedIds).toHaveLength(5);

    // 내가 누르기 전에는 30초까지 기다린다
    await vi.advanceTimersByTimeAsync(20_000);
    expect(api.getView().night.step).toBe("pick1");
    await api.submitNightAction(api.getView().night.targetIds[0]);
    // 모두 눌렀으면 보이는 마감은 3초 뒤, 실제로는 여유 0.5초를 더 받아 준 뒤에 넘어간다
    expect(api.getView().night.step).toBe("pick1");
    expect(api.getView().phaseEndsAt).toBe(Date.now() + 3000);
    await vi.advanceTimersByTimeAsync(3000);
    expect(api.getView().night.step).toBe("pick1");
    await vi.advanceTimersByTimeAsync(500);
    expect(api.getView().night.step).toBe("think2");
    expect(api.getView().night.whiteLightId).not.toBeNull();

    await vi.advanceTimersByTimeAsync(6000);
    expect(api.getView().night.step).toBe("pick2");
    // 이번에는 누르지 않는다. 30초(+여유 0.5초)가 지나면 1차 선택 그대로 정해지고 밤이 끝난다.
    await vi.advanceTimersByTimeAsync(30_500);
    expect(api.getView().phase).not.toBe("night");
    room.dispose();
  });

  it("밤 단계 넘기기를 누르면 생각 시간이나 다른 사람을 기다리지 않는다", async () => {
    const room = createMockRoom({ botDelayMs: 10 });
    const api = room.apiFor("p1");
    await startWhenReady(room);
    await vi.advanceTimersByTimeAsync(1000);
    await api.confirmRole();
    room.skipNightStep();
    expect(api.getView().night.step).toBe("pick1");
    expect(api.getView().phaseEndsAt).toBe(Date.now() + 30_000);
    room.skipNightStep();
    expect(api.getView().night.step).toBe("think2");
    expect(api.getView().phaseEndsAt).toBe(Date.now() + 5000);
    room.dispose();
  });

  it("밤 단계 넘기기로 밤을 끝까지 넘겨도 마피아는 반드시 누군가를 노린다", async () => {
    for (let seed = 1; seed <= 20; seed++) {
      const room = createMockRoom({ botDelayMs: 10, rng: seededRng(seed) });
      const api = room.apiFor("p1");
      await startWhenReady(room);
      await vi.advanceTimersByTimeAsync(1000);
      await api.confirmRole();
      while (room.getSnapshot().state.phase === "night") room.skipNightStep();
      expect(room.getSnapshot().state.lastNight?.targetId).not.toBeNull();
      room.dispose();
    }
  });

  it.each([4, 6, 8, 10])("%i명으로 여러 판을 끝까지 진행할 수 있다", async (playerCount) => {
    for (let seed = 1; seed <= 25; seed++) {
      const rng = seededRng(seed * 7919 + playerCount);
      const room = createMockRoom({ rng, botDelayMs: 10 });
      const host = room.apiFor("p1");
      await host.updateSettings({ nightThinkSeconds: 3 });
      while (room.getSnapshot().state.players.length < playerCount) room.addFriend();
      while (room.getSnapshot().state.players.length > playerCount) {
        await host.kickPlayer(room.getSnapshot().state.players.at(-1)!.id);
      }

      // 서버 통합 테스트와 같은 진행 도우미를 쓴다. 여기서는 나 한 명만 조종하고 나머지는 봇이다.
      const view = await playUntilGameOver([room.apiFor("p1")], {
        rng,
        idle: async () => {
          await vi.advanceTimersByTimeAsync(50);
        },
      });
      const alive = view.players.filter((player) => player.alive);
      const mafia = alive.filter((player) => player.role === "mafia").length;
      if (view.winner === "citizen") expect(mafia).toBe(0);
      else expect(mafia).toBeGreaterThanOrEqual(alive.length - mafia);
      room.dispose();
    }
  });
});
