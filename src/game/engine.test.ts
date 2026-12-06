import { describe, expect, it } from "vitest";
import {
  GameError,
  addPlayer,
  advance,
  confirmRole,
  createGame,
  mafiaLeaderId,
  nightTargets,
  removePlayer,
  resetToLobby,
  startGame,
  submitJudgment,
  submitNightAction,
  submitVote,
  tickNight,
  updateSettings,
} from "./engine";
import type { GameState, Role, Settings } from "./types";
import { toPlayerView } from "./view";

const NOW = 1_000_000;
const rng = () => 0;

// p1(방장)부터 순서대로 주어진 직업을 가진 채 첫날 밤에 들어선 게임을 만든다.
// 마피아가 여러 명이면 번호가 빠른 사람이 대표다.
function nightGame(roles: Role[], settings: Partial<Settings> = {}): GameState {
  let state = createGame("TEST", { id: "p1", name: "플레이어1" });
  for (let index = 1; index < roles.length; index++) {
    state = addPlayer(state, { id: `p${index + 1}`, name: `플레이어${index + 1}` });
  }
  state = updateSettings(state, "p1", settings);
  state = startGame(state, "p1", rng);
  const players = state.players.map((player, index) => ({ ...player, role: roles[index] }));
  const mafiaOrder = players.filter((player) => player.role === "mafia").map((player) => player.id);
  state = { ...state, players, mafiaOrder };
  for (const player of state.players) state = confirmRole(state, player.id, NOW, rng);
  return state;
}

// 정해진 시간이 다 지난 것으로 치고 밤의 다음 단계로 넘긴다
function nextStep(state: GameState): GameState {
  return tickNight(state, state.phaseEndsAt!, rng);
}

function tap(state: GameState, picks: Record<string, string>): GameState {
  let next = state;
  for (const [playerId, targetId] of Object.entries(picks)) {
    next = submitNightAction(next, playerId, targetId, next.phaseEndsAt! - 1);
  }
  return next;
}

// 밤 하나를 끝까지 진행한다. first는 1차, second는 2차 선택이고 적지 않은 사람은 누르지 않는다.
function playNight(
  state: GameState,
  first: Record<string, string>,
  second: Record<string, string> = {},
): GameState {
  const afterFirst = tap(nextStep(state), first);
  const afterSecond = tap(nextStep(nextStep(afterFirst)), second);
  return nextStep(afterSecond);
}

function toVote(state: GameState): GameState {
  return advance(advance(state, "p1", NOW, rng), "p1", NOW, rng);
}

function castVotes(state: GameState, ballots: Record<string, string>): GameState {
  let next = state;
  for (const [voterId, targetId] of Object.entries(ballots)) {
    next = submitVote(next, voterId, targetId, NOW);
  }
  return next;
}

function castJudgments(state: GameState, answers: Record<string, boolean>): GameState {
  let next = state;
  for (const [voterId, execute] of Object.entries(answers)) {
    next = submitJudgment(next, voterId, execute);
  }
  return next;
}

const SIX: Role[] = ["mafia", "mafia", "doctor", "police", "citizen", "citizen"];

