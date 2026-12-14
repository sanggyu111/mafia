import { describe, expect, it } from "vitest";
import {
  GameError,
  addPlayer,
  advance,
  armNightAction,
  confirmRole,
  createGame,
  forceNightStep,
  hostSkip,
  leaveRoom,
  mafiaLeaderId,
  nightTargets,
  removePlayer,
  resetToLobby,
  setReady,
  startGame,
  submitJudgment,
  submitNightAction,
  submitVote,
  tickNight,
  updateSettings,
} from "./engine.ts";
import { ABSTAIN } from "./rules.ts";
import type { GameState, Role, Settings } from "./types.ts";
import { toPlayerView } from "./view.ts";

const NOW = 1_000_000;
const rng = () => 0;

// 방장을 뺀 모두가 준비완료를 누른 상태로 만든다
function readyAll(state: GameState): GameState {
  return state.players.reduce(
    (next, player) => (player.isHost ? next : setReady(next, player.id, true)),
    state,
  );
}

// p1(방장)부터 순서대로 주어진 직업을 가진 채 첫날 밤에 들어선 게임을 만든다.
// 마피아가 여러 명이면 번호가 빠른 사람이 대표다.
function nightGame(roles: Role[], settings: Partial<Settings> = {}): GameState {
  let state = createGame("TEST", { id: "p1", name: "플레이1" });
  for (let index = 1; index < roles.length; index++) {
    state = addPlayer(state, { id: `p${index + 1}`, name: `플레이${index + 1}` });
  }
  state = updateSettings(state, "p1", settings);
  state = startGame(readyAll(state), "p1", rng);
  const players = state.players.map((player, index) => ({ ...player, role: roles[index] }));
  const mafiaOrder = players.filter((player) => player.role === "mafia").map((player) => player.id);
  state = { ...state, players, mafiaOrder };
  for (const player of state.players) state = confirmRole(state, player.id, NOW, rng);
  return state;
}

// 기다리지 않고 밤의 다음 단계로 넘긴다. 선택 단계면 누르지 않은 사람은 행동하지 않은 것이 된다.
function nextStep(state: GameState): GameState {
  return forceNightStep(state, NOW, rng);
}

function tap(state: GameState, picks: Record<string, string>): GameState {
  let next = state;
  for (const [playerId, targetId] of Object.entries(picks)) {
    next = submitNightAction(next, playerId, targetId, NOW);
  }
  return next;
}

