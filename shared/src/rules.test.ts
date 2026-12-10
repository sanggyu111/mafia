import { describe, expect, it } from "vitest";
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  buildRoleDeck,
  checkWinner,
  decideVote,
  effectiveMafiaCount,
  maxMafiaCount,
  pickMafiaTarget,
  recommendedMafiaCount,
  shuffle,
} from "./rules.ts";
import { DEFAULT_SETTINGS } from "./engine.ts";
import type { Player, Role } from "./types.ts";

function makePlayers(roles: Role[], deadIndexes: number[] = []): Player[] {
  return roles.map((role, index) => ({
    id: `p${index + 1}`,
    name: `플레이어${index + 1}`,
    isHost: index === 0,
    alive: !deadIndexes.includes(index),
    role,
  }));
}

describe("직업 구성", () => {
  it("4명부터 10명까지 의사 1명, 경찰 1명이 항상 들어간다", () => {
    for (let count = MIN_PLAYERS; count <= MAX_PLAYERS; count++) {
      const deck = buildRoleDeck(count, recommendedMafiaCount(count));
      expect(deck).toHaveLength(count);
      expect(deck.filter((role) => role === "doctor")).toHaveLength(1);
      expect(deck.filter((role) => role === "police")).toHaveLength(1);
    }
  });

  it("인원에 따라 추천 마피아 수가 달라진다", () => {
    expect([4, 5, 6, 7, 8, 9, 10].map(recommendedMafiaCount)).toEqual([1, 1, 2, 2, 2, 3, 3]);
  });

  it("추천 마피아 수는 허용 최대치를 넘지 않는다", () => {
    for (let count = MIN_PLAYERS; count <= MAX_PLAYERS; count++) {
      expect(recommendedMafiaCount(count)).toBeLessThanOrEqual(maxMafiaCount(count));
    }
  });

  it("마피아는 인원의 절반(소수점 버림)까지 허용한다", () => {
    expect([4, 5, 6, 7, 8, 9, 10].map(maxMafiaCount)).toEqual([2, 2, 3, 3, 4, 4, 5]);
  });

  it("마피아가 최대여도 의사와 경찰 자리는 남는다", () => {
    for (let count = MIN_PLAYERS; count <= MAX_PLAYERS; count++) {
      const deck = buildRoleDeck(count, maxMafiaCount(count));
      expect(deck).toHaveLength(count);
      expect(deck).toContain("doctor");
      expect(deck).toContain("police");
    }
  });

  it("방장이 정한 마피아 수가 너무 많으면 최대치로 낮춘다", () => {
    expect(effectiveMafiaCount({ ...DEFAULT_SETTINGS, mafiaCount: 4 }, 6)).toBe(3);
    expect(effectiveMafiaCount({ ...DEFAULT_SETTINGS, mafiaCount: 1 }, 10)).toBe(1);
    expect(effectiveMafiaCount(DEFAULT_SETTINGS, 8)).toBe(2);
  });

  it("섞어도 카드 구성은 그대로다", () => {
    const deck = buildRoleDeck(8, 2);
    const shuffled = shuffle(deck, () => 0.37);
    expect([...shuffled].sort()).toEqual([...deck].sort());
  });
});

describe("승리 조건", () => {
  it("마피아가 모두 죽으면 시민이 이긴다", () => {
    const players = makePlayers(["mafia", "doctor", "police", "citizen"], [0]);
    expect(checkWinner(players)).toBe("citizen");
  });

  it("마피아 수와 나머지 수가 같아지면 마피아가 이긴다", () => {
    const players = makePlayers(["mafia", "mafia", "doctor", "police", "citizen", "citizen"], [4, 5]);
    expect(checkWinner(players)).toBe("mafia");
  });

  it("마피아가 더 적으면 게임이 계속된다", () => {
    const players = makePlayers(["mafia", "mafia", "doctor", "police", "citizen", "citizen"], [5]);
    expect(checkWinner(players)).toBeNull();
  });
});

describe("투표 결과 판정", () => {
  it("한 명이 가장 많이 받으면 그 사람이 지목된다", () => {
    const ballots = { a: "c", b: "c", c: "a", d: "b" };
    expect(decideVote(ballots)).toEqual({ type: "accused", playerId: "c" });
  });

  it("동점인데 다른 사람도 표를 받았으면 동점자끼리 재투표한다", () => {
    const ballots = { a: "b", b: "a", c: "a", d: "b", e: "c" };
    expect(decideVote(ballots)).toEqual({ type: "revote", candidates: ["b", "a"] });
  });

  it("셋이 동점이고 다른 표가 있으면 셋이 재투표한다", () => {
    const ballots = { a: "b", b: "c", c: "a", d: "a", e: "b", f: "c", g: "d" };
    const decision = decideVote(ballots);
    expect(decision.type).toBe("revote");
    expect(decision.type === "revote" && [...decision.candidates].sort()).toEqual(["a", "b", "c"]);
  });

  it("동점자들만 표를 나눠 가졌으면 아무도 죽지 않는다", () => {
    const ballots = { a: "b", b: "a", c: "a", d: "b" };
    expect(decideVote(ballots)).toEqual({ type: "noDeath" });
  });

  it("셋이 표를 똑같이 나눠 가져도 아무도 죽지 않는다", () => {
    const ballots = { a: "b", b: "c", c: "a" };
    expect(decideVote(ballots)).toEqual({ type: "noDeath" });
  });
});

describe("마피아의 목표 정하기", () => {
  it("가장 많이 고른 사람이 목표가 된다", () => {
    expect(pickMafiaTarget(["x", "y", "x"], () => 0.99)).toBe("x");
  });

  it("갈리면 고른 사람들 중에서 무작위로 정한다", () => {
    expect(pickMafiaTarget(["x", "y"], () => 0)).toBe("x");
    expect(pickMafiaTarget(["x", "y"], () => 0.99)).toBe("y");
  });

  it("고른 사람이 없으면 목표도 없다", () => {
    expect(pickMafiaTarget([], () => 0)).toBeNull();
  });
});