describe("대기실", () => {
  it("4명이 안 되면 시작할 수 없다", () => {
    let state = createGame("TEST", { id: "p1", name: "방장" });
    state = addPlayer(state, { id: "p2", name: "둘" });
    state = addPlayer(state, { id: "p3", name: "셋" });
    expect(() => startGame(state, "p1", rng)).toThrow(GameError);
    state = addPlayer(state, { id: "p4", name: "넷" });
    expect(startGame(state, "p1", rng).phase).toBe("roleReveal");
  });

  it("10명을 넘게 받을 수 없다", () => {
    let state = createGame("TEST", { id: "p1", name: "방장" });
    for (let index = 2; index <= 10; index++) {
      state = addPlayer(state, { id: `p${index}`, name: `친구${index}` });
    }
    expect(() => addPlayer(state, { id: "p11", name: "열하나" })).toThrow(GameError);
  });

  it("방장만 설정을 바꾸고 시작하고 내보낼 수 있다", () => {
    let state = createGame("TEST", { id: "p1", name: "방장" });
    for (let index = 2; index <= 5; index++) {
      state = addPlayer(state, { id: `p${index}`, name: `친구${index}` });
    }
    expect(() => updateSettings(state, "p2", { openVote: true })).toThrow(GameError);
    expect(() => startGame(state, "p2", rng)).toThrow(GameError);
    expect(() => removePlayer(state, "p2", "p3")).toThrow(GameError);
    expect(() => removePlayer(state, "p1", "p1")).toThrow(GameError);
    expect(removePlayer(state, "p1", "p3").players).toHaveLength(4);
  });

  it("시작하면 인원에 맞는 직업이 한 장씩 돌아간다", () => {
    let state = createGame("TEST", { id: "p1", name: "방장" });
    for (let index = 2; index <= 8; index++) {
      state = addPlayer(state, { id: `p${index}`, name: `친구${index}` });
    }
    const roles = startGame(state, "p1", Math.random).players.map((player) => player.role);
    expect(roles.filter((role) => role === "mafia")).toHaveLength(2);
    expect(roles.filter((role) => role === "doctor")).toHaveLength(1);
    expect(roles.filter((role) => role === "police")).toHaveLength(1);
    expect(roles.filter((role) => role === "citizen")).toHaveLength(4);
  });

  it("모두 직업을 확인해야 밤이 된다", () => {
    let state = createGame("TEST", { id: "p1", name: "방장" });
    for (let index = 2; index <= 4; index++) {
      state = addPlayer(state, { id: `p${index}`, name: `친구${index}` });
    }
    state = startGame(state, "p1", rng);
    for (const id of ["p1", "p2", "p3"]) state = confirmRole(state, id, NOW, rng);
    expect(state.phase).toBe("roleReveal");
    expect(confirmRole(state, "p4", NOW, rng).phase).toBe("night");
  });

  it("밤 시간은 3~10초 사이로만 정할 수 있다", () => {
    const state = createGame("TEST", { id: "p1", name: "방장" });
    const short = updateSettings(state, "p1", { nightThinkSeconds: 1, nightPickSeconds: 0 });
    expect(short.settings.nightThinkSeconds).toBe(3);
    expect(short.settings.nightPickSeconds).toBe(3);
    const long = updateSettings(state, "p1", { nightThinkSeconds: 60, nightPickSeconds: 11 });
    expect(long.settings.nightThinkSeconds).toBe(10);
    expect(long.settings.nightPickSeconds).toBe(10);
  });

  it("마피아 중 한 명이 대표가 된다", () => {
    let state = createGame("TEST", { id: "p1", name: "방장" });
    for (let index = 2; index <= 8; index++) {
      state = addPlayer(state, { id: `p${index}`, name: `친구${index}` });
    }
    state = startGame(state, "p1", Math.random);
    const mafiaIds = state.players
      .filter((player) => player.role === "mafia")
      .map((player) => player.id);
    expect([...state.mafiaOrder].sort()).toEqual([...mafiaIds].sort());
    expect(mafiaIds).toContain(mafiaLeaderId(state));
  });
});