// 밤 하나를 끝까지 진행한다. first는 1차, second는 2차 선택이고 적지 않은 사람은 누르지 않는다.
// 모두가 누르지 않은 선택 단계는 강제로 넘긴다.
function playNight(
  state: GameState,
  first: Record<string, string>,
  second: Record<string, string> = {},
): GameState {
  let next = tap(nextStep(state), first);
  if (next.night?.step === "pick1") next = nextStep(next);
  next = tap(nextStep(next), second);
  return next.night?.step === "pick2" ? nextStep(next) : next;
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
    expect(() => startGame(readyAll(state), "p1", rng)).toThrow(GameError);
    state = addPlayer(state, { id: "p4", name: "넷" });
    expect(startGame(readyAll(state), "p1", rng).phase).toBe("roleReveal");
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
    expect(() => startGame(readyAll(state), "p2", rng)).toThrow(GameError);
    expect(() => removePlayer(state, "p2", "p3")).toThrow(GameError);
    expect(() => removePlayer(state, "p1", "p1")).toThrow(GameError);
    expect(removePlayer(state, "p1", "p3").players).toHaveLength(4);
  });

  it("같은 닉네임과 너무 긴 닉네임은 받지 않는다", () => {
    const state = createGame("TEST", { id: "p1", name: "유진" });
    expect(() => addPlayer(state, { id: "p2", name: " 유진 " })).toThrow("같은 닉네임");
    expect(() => addPlayer(state, { id: "p2", name: "여섯글자닉네" })).toThrow("5글자");
    expect(addPlayer(state, { id: "p2", name: "다섯글자임" }).players[1].name).toBe("다섯글자임");
    expect(() => addPlayer(state, { id: "p2", name: "   " })).toThrow(GameError);
    expect(addPlayer(state, { id: "p2", name: " 지훈 " }).players[1].name).toBe("지훈");
  });

  it("방장을 뺀 모두가 준비완료를 눌러야 시작할 수 있다", () => {
    let state = createGame("TEST", { id: "p1", name: "방장" });
    for (let index = 2; index <= 4; index++) {
      state = addPlayer(state, { id: `p${index}`, name: `친구${index}` });
    }
    state = setReady(state, "p2", true);
    state = setReady(state, "p3", true);
    expect(() => startGame(state, "p1", rng)).toThrow("준비하지 않은");
    state = setReady(state, "p4", true);
    state = setReady(state, "p4", false);
    expect(() => startGame(state, "p1", rng)).toThrow("준비하지 않은");
    state = setReady(state, "p4", true);
    expect(() => setReady(state, "p1", true)).toThrow(GameError);
    expect(startGame(state, "p1", rng).phase).toBe("roleReveal");
  });

  it("준비한 사람이 내보내지거나 나가면 준비 목록에서도 빠진다", () => {
    let state = createGame("TEST", { id: "p1", name: "방장" });
    for (let index = 2; index <= 4; index++) {
      state = addPlayer(state, { id: `p${index}`, name: `친구${index}` });
      state = setReady(state, `p${index}`, true);
    }
    expect(removePlayer(state, "p1", "p2").ready).toEqual(["p3", "p4"]);
    expect(leaveRoom(state, "p3").ready).toEqual(["p2", "p4"]);
  });

  it("방장이 나가면 가장 먼저 들어온 사람이 방장이 된다", () => {
    let state = createGame("TEST", { id: "p1", name: "방장" });
    state = addPlayer(state, { id: "p2", name: "둘" });
    state = addPlayer(state, { id: "p3", name: "셋" });
    state = setReady(state, "p2", true);
    state = leaveRoom(state, "p1");
    expect(state.players.map((player) => [player.id, player.isHost])).toEqual([
      ["p2", true],
      ["p3", false],
    ]);
    // 새 방장은 시작 버튼을 누르므로 준비 목록에서 빠진다
    expect(state.ready).toEqual([]);
    state = leaveRoom(leaveRoom(state, "p2"), "p3");
    expect(state.players).toEqual([]);
  });

  it("한 판이 끝나고 대기실로 돌아오면 다시 준비해야 한다", () => {
    let state = createGame("TEST", { id: "p1", name: "방장" });
    for (let index = 2; index <= 4; index++) {
      state = addPlayer(state, { id: `p${index}`, name: `친구${index}` });
    }
    state = startGame(readyAll(state), "p1", rng);
    state = resetToLobby({ ...state, phase: "gameOver" }, "p1");
    expect(state.ready).toEqual([]);
    expect(toPlayerView(state, "p1").players.every((player) => !player.ready)).toBe(true);
  });

  it("시작하면 인원에 맞는 직업이 한 장씩 돌아간다", () => {
    let state = createGame("TEST", { id: "p1", name: "방장" });
    for (let index = 2; index <= 8; index++) {
      state = addPlayer(state, { id: `p${index}`, name: `친구${index}` });
    }
    const roles = startGame(readyAll(state), "p1", Math.random).players.map((player) => player.role);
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
    state = startGame(readyAll(state), "p1", rng);
    for (const id of ["p1", "p2", "p3"]) state = confirmRole(state, id, NOW, rng);
    expect(state.phase).toBe("roleReveal");
    expect(confirmRole(state, "p4", NOW, rng).phase).toBe("night");
  });

  it("밤 생각 시간은 3~10초 사이로만 정할 수 있다", () => {
    const state = createGame("TEST", { id: "p1", name: "방장" });
    expect(updateSettings(state, "p1", { nightThinkSeconds: 1 }).settings.nightThinkSeconds).toBe(3);
    expect(updateSettings(state, "p1", { nightThinkSeconds: 60 }).settings.nightThinkSeconds).toBe(10);
  });

  it("마피아 중 한 명이 대표가 된다", () => {
    let state = createGame("TEST", { id: "p1", name: "방장" });
    for (let index = 2; index <= 8; index++) {
      state = addPlayer(state, { id: `p${index}`, name: `친구${index}` });
    }
    state = startGame(readyAll(state), "p1", Math.random);
    const mafiaIds = state.players
      .filter((player) => player.role === "mafia")
      .map((player) => player.id);
    expect([...state.mafiaOrder].sort()).toEqual([...mafiaIds].sort());
    expect(mafiaIds).toContain(mafiaLeaderId(state));
  });
});

