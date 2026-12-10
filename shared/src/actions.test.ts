import { describe, expect, it } from "vitest";
import { applyAction, parseAction } from "./actions.ts";
import { GameError, addPlayer, createGame } from "./engine.ts";

const rng = () => 0;

describe("게임 행동", () => {
  it("행동 하나를 규칙 함수로 처리한다", () => {
    let state = createGame("TEST", { id: "p1", name: "방장" });
    for (let index = 2; index <= 4; index++) {
      state = addPlayer(state, { id: `p${index}`, name: `친구${index}` });
      state = applyAction(state, `p${index}`, { type: "setReady", ready: true }, 0, rng);
    }
    state = applyAction(state, "p1", { type: "updateSettings", patch: { openVote: true } }, 0, rng);
    expect(state.settings.openVote).toBe(true);
    state = applyAction(state, "p1", { type: "startGame" }, 0, rng);
    expect(state.phase).toBe("roleReveal");
    expect(() => applyAction(state, "p2", { type: "advancePhase" }, 0, rng)).toThrow(GameError);
  });

  it("시간 확인은 끝난 생각 시간만 넘기고, 여러 번 보내도 결과가 같다", () => {
    let state = createGame("TEST", { id: "p1", name: "방장" });
    for (let index = 2; index <= 4; index++) {
      state = addPlayer(state, { id: `p${index}`, name: `친구${index}` });
      state = applyAction(state, `p${index}`, { type: "setReady", ready: true }, 0, rng);
    }
    state = applyAction(state, "p1", { type: "startGame" }, 0, rng);
    for (const id of ["p1", "p2", "p3", "p4"]) {
      state = applyAction(state, id, { type: "confirmRole" }, 1000, rng);
    }
    expect(applyAction(state, "p2", { type: "tick" }, 1000, rng)).toBe(state);
    const once = applyAction(state, "p2", { type: "tick" }, 9000, rng);
    expect(once.night?.step).toBe("pick1");
    expect(applyAction(once, "p3", { type: "tick" }, 9000, rng)).toBe(once);
  });
});

describe("요청 검사", () => {
  it("올바른 모양만 받는다", () => {
    expect(parseAction({ type: "submitVote", targetId: "p2" })).toEqual({ type: "submitVote", targetId: "p2" });
    expect(parseAction({ type: "tick", extra: 1 })).toEqual({ type: "tick" });
    expect(parseAction({ type: "armNightAction", targetId: "p3" })).toEqual({ type: "armNightAction", targetId: "p3" });
    expect(parseAction({ type: "updateSettings", patch: { mafiaCount: null, openVote: true } })).toEqual({
      type: "updateSettings",
      patch: { mafiaCount: null, openVote: true },
    });
  });

  const malformed: unknown[] = [
    null,
    "startGame",
    { type: "nope" },
    { type: "submitVote" },
    { type: "submitVote", targetId: 3 },
    { type: "armNightAction" },
    { type: "setReady", ready: "yes" },
    { type: "updateSettings", patch: { openVote: 1 } },
    { type: "updateSettings", patch: { hacked: true } },
    { type: "updateSettings", patch: { mafiaCount: 1.5 } },
    { type: "updateSettings", patch: { discussionSeconds: 60.5 } },
    { type: "updateSettings", patch: { constructor: 1 } },
  ];
  it.each(malformed)("틀린 모양은 거절한다: %j", (input) => {
    expect(() => parseAction(input)).toThrow(GameError);
  });
});