describe("밤의 진행", () => {
  it("생각 → 선택 → 생각 → 선택 순서로 정해진 시간만큼 진행한다", () => {
    let state = nightGame(SIX, { nightThinkSeconds: 4, nightPickSeconds: 6 });
    expect(state.night?.step).toBe("think1");
    expect(state.phaseEndsAt).toBe(NOW + 4_000);

    expect(tickNight(state, NOW + 3_999, rng)).toBe(state);
    state = tickNight(state, NOW + 4_000, rng);
    expect(state.night?.step).toBe("pick1");
    expect(state.phaseEndsAt).toBe(NOW + 10_000);

    state = nextStep(state);
    expect(state.night?.step).toBe("think2");
    expect(state.phaseEndsAt).toBe(NOW + 14_000);

    state = nextStep(state);
    expect(state.night?.step).toBe("pick2");
    expect(state.phaseEndsAt).toBe(NOW + 20_000);

    state = nextStep(state);
    expect(state.phase).toBe("morning");
    expect(state.night).toBeNull();
  });

  it("늦게 확인해도 지난 단계를 한꺼번에 넘긴다", () => {
    const state = tickNight(nightGame(SIX), NOW + 60_000, rng);
    expect(state.phase).toBe("morning");
  });

  it("생각 시간에는 누를 수 없고, 선택 시간이 끝난 뒤에도 누를 수 없다", () => {
    const thinking = nightGame(SIX);
    expect(() => submitNightAction(thinking, "p5", "p1", NOW)).toThrow("아직 누를 수 없어요.");
    const picking = nextStep(thinking);
    expect(() => submitNightAction(picking, "p5", "p1", picking.phaseEndsAt!)).toThrow(
      "선택 시간이 끝났어요.",
    );
    expect(submitNightAction(picking, "p5", "p1", NOW).night?.firstPicks).toEqual({ p5: "p1" });
  });

  it("선택 시간 안에는 다시 누를 수 있고 마지막에 누른 사람으로 정해진다", () => {
    const state = tap(tap(nextStep(nightGame(SIX)), { p3: "p5" }), { p3: "p6" });
    expect(state.night?.firstPicks).toEqual({ p3: "p6" });
  });

  it("사람마다 버튼 배치가 다르고, 살아 있는 사람이 모두 들어 있다", () => {
    let state = createGame("TEST", { id: "p1", name: "방장" });
    for (let index = 2; index <= 8; index++) {
      state = addPlayer(state, { id: `p${index}`, name: `친구${index}` });
    }
    state = startGame(state, "p1", Math.random);
    for (const player of state.players) state = confirmRole(state, player.id, NOW, Math.random);

    const layouts = Object.values(state.night!.layouts);
    const everyone = state.players.map((player) => player.id);
    expect(layouts).toHaveLength(8);
    for (const layout of layouts) expect([...layout].sort()).toEqual([...everyone].sort());
    expect(new Set(layouts.map((layout) => layout.join())).size).toBeGreaterThan(1);
  });

  it("마피아는 동료를, 경찰은 자기 자신을 고를 수 없다", () => {
    const state = nightGame(SIX);
    expect(nightTargets(state, "p1")).toEqual(["p3", "p4", "p5", "p6"]);
    expect(nightTargets(state, "p4")).toEqual(["p1", "p2", "p3", "p5", "p6"]);
    expect(nightTargets(state, "p5")).toHaveLength(6);
    expect(() => tap(nextStep(state), { p2: "p1" })).toThrow("고를 수 없는 대상이에요.");
  });

  it("의사가 자기 자신을 지킬 수 있는지는 설정을 따른다", () => {
    expect(nightTargets(nightGame(SIX), "p3")).toContain("p3");
    expect(nightTargets(nightGame(SIX, { doctorSelfHeal: false }), "p3")).not.toContain("p3");
  });

  it("죽은 사람은 다음 밤에 행동하지 않는다", () => {
    let state = playNight(nightGame(SIX), { p1: "p5", p3: "p6" });
    state = castVotes(toVote(state), { p1: "p6", p2: "p6", p3: "p6", p4: "p6", p6: "p1" });
    state = castJudgments(advance(state, "p1", NOW, rng), { p1: false, p2: false, p3: false, p4: false });
    expect(state.phase).toBe("execution");
    state = nextStep(advance(state, "p1", NOW, rng));
    expect(state.night?.step).toBe("pick1");
    expect(state.day).toBe(2);
    expect(state.night?.layouts.p5).toBeUndefined();
    expect(() => submitNightAction(state, "p5", "p1", NOW)).toThrow("죽은 사람은 행동할 수 없어요.");
  });
});