describe("밤의 진행", () => {
  it("생각 시간이 지나면 30초 선택으로 넘어가고, 모두 누르면 3초(+여유 0.5초) 뒤에 다음 단계로 넘어간다", () => {
    let state = nightGame(SIX, { nightThinkSeconds: 4 });
    expect(state.night?.step).toBe("think1");
    // 달이 날아오는 연출 2.5초 뒤에 생각 4초가 시작된다
    expect(state.phaseEndsAt).toBe(NOW + 6_500);

    expect(tickNight(state, NOW + 6_499, rng)).toBe(state);
    state = tickNight(state, NOW + 6_500, rng);
    expect(state.night?.step).toBe("pick1");
    // 선택 단계는 30초
    expect(state.phaseEndsAt).toBe(NOW + 36_500);

    state = tap(state, { p1: "p5", p2: "p5", p3: "p3", p4: "p1", p5: "p2" });
    expect(state.night?.step).toBe("pick1");
    expect(state.phaseEndsAt).toBe(NOW + 36_500);
    // 마지막 사람이 누르면 마감이 3초 뒤로 당겨진다. 그사이에는 다시 눌러 바꿀 수 있다.
    state = submitNightAction(state, "p6", "p1", NOW + 9_000);
    expect(state.night?.step).toBe("pick1");
    expect(state.phaseEndsAt).toBe(NOW + 12_000);
    state = submitNightAction(state, "p6", "p2", NOW + 10_000);
    expect(state.phaseEndsAt).toBe(NOW + 12_000);
    // 보이는 마감(12초)이 지나도 0.5초는 더 받아 준다
    expect(tickNight(state, NOW + 12_499, rng)).toBe(state);
    state = tickNight(state, NOW + 12_500, rng);
    expect(state.night?.step).toBe("think2");
    expect(state.night?.firstPicks.p6).toBe("p2");
    // 생각 시간은 실제로 넘어간 시각부터 잰다
    expect(state.phaseEndsAt).toBe(NOW + 16_500);

    state = tickNight(state, NOW + 16_500, rng);
    expect(state.night?.step).toBe("pick2");
    state = tap(state, { p1: "p5", p2: "p5", p3: "p3", p4: "p1", p5: "p2" });
    state = submitNightAction(state, "p6", "p1", NOW + 20_000);
    expect(state.night?.step).toBe("pick2");
    expect(tickNight(state, NOW + 23_499, rng).phase).toBe("night");
    state = tickNight(state, NOW + 23_500, rng);
    expect(state.phase).toBe("morning");
    expect(state.lastNight?.killedId).toBe("p5");
  });

  it("늦게 확인해도 생각 시간이 끝난 시각부터 잰다", () => {
    const state = tickNight(nightGame(SIX), NOW + 9_000, rng);
    expect(state.night?.step).toBe("pick1");
    expect(state.phaseEndsAt).toBe(NOW + 7_500 + 30_000);
  });

  it("30초 안에 다 누르지 않아도 시간이 되면 넘어간다", () => {
    let state = tickNight(nightGame(SIX), NOW + 7_500, rng);
    state = tap(state, { p1: "p5" });
    expect(tickNight(state, NOW + 37_999, rng)).toBe(state);
    state = tickNight(state, NOW + 38_000, rng);
    expect(state.night?.step).toBe("think2");
    expect(state.night?.firstPicks.p1).toBe("p5");
  });

  it("보이는 마감 직후 0.5초 안에 닿은 선택은 받아 준다", () => {
    let state = tickNight(nightGame(SIX), NOW + 7_500, rng);
    // 30초 마감(37.5초)이 지난 뒤 0.3초에 닿은 선택
    state = submitNightAction(state, "p1", "p6", NOW + 37_800);
    state = tickNight(state, NOW + 38_000, rng);
    expect(state.night?.step).toBe("think2");
    expect(state.night?.firstPicks.p1).toBe("p6");
  });

  it("골라 두기만 하고 시간이 끝나면 골라 둔 사람으로 정해진다", () => {
    let state = tickNight(nightGame(SIX), NOW + 7_500, rng);
    state = armNightAction(state, "p1", "p6");
    expect(toPlayerView(state, "p1").night.myArmedId).toBe("p6");
    state = tickNight(state, NOW + 38_000, rng);
    expect(state.night?.firstPicks.p1).toBe("p6");
    expect(state.night?.firstPicks.p2).toBe("p3");
    expect(state.night?.armed).toEqual({});
  });

  it("골라 두기는 정한 것으로 세지 않고, 정한 사람이 있으면 정한 쪽을 쓴다", () => {
    let state = nextStep(nightGame(SIX));
    state = armNightAction(state, "p1", "p6");
    expect(toPlayerView(state, "p1").submittedIds).toEqual([]);
    state = tap(state, { p1: "p5" });
    expect(nextStep(state).night?.firstPicks.p1).toBe("p5");
  });

  it("2차에 골라 두기만 하면 1차 선택 대신 골라 둔 사람으로 정해진다", () => {
    let state = nextStep(tap(nextStep(nightGame(SIX)), { p1: "p5", p2: "p5", p3: "p5" }));
    state = nextStep(state);
    expect(state.night?.step).toBe("pick2");
    state = nextStep(armNightAction(state, "p1", "p4"));
    expect(state.lastNight?.picks.p1).toBe("p4");
    expect(state.lastNight?.picks.p2).toBe("p5");
  });

  it("고를 수 없는 사람이나 생각 시간에는 골라 둘 수 없다", () => {
    const thinking = nightGame(SIX);
    expect(() => armNightAction(thinking, "p1", "p5")).toThrow("아직 누를 수 없어요.");
    expect(() => armNightAction(nextStep(thinking), "p2", "p1")).toThrow("고를 수 없는 대상이에요.");
  });

  it("생각 시간에는 누를 수 없다", () => {
    const thinking = nightGame(SIX);
    expect(() => submitNightAction(thinking, "p5", "p1", NOW)).toThrow("아직 누를 수 없어요.");
    const picking = nextStep(thinking);
    expect(submitNightAction(picking, "p5", "p1", NOW).night?.firstPicks).toEqual({ p5: "p1" });
  });

  it("선택 단계가 끝나기 전에는 다시 누를 수 있고 마지막에 누른 사람으로 정해진다", () => {
    const state = tap(tap(nextStep(nightGame(SIX)), { p3: "p5" }), { p3: "p6" });
    expect(state.night?.firstPicks).toEqual({ p3: "p6" });
  });

  it("사람마다 버튼 배치가 다르고, 살아 있는 사람이 모두 들어 있다", () => {
    let state = createGame("TEST", { id: "p1", name: "방장" });
    for (let index = 2; index <= 8; index++) {
      state = addPlayer(state, { id: `p${index}`, name: `친구${index}` });
    }
    state = startGame(readyAll(state), "p1", Math.random);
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

  it("의사는 자기 자신도 지킬 수 있다", () => {
    expect(nightTargets(nightGame(SIX), "p3")).toContain("p3");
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

  it("시간 안에 누르지 않은 사람은 대신 정해진다: 1차는 무작위, 2차는 1차 선택 그대로", () => {
    const afterFirst = nextStep(tap(nextStep(nightGame(SIX)), { p2: "p6" }));
    const firstPicks = afterFirst.night!.firstPicks;
    expect(Object.keys(firstPicks).sort()).toEqual(["p1", "p2", "p3", "p4", "p5", "p6"]);
    expect(firstPicks.p2).toBe("p6");
    const morning = nextStep(nextStep(afterFirst));
    expect(morning.lastNight?.picks).toEqual(firstPicks);
  });

  it("마피아가 아무도 누르지 않아도 누군가는 노려진다", () => {
    const state = playNight(nightGame(SIX), { p3: "p5", p4: "p1" });
    expect(state.phase).toBe("morning");
    expect(state.lastNight?.targetId).not.toBeNull();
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

  it("동료가 누르지 않았으면 대신 정해진 선택이 하얀불로 보인다", () => {
    const state = nextStep(tap(nextStep(nightGame(SIX)), { p1: "p5" }));
    expect(toPlayerView(state, "p1").night.whiteLightId).toBe(state.night?.firstPicks.p2);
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

describe("게임 기록", () => {
  function finishedGame() {
    const night = playNight(nightGame(["mafia", "doctor", "police", "citizen"]), {
      p1: "p4",
      p2: "p4",
      p3: "p1",
      p4: "p2",
    });
    const voted = castVotes(toVote(night), { p1: "p2", p2: "p1", p3: "p1", p4: "p1" });
    return { night, over: castJudgments(advance(voted, "p1", NOW, rng), { p2: true, p3: true, p4: false }) };
  }

  it("게임이 끝나기 전에는 기록을 보내지 않는다", () => {
    expect(toPlayerView(finishedGame().night, "p2").record).toBeNull();
  });

  it("밤마다 직업 있는 사람의 선택과 결과를, 낮마다 투표와 처형 결과를 담는다", () => {
    const record = toPlayerView(finishedGame().over, "p4").record;
    expect(record).toEqual({
      roomCode: "TEST",
      winner: "citizen",
      players: [
        { id: "0", name: "플레이1", role: "mafia" },
        { id: "1", name: "플레이2", role: "doctor" },
        { id: "2", name: "플레이3", role: "police" },
        { id: "3", name: "플레이4", role: "citizen" },
      ],
      nights: [
        {
          day: 1,
          actions: [
            { actorId: "0", targetId: "3" },
            { actorId: "1", targetId: "3" },
            { actorId: "2", targetId: "0" },
          ],
          targetId: "3",
          killedId: null,
          saved: true,
        },
      ],
      days: [
        {
          day: 1,
          votes: [{ round: 1, ballots: { "0": "1", "1": "0", "2": "0", "3": "0" } }],
          judgment: { accusedId: "0", judgments: { "1": true, "2": true, "3": false } },
          outcome: "executed",
          playerId: "0",
        },
      ],
    });
  });

  it("처형 없이 넘어간 낮도 결과가 남는다", () => {
    const state = playNight(nightGame(["mafia", "doctor", "police", "citizen", "citizen"]), {
      p1: "p4",
      p2: "p4",
    });
    const tied = castVotes(toVote(state), { p1: "p2", p2: "p1", p3: "p1", p4: "p2", p5: "p3" });
    const retied = castVotes(tied, { p1: "p2", p2: "p1", p3: "p1", p4: "p2", p5: "p2" });
    const spared = castJudgments(advance(retied, "p1", NOW, rng), { p1: false, p3: true, p4: false, p5: true });
    expect(spared.dayHistory).toEqual([
      { day: 1, outcome: "spared", playerId: "p2", judgments: { p1: false, p3: true, p4: false, p5: true } },
    ]);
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
    const state = playNight(nightGame(SIX), { p1: "p5", p2: "p6", p3: "p5", p4: "p2" });
    expect(toPlayerView(state, "p2").lastNight).toEqual({
      killedId: null,
      saved: true,
      myPickId: "p6",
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

describe("내 밤 기록", () => {
  // p1·p2 마피아(p1 대표), p3 의사, p4 경찰, p5·p6 시민
  const picks = { p1: "p5", p2: "p5", p4: "p1", p5: "p6", p6: "p1" };
  const logOf = (state: GameState, id: string) => toPlayerView(state, id).nightLog;

  it("모두 같은 모양으로 쌓이고, ●의 뜻은 직업마다 다르다", () => {
    const state = playNight(nightGame(SIX), { ...picks, p3: "p3" });
    expect(state.lastNight?.killedId).toBe("p5");
    expect(logOf(state, "p1")).toEqual([{ day: 1, pickId: "p5", marked: true, targetId: "p5" }]);
    expect(logOf(state, "p3")).toEqual([{ day: 1, pickId: "p3", marked: false, targetId: null }]);
    expect(logOf(state, "p4")).toEqual([{ day: 1, pickId: "p1", marked: true, targetId: null }]);
    expect(logOf(state, "p5")).toEqual([{ day: 1, pickId: "p6", marked: false, targetId: null }]);
    expect(logOf(state, "p6")).toEqual([{ day: 1, pickId: "p1", marked: false, targetId: null }]);
  });

  it("의사가 막으면 의사는 ●, 마피아는 ○가 된다", () => {
    const state = playNight(nightGame(SIX), { ...picks, p3: "p5" });
    expect(state.lastNight?.saved).toBe(true);
    expect(logOf(state, "p3")).toEqual([{ day: 1, pickId: "p5", marked: true, targetId: null }]);
    expect(logOf(state, "p1")).toEqual([{ day: 1, pickId: "p5", marked: false, targetId: "p5" }]);
  });

  it("동료 마피아는 내 선택이 아니라 대표가 정한 목표와 그 결과를 받는다", () => {
    // 대표 p1은 p5, 동료 p2는 p6을 골랐다. 목표는 대표의 선택(p5)이다.
    const state = playNight(nightGame(SIX), { ...picks, p2: "p6", p3: "p3" });
    expect(state.lastNight?.killedId).toBe("p5");
    expect(logOf(state, "p2")).toEqual([{ day: 1, pickId: "p6", marked: true, targetId: "p5" }]);
  });

  it("지난밤 요약(누가 죽었는지·의사가 막았는지)은 누구에게나 같다", () => {
    const killed = playNight(nightGame(SIX), { ...picks, p3: "p3" });
    const saved = playNight(nightGame(SIX), { ...picks, p3: "p5" });
    for (const id of ["p1", "p3", "p5"]) {
      expect(toPlayerView(killed, id).nightResults).toEqual([{ day: 1, killedId: "p5", saved: false }]);
      expect(toPlayerView(saved, id).nightResults).toEqual([{ day: 1, killedId: null, saved: true }]);
    }
  });

  it("밤이 지날 때마다 한 줄씩 늘어난다", () => {
    let state = playNight(nightGame(SIX), { ...picks, p3: "p5" });
    state = castVotes(toVote(state), { p1: "p6", p2: "p6", p3: "p6", p4: "p6", p5: "p6", p6: "p1" });
    state = castJudgments(advance(state, "p1", NOW, rng), { p1: true, p2: true, p3: true, p4: true, p5: true });
    state = playNight(advance(state, "p1", NOW, rng), { p1: "p4", p2: "p4", p3: "p3", p4: "p2", p5: "p1" });
    expect(logOf(state, "p4")).toEqual([
      { day: 1, pickId: "p1", marked: true, targetId: null },
      { day: 2, pickId: "p2", marked: true, targetId: null },
    ]);
  });
});

describe("투표 기록", () => {
  function dayOne(settings: Partial<Settings>) {
    let state = playNight(nightGame(SIX, settings), { p1: "p5", p2: "p5", p3: "p3" });
    state = castVotes(toVote(state), { p1: "p6", p2: "p6", p3: "p6", p4: "p6", p6: "p1" });
    return castJudgments(advance(state, "p1", NOW, rng), { p1: true, p2: false, p3: true, p4: true });
  }

  it("투표 내역 공개 설정일 때만 보인다", () => {
    expect(toPlayerView(dayOne({}), "p1").voteLog).toBeNull();
    expect(toPlayerView(dayOne({ openVote: true }), "p1").voteLog).not.toBeNull();
  });

  it("투표와 찬반 투표를 누가 누구에게 했는지 날짜와 함께 쌓는다", () => {
    const log = toPlayerView(dayOne({ openVote: true }), "p2").voteLog;
    expect(log).toEqual([
      { kind: "vote", day: 1, round: 1, ballots: { p1: "p6", p2: "p6", p3: "p6", p4: "p6", p6: "p1" } },
      { kind: "judgment", day: 1, accusedId: "p6", judgments: { p1: true, p2: false, p3: true, p4: true } },
    ]);
  });
});

describe("투표 기권", () => {
  function voteDay(settings: Partial<Settings>) {
    return toVote(playNight(nightGame(SIX, settings), { p1: "p5", p2: "p5", p3: "p3" }));
  }

  it("설정을 켜야 기권할 수 있다", () => {
    expect(() => castVotes(voteDay({}), { p1: ABSTAIN })).toThrow("기권은 할 수 없어요.");
    expect(castVotes(voteDay({ allowAbstain: true }), { p1: ABSTAIN }).votes).toEqual({ p1: ABSTAIN });
  });

  it("기권표는 누구의 득표에도 세지 않는다", () => {
    const state = castVotes(voteDay({ allowAbstain: true }), {
      p1: "p6",
      p2: ABSTAIN,
      p3: ABSTAIN,
      p4: "p2",
      p6: "p2",
    });
    expect(state.accusedId).toBe("p2");
    expect(toPlayerView(state, "p1").lastTally).toMatchObject({ counts: { p2: 2, p6: 1 }, abstained: 2 });
  });

  it("모두 기권하면 아무도 죽지 않는다", () => {
    const state = castVotes(voteDay({ allowAbstain: true }), {
      p1: ABSTAIN,
      p2: ABSTAIN,
      p3: ABSTAIN,
      p4: ABSTAIN,
      p6: ABSTAIN,
    });
    expect(state.phase).toBe("execution");
    expect(state.lastExecution?.outcome).toBe("tie");
  });
});

describe("방장 넘기기", () => {
  it("방장만 넘길 수 있다", () => {
    const picking = tickNight(nightGame(SIX), NOW + 7_500, rng);
    expect(() => hostSkip(picking, "p2", NOW, rng)).toThrow("방장만");
    expect(hostSkip(picking, "p1", NOW, rng).night?.step).toBe("think2");
  });

  it("밤 선택을 넘기면 골라 두기만 한 사람은 골라 둔 사람으로 정해진다", () => {
    const picking = armNightAction(tickNight(nightGame(SIX), NOW + 7_500, rng), "p4", "p6");
    expect(hostSkip(picking, "p1", NOW, rng).night?.firstPicks.p4).toBe("p6");
  });

  it("밤 생각 시간에는 넘길 수 없다", () => {
    expect(() => hostSkip(nightGame(SIX), "p1", NOW, rng)).toThrow("넘길 수 없어요");
  });

  it("투표는 안 낸 사람을 기권으로 보고 넘긴다", () => {
    const vote = toVote(playNight(nightGame(SIX), { p1: "p5", p2: "p5", p3: "p5" }));
    const state = hostSkip(castVotes(vote, { p1: "p6", p2: "p6" }), "p1", NOW, rng);
    expect(state.phase).toBe("defense");
    expect(state.accusedId).toBe("p6");
  });

  it("찬반 투표는 고른 사람만 센다", () => {
    let state = toVote(playNight(nightGame(SIX), { p1: "p5", p2: "p5", p3: "p5" }));
    state = castVotes(state, { p1: "p6", p2: "p6", p3: "p6", p4: "p6", p5: "p1", p6: "p1" });
    state = castJudgments(advance(state, "p1", NOW, rng), { p1: true, p2: true });
    state = hostSkip(state, "p1", NOW, rng);
    expect(state.lastExecution?.outcome).toBe("executed");
  });

  it("직업 확인을 안 한 사람이 있어도 밤으로 넘긴다", () => {
    let state = createGame("TEST", { id: "p1", name: "방장" });
    for (let index = 2; index <= 4; index++) state = addPlayer(state, { id: `p${index}`, name: `친구${index}` });
    state = startGame(readyAll(state), "p1", rng);
    expect(hostSkip(state, "p1", NOW, rng).phase).toBe("night");
  });
});

describe("첫날 낮부터 시작", () => {
  it("기본은 밤부터 시작한다", () => {
    const state = nightGame(SIX);
    expect(state.settings.startWithDay).toBe(false);
    expect(state.phase).toBe("night");
  });

  it("켜면 모두 직업을 확인한 뒤 1번째 낮 토론부터 한다", () => {
    const state = nightGame(SIX, { startWithDay: true });
    expect(state.phase).toBe("discussion");
    expect(state.day).toBe(1);
    expect(state.night).toBeNull();
    expect(state.phaseEndsAt).toBe(NOW + 180_000);
  });

  it("방장이 직업 확인을 넘겨도 토론부터 한다", () => {
    let state = createGame("TEST", { id: "p1", name: "방장" });
    for (let index = 2; index <= 4; index++) state = addPlayer(state, { id: `p${index}`, name: `친구${index}` });
    state = updateSettings(state, "p1", { startWithDay: true });
    state = startGame(readyAll(state), "p1", rng);
    expect(hostSkip(state, "p1", NOW, rng).phase).toBe("discussion");
  });

  it("1번째 낮 다음은 1번째 밤, 그다음은 2번째 아침이다", () => {
    let state = advance(nightGame(SIX, { startWithDay: true }), "p1", NOW, rng);
    state = castVotes(state, { p1: "p5", p2: "p5", p3: "p5", p4: "p5", p5: "p1", p6: "p5" });
    state = castJudgments(advance(state, "p1", NOW, rng), { p1: true, p2: true, p3: true, p4: true, p6: true });
    expect(state.phase).toBe("execution");
    expect(state.dayHistory.map((entry) => entry.day)).toEqual([1]);

    state = advance(state, "p1", NOW, rng);
    expect(state.phase).toBe("night");
    expect(state.day).toBe(1);

    state = playNight(state, { p1: "p6", p3: "p6" });
    expect(state.phase).toBe("morning");
    expect(state.day).toBe(2);
    expect(state.nightHistory.map((entry) => entry.day)).toEqual([1]);
  });
});

describe("마피아 수 최대치", () => {
  it("방장이 고를 수 있는 마피아 수는 최대 인원의 절반까지다", () => {
    const state = updateSettings(createGame("TEST", { id: "p1", name: "방장" }), "p1", { mafiaCount: 9 });
    expect(state.settings.mafiaCount).toBe(5);
  });

  it("인원의 절반까지 마피아로 시작할 수 있다", () => {
    let state = createGame("TEST", { id: "p1", name: "방장" });
    for (let index = 2; index <= 6; index++) state = addPlayer(state, { id: `p${index}`, name: `친구${index}` });
    state = updateSettings(state, "p1", { mafiaCount: 3 });
    state = startGame(readyAll(state), "p1", rng);
    expect(state.players.filter((player) => player.role === "mafia")).toHaveLength(3);
    expect(state.phase).toBe("roleReveal");
  });
});
