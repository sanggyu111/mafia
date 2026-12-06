import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockRoom } from "./mockGameApi";
import type { MockRoom } from "./mockGameApi";

// 테스트마다 같은 결과가 나오도록 씨앗이 정해진 난수를 쓴다
function seededRng(seed: number) {
  let value = seed;
  return () => {
    value = (value * 1664525 + 1013904223) % 4294967296;
    return value / 4294967296;
  };
}

// 내가 해야 할 행동이 있으면 하고, 방장 차례면 넘긴다. 봇과 밤 시간은 타이머로 알아서 움직인다.
async function playUntilGameOver(room: MockRoom, rng: () => number) {
  const { humanId } = room.getSnapshot();
  const api = room.apiFor(humanId);
  const pick = (ids: string[]) => ids[Math.floor(rng() * ids.length)];

  for (let step = 0; step < 20000; step++) {
    const view = api.getView();
    if (view.phase === "gameOver") return view;

    const myTurn = view.requiredIds.includes(view.me.id) && !view.submittedIds.includes(view.me.id);
    if (view.phase === "lobby") await api.startGame();
    else if (view.phase === "roleReveal" && myTurn) await api.confirmRole();
    else if (view.phase === "night" && myTurn) await api.submitNightAction(pick(view.night.targetIds));
    else if (view.phase === "vote" && myTurn) {
      await api.submitVote(pick(view.vote.candidateIds.filter((id) => id !== view.me.id)));
    } else if (view.phase === "judgment" && myTurn) await api.submitJudgment(rng() < 0.5);
    else if (["morning", "discussion", "defense", "execution"].includes(view.phase)) {
      await api.advancePhase();
    } else await vi.advanceTimersByTimeAsync(50);
  }
  throw new Error("게임이 끝나지 않았어요");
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
    await api.startGame();
    await vi.advanceTimersByTimeAsync(1000);
    expect(api.getView().phase).toBe("roleReveal");
    expect(api.getView().submittedIds).toHaveLength(5);
    await api.confirmRole();
    expect(api.getView().phase).toBe("night");
    room.dispose();
  });

  it("시점을 바꾸면 그 전에 조종하던 플레이어는 봇이 이어받는다", async () => {
    const room = createMockRoom({ botDelayMs: 10 });
    await room.apiFor("p1").startGame();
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
    await first.apiFor("p1").startGame();
    first.dispose();

    const second = createMockRoom({ storage });
    expect(second.apiFor("p1").getView().phase).toBe("roleReveal");
    second.dispose();
  });

  it("밤에는 생각 시간이 지나야 봇들이 누르고, 정해진 시간이 지나면 내가 누르지 않아도 끝난다", async () => {
    const room = createMockRoom({ botDelayMs: 10 });
    const api = room.apiFor("p1");
    await api.startGame();
    await vi.advanceTimersByTimeAsync(1000);
    await api.confirmRole();
    expect(api.getView().night.step).toBe("think1");

    await vi.advanceTimersByTimeAsync(4900);
    expect(api.getView().night.step).toBe("think1");
    expect(api.getView().submittedIds).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1000);
    expect(api.getView().night.step).toBe("pick1");
    expect(api.getView().submittedIds).toHaveLength(5);

    await vi.advanceTimersByTimeAsync(4100);
    expect(api.getView().night.step).toBe("think2");
    expect(api.getView().night.whiteLightId).not.toBeNull();

    await vi.advanceTimersByTimeAsync(10_000);
    expect(api.getView().phase).not.toBe("night");
    room.dispose();
  });

  it("밤 단계 넘기기를 누르면 남은 시간을 기다리지 않는다", async () => {
    const room = createMockRoom({ botDelayMs: 10 });
    const api = room.apiFor("p1");
    await api.startGame();
    await vi.advanceTimersByTimeAsync(1000);
    await api.confirmRole();
    room.skipNightStep();
    expect(api.getView().night.step).toBe("pick1");
    expect(api.getView().phaseEndsAt).toBe(Date.now() + 5000);
    room.dispose();
  });

  it.each([4, 6, 8, 10])("%i명으로 여러 판을 끝까지 진행할 수 있다", async (playerCount) => {
    for (let seed = 1; seed <= 25; seed++) {
      const rng = seededRng(seed * 7919 + playerCount);
      const room = createMockRoom({ rng, botDelayMs: 10 });
      const host = room.apiFor("p1");
      await host.updateSettings({ nightThinkSeconds: 3, nightPickSeconds: 3 });
      while (room.getSnapshot().state.players.length < playerCount) room.addFriend();
      while (room.getSnapshot().state.players.length > playerCount) {
        await host.kickPlayer(room.getSnapshot().state.players.at(-1)!.id);
      }

      const view = await playUntilGameOver(room, rng);
      const alive = view.players.filter((player) => player.alive);
      const mafia = alive.filter((player) => player.role === "mafia").length;
      if (view.winner === "citizen") expect(mafia).toBe(0);
      else expect(mafia).toBeGreaterThanOrEqual(alive.length - mafia);
      room.dispose();
    }
  });
});