describe("밤의 결과", () => {
  it("대표 마피아의 2차 선택이 목표가 된다", () => {
    const state = playNight(nightGame(SIX), { p1: "p5", p2: "p6" }, { p1: "p6", p2: "p5" });
    expect(state.phase).toBe("morning");
    expect(state.lastNight).toMatchObject({ killedId: "p6", saved: false, targetId: "p6" });
    expect(state.players.find((player) => player.id === "p6")?.alive).toBe(false);
    expect(state.players.find((player) => player.id === "p5")?.alive).toBe(true);
  });

  it("2차를 누르지 않으면 1차 선택이 그대로 쓰인다", () => {
    const state = playNight(nightGame(SIX), { p1: "p5", p3: "p5" });
    expect(state.lastNight).toMatchObject({ killedId: null, saved: true, targetId: "p5" });
    expect(state.players.every((player) => player.alive)).toBe(true);
  });

  it("의사가 2차에서 마음을 바꾸면 바꾼 사람을 지킨다", () => {
    const state = playNight(nightGame(SIX), { p1: "p5", p3: "p5" }, { p3: "p6" });
    expect(state.lastNight).toMatchObject({ killedId: "p5", saved: false });
  });

  it("대표가 한 번도 누르지 않았으면 다른 마피아의 1차 선택을 쓴다", () => {
    const state = playNight(nightGame(SIX), { p2: "p6" }, { p2: "p5" });
    expect(state.lastNight).toMatchObject({ killedId: "p6", targetId: "p6" });
  });

  it("마피아가 아무도 누르지 않으면 아무도 죽지 않는다", () => {
    const state = playNight(nightGame(SIX), { p3: "p5", p4: "p1" });
    expect(state.phase).toBe("morning");
    expect(state.lastNight).toMatchObject({ killedId: null, saved: false, targetId: null });
  });

  it("대표가 죽으면 남은 마피아가 대표를 이어받는다", () => {
    let state = playNight(nightGame(SIX), { p1: "p5", p3: "p5" });
    expect(mafiaLeaderId(state)).toBe("p1");
    state = castVotes(toVote(state), { p1: "p3", p2: "p1", p3: "p1", p4: "p1", p5: "p1", p6: "p1" });
    state = castJudgments(advance(state, "p1", NOW, rng), {
      p2: true,
      p3: true,
      p4: true,
      p5: true,
      p6: true,
    });
    expect(state.players.find((player) => player.id === "p1")?.alive).toBe(false);
    expect(mafiaLeaderId(state)).toBe("p2");

    state = playNight(advance(state, "p1", NOW, rng), { p2: "p6" });
    expect(state.lastNight).toMatchObject({ killedId: "p6" });
  });

  it("경찰의 조사 결과는 밤이 끝난 뒤에만 나오고, 2차 선택만 조사한다", () => {
    let state = tap(nextStep(nightGame(SIX)), { p4: "p2" });
    state = nextStep(nextStep(state));
    expect(toPlayerView(state, "p4").investigations).toEqual([]);

    state = nextStep(tap(state, { p4: "p5" }));
    expect(toPlayerView(state, "p4").investigations).toEqual([
      { day: 1, targetId: "p5", isMafia: false },
    ]);
    expect(toPlayerView(state, "p5").investigations).toEqual([]);
  });
});

describe("2차에 켜지는 불", () => {
  const TEN: Role[] = ["mafia", "mafia", "mafia", "doctor", "police", ...Array<Role>(5).fill("citizen")];

  it("2차가 시작되기 전에는 하얀불이 없고 동료의 선택도 보이지 않는다", () => {
    const state = tap(nextStep(nightGame(SIX)), { p1: "p5", p2: "p6" });
    expect(toPlayerView(state, "p1").night.whiteLightId).toBeNull();
    expect(toPlayerView(state, "p2").night.whiteLightId).toBeNull();
  });

  it("마피아의 하얀불은 동료의 1차 선택이다", () => {
    const state = nextStep(tap(nextStep(nightGame(SIX)), { p1: "p5", p2: "p6" }));
    const leaderView = toPlayerView(state, "p1").night;
    expect(leaderView.myFirstPickId).toBe("p5");
    expect(leaderView.whiteLightId).toBe("p6");
    expect(toPlayerView(state, "p2").night.whiteLightId).toBe("p5");
  });

  it("동료가 누르지 않았으면 마피아의 하얀불은 켜지지 않는다", () => {
    const state = nextStep(tap(nextStep(nightGame(SIX)), { p1: "p5" }));
    expect(toPlayerView(state, "p1").night.whiteLightId).toBeNull();
    expect(toPlayerView(state, "p2").night.whiteLightId).toBe("p5");
  });

  it("마피아가 아닌 사람과 혼자 남은 마피아에게는 아무 버튼에나 하얀불이 켜진다", () => {
    const six = nextStep(tap(nextStep(nightGame(SIX)), { p1: "p5", p2: "p6" }));
    for (const id of ["p3", "p4", "p5", "p6"]) {
      expect(six.night?.layouts[id]).toContain(toPlayerView(six, id).night.whiteLightId);
    }
    const four = nextStep(nextStep(nightGame(["mafia", "doctor", "police", "citizen"])));
    expect(toPlayerView(four, "p1").night.whiteLightId).not.toBeNull();
  });

  it("마피아가 셋이면 대표는 동료들의 선택을, 나머지는 대표의 선택을 본다", () => {
    const agreed = nextStep(tap(nextStep(nightGame(TEN)), { p1: "p6", p2: "p7", p3: "p7" }));
    expect(toPlayerView(agreed, "p1").night.whiteLightId).toBe("p7");
    expect(toPlayerView(agreed, "p2").night.whiteLightId).toBe("p6");
    expect(toPlayerView(agreed, "p3").night.whiteLightId).toBe("p6");

    const split = nextStep(tap(nextStep(nightGame(TEN)), { p1: "p6", p2: "p7", p3: "p8" }));
    expect(["p7", "p8"]).toContain(toPlayerView(split, "p1").night.whiteLightId);
  });
});

describe("낮 투표", () => {
  const afterNight = () => playNight(nightGame(SIX), { p1: "p5", p2: "p5", p3: "p5" });

  it("방장만 다음 단계로 넘길 수 있다", () => {
    const state = afterNight();
    expect(() => advance(state, "p2", NOW, rng)).toThrow(GameError);
    const discussion = advance(state, "p1", NOW, rng);
    expect(discussion.phase).toBe("discussion");
    expect(discussion.phaseEndsAt).toBe(NOW + 180_000);
  });

  it("자기 자신에게는 투표할 수 없다", () => {
    expect(() => submitVote(toVote(afterNight()), "p1", "p1", NOW)).toThrow(GameError);
  });

  it("가장 많이 지목된 사람이 최후 변론을 한다", () => {
    const state = castVotes(toVote(afterNight()), {
      p1: "p4",
      p2: "p4",
      p3: "p1",
      p4: "p1",
      p5: "p4",
      p6: "p2",
    });
    expect(state.phase).toBe("defense");
    expect(state.accusedId).toBe("p4");
    expect(state.phaseEndsAt).toBe(NOW + 30_000);
  });

  it("동점이고 다른 표가 있으면 동점자끼리만 다시 투표한다", () => {
    const state = castVotes(toVote(afterNight()), {
      p1: "p4",
      p2: "p4",
      p3: "p1",
      p4: "p1",
      p5: "p2",
      p6: "p3",
    });
    expect(state.phase).toBe("vote");
    expect(state.voteRound).toBe(2);
    expect(state.voteCandidates).toEqual(["p1", "p4"]);
    expect(state.votes).toEqual({});
    expect(() => submitVote(state, "p2", "p3", NOW)).toThrow(GameError);
  });

  it("재투표에서도 동점이면 아무도 죽지 않고 넘어간다", () => {
    let state = castVotes(toVote(afterNight()), {
      p1: "p4",
      p2: "p4",
      p3: "p1",
      p4: "p1",
      p5: "p2",
      p6: "p3",
    });
    state = castVotes(state, { p1: "p4", p2: "p4", p3: "p4", p4: "p1", p5: "p1", p6: "p1" });
    expect(state.phase).toBe("execution");
    expect(state.lastExecution).toEqual({ outcome: "tie", playerId: null, judgments: {} });
    expect(state.players.every((player) => player.alive)).toBe(true);
  });

  it("동점자들만 표를 나눠 가졌으면 재투표 없이 아무도 죽지 않는다", () => {
    const state = castVotes(toVote(afterNight()), {
      p1: "p4",
      p2: "p4",
      p3: "p1",
      p4: "p1",
      p5: "p1",
      p6: "p4",
    });
    expect(state.phase).toBe("execution");
    expect(state.lastExecution?.outcome).toBe("tie");
  });

  it("찬성이 더 많으면 처형하고, 같거나 적으면 살려 준다", () => {
    const accused = castVotes(toVote(afterNight()), {
      p1: "p5",
      p2: "p5",
      p3: "p5",
      p4: "p5",
      p5: "p1",
      p6: "p5",
    });
    const judging = advance(accused, "p1", NOW, rng);
    expect(judging.phase).toBe("judgment");
    expect(() => submitJudgment(judging, "p5", false)).toThrow(GameError);

    const executed = castJudgments(judging, { p1: true, p2: true, p3: true, p4: false, p6: false });
    expect(executed.lastExecution?.outcome).toBe("executed");
    expect(executed.players.find((player) => player.id === "p5")?.alive).toBe(false);

    const spared = castJudgments(judging, { p1: true, p2: true, p3: false, p4: false, p6: false });
    expect(spared.phase).toBe("execution");
    expect(spared.lastExecution?.outcome).toBe("spared");
    expect(spared.players.find((player) => player.id === "p5")?.alive).toBe(true);
  });

  it("찬반 투표를 끄면 변론 뒤 바로 처형한다", () => {
    const state = playNight(nightGame(SIX, { judgmentVote: false }), { p1: "p5", p2: "p5", p3: "p5" });
    const accused = castVotes(toVote(state), {
      p1: "p5",
      p2: "p5",
      p3: "p5",
      p4: "p5",
      p5: "p1",
      p6: "p5",
    });
    const executed = advance(accused, "p1", NOW, rng);
    expect(executed.phase).toBe("execution");
    expect(executed.lastExecution?.outcome).toBe("executed");
  });
});

describe("게임 끝", () => {
  it("밤에 죽은 뒤 마피아와 나머지 수가 같아지면 마피아가 이긴다", () => {
    const state = playNight(nightGame(["mafia", "doctor", "police", "citizen"]), {
      p1: "p4",
      p2: "p3",
    });
    expect(state.phase).toBe("morning");
    const voted = castVotes(toVote(state), { p1: "p2", p2: "p1", p3: "p2" });
    const executed = castJudgments(advance(voted, "p1", NOW, rng), { p1: true, p3: true });
    expect(executed.phase).toBe("gameOver");
    expect(executed.winner).toBe("mafia");
  });

  it("마지막 마피아가 처형되면 시민이 이긴다", () => {
    const state = playNight(nightGame(["mafia", "doctor", "police", "citizen"]), {
      p1: "p4",
      p2: "p4",
    });
    const voted = castVotes(toVote(state), { p1: "p2", p2: "p1", p3: "p1", p4: "p1" });
    const executed = castJudgments(advance(voted, "p1", NOW, rng), { p2: true, p3: true, p4: true });
    expect(executed.phase).toBe("gameOver");
    expect(executed.winner).toBe("citizen");
  });

  it("끝난 뒤 방장이 다시 하기를 누르면 같은 사람들로 대기실에 돌아간다", () => {
    const state = playNight(nightGame(["mafia", "doctor", "police", "citizen"]), {
      p1: "p4",
      p2: "p4",
    });
    const voted = castVotes(toVote(state), { p1: "p2", p2: "p1", p3: "p1", p4: "p1" });
    const over = castJudgments(advance(voted, "p1", NOW, rng), { p2: true, p3: true, p4: true });
    expect(() => resetToLobby(over, "p2")).toThrow(GameError);
    const lobby = resetToLobby(over, "p1");
    expect(lobby.phase).toBe("lobby");
    expect(lobby.players).toHaveLength(4);
    expect(lobby.players.every((player) => player.alive && player.role === null)).toBe(true);
    expect(lobby.winner).toBeNull();
  });
});

describe("플레이어별로 보이는 정보", () => {
  it("내 직업은 나만 알고, 참가자 목록에는 누구의 직업도 드러나지 않는다", () => {
    const state = nightGame(SIX);
    const citizenView = toPlayerView(state, "p5");
    expect(citizenView.me.role).toBe("citizen");
    expect(citizenView.players.every((player) => player.role === null)).toBe(true);
    expect(citizenView.teammateIds).toEqual([]);
  });

  it("마피아만 동료가 누구인지 안다", () => {
    const state = nightGame(SIX);
    const mafiaView = toPlayerView(state, "p1");
    expect(mafiaView.teammateIds).toEqual(["p2"]);
    expect(mafiaView.players.every((player) => player.role === null)).toBe(true);
    expect(toPlayerView(state, "p4").teammateIds).toEqual([]);
  });

  it("대표 마피아가 누구인지는 마피아만 안다", () => {
    const state = nightGame(SIX);
    expect(toPlayerView(state, "p1").leaderId).toBe("p1");
    expect(toPlayerView(state, "p2").leaderId).toBe("p1");
    expect(toPlayerView(state, "p4").leaderId).toBeNull();
  });

  it("밤에는 내 배치와 내 선택만 보인다", () => {
    const state = tap(nextStep(nightGame(SIX)), { p3: "p5", p4: "p6" });
    const view = toPlayerView(state, "p3").night;
    expect(view.step).toBe("pick1");
    expect(view.layout).toEqual(state.night?.layouts.p3);
    expect(view.myFirstPickId).toBe("p5");
    expect(view.mySecondPickId).toBeNull();
  });

  it("지난밤 마피아의 목표는 마피아만 알고, 내 선택은 나만 안다", () => {
    const state = playNight(nightGame(SIX), { p1: "p5", p3: "p5", p4: "p2" });
    expect(toPlayerView(state, "p2").lastNight).toEqual({
      killedId: null,
      saved: true,
      myPickId: null,
      mafiaTargetId: "p5",
    });
    expect(toPlayerView(state, "p4").lastNight).toEqual({
      killedId: null,
      saved: true,
      myPickId: "p2",
      mafiaTargetId: null,
    });
  });

  it("죽은 사람 직업 공개는 설정을 따른다", () => {
    const picks = { p1: "p5", p2: "p5", p3: "p6" };
    const hidden = toPlayerView(playNight(nightGame(SIX), picks), "p4");
    expect(hidden.players.find((player) => player.id === "p5")?.role).toBeNull();

    const shown = toPlayerView(playNight(nightGame(SIX, { revealRoleOnDeath: true }), picks), "p4");
    expect(shown.players.find((player) => player.id === "p5")?.role).toBe("citizen");
  });

  it("투표 내역은 공개 설정일 때만 누가 누구를 찍었는지 보인다", () => {
    const ballots = { p1: "p4", p2: "p4", p3: "p1", p4: "p1", p5: "p4", p6: "p2" };
    const picks = { p1: "p5", p2: "p5", p3: "p5" };
    const closed = toPlayerView(castVotes(toVote(playNight(nightGame(SIX), picks)), ballots), "p6");
    expect(closed.lastTally?.counts).toEqual({ p4: 3, p1: 2, p2: 1 });
    expect(closed.lastTally?.ballots).toBeNull();

    const open = toPlayerView(
      castVotes(toVote(playNight(nightGame(SIX, { openVote: true }), picks)), ballots),
      "p6",
    );
    expect(open.lastTally?.ballots).toEqual(ballots);
  });

  it("게임이 끝나면 모든 직업이 공개된다", () => {
    const state = playNight(nightGame(["mafia", "doctor", "police", "citizen"]), {
      p1: "p4",
      p2: "p4",
    });
    const voted = castVotes(toVote(state), { p1: "p2", p2: "p1", p3: "p1", p4: "p1" });
    const over = castJudgments(advance(voted, "p1", NOW, rng), { p2: true, p3: true, p4: true });
    expect(toPlayerView(over, "p4").players.map((player) => player.role)).toEqual([
      "mafia",
      "doctor",
      "police",
      "citizen",
    ]);
  });
});
