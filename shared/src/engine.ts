import {
  ABSTAIN,
  MAX_PLAYERS,
  MIN_PLAYERS,
  buildRoleDeck,
  checkWinner,
  decideVote,
  effectiveMafiaCount,
  isPickStep,
  maxMafiaCount,
  pickMafiaTarget,
  shuffle,
} from "./rules.ts";
import { nicknameProblem } from "./room.ts";
import type { ExecutionResult, GameState, NightState, NightStep, Phase, Player, Rng, Settings } from "./types.ts";

// 규칙에 어긋난 요청일 때 던진다. message는 화면에 그대로 보여 준다.
export class GameError extends Error {}

export const DEFAULT_SETTINGS: Settings = {
  mafiaCount: null,
  discussionSeconds: 180,
  defenseSeconds: 30,
  nightThinkSeconds: 5,
  revealRoleOnDeath: false,
  judgmentVote: true,
  openVote: false,
  allowAbstain: false,
  startWithDay: false,
};

// 밤이 될 때 달이 날아와 "밤이 되었습니다"를 보여 주는 연출 시간. 생각 시간이 이만큼 늦게 시작해 연출에 잡아먹히지 않는다.
export const NIGHT_INTRO_MS = 2500;
// 밤 선택 단계 하나에 주는 시간. 이 안에 누르지 않은 사람은 대신 정해 준다.
export const NIGHT_PICK_MS = 30_000;
// 밤 선택 단계에서 모두 누른 뒤 다음 단계로 넘어가기까지 기다리는 시간. 그동안은 다시 눌러 바꿀 수 있다.
export const NIGHT_PICK_GRACE_MS = 3000;
// 밤 선택 단계는 화면에 보이는 마감(phaseEndsAt)이 지나도 이만큼 더 받아 준 뒤에 넘어간다.
// 마감 직전에 누른 것이 서버에 늦게 닿아도 거절되지 않게 하는 여유다. 화면은 보이는 마감에 버튼을 잠근다.
export const NIGHT_PICK_LATE_MS = 500;

type NewPlayer = { id: string; name: string };

function freshRound() {
  return {
    ready: [],
    roleConfirmed: [],
    mafiaOrder: [],
    night: null,
    investigations: [],
    lastNight: null,
    nightHistory: [],
    voteLog: [],
    dayHistory: [],
    voteRound: 0,
    voteCandidates: [],
    votes: {},
    lastTally: null,
    accusedId: null,
    judgments: {},
    lastExecution: null,
    phaseEndsAt: null,
    winner: null,
  } satisfies Partial<GameState>;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function getPlayer(state: GameState, playerId: string): Player {
  const player = state.players.find((candidate) => candidate.id === playerId);
  if (!player) throw new GameError("방에 없는 플레이어예요.");
  return player;
}

function requirePhase(state: GameState, phase: GameState["phase"]) {
  if (state.phase !== phase) throw new GameError("지금은 할 수 없는 행동이에요.");
}

function requireHost(state: GameState, playerId: string) {
  if (!getPlayer(state, playerId).isHost) throw new GameError("방장만 할 수 있어요.");
}

function aliveIds(state: GameState): string[] {
  return state.players.filter((player) => player.alive).map((player) => player.id);
}

function isEveryoneDone(required: string[], done: string[]): boolean {
  return required.every((id) => done.includes(id));
}

function getNight(state: GameState): NightState {
  if (state.phase !== "night" || !state.night) throw new GameError("지금은 할 수 없는 행동이에요.");
  return state.night;
}

// 마피아의 목표를 최종 결정하는 대표. 대표가 죽으면 순서의 다음 마피아가 이어받는다.
export function mafiaLeaderId(state: GameState): string | null {
  const alive = aliveIds(state);
  return state.mafiaOrder.find((id) => alive.includes(id)) ?? null;
}

function checkedName(name: string): string {
  const problem = nicknameProblem(name);
  if (problem) throw new GameError(problem);
  return name.trim();
}

export function createGame(roomCode: string, host: NewPlayer): GameState {
  return {
    roomCode,
    phase: "lobby",
    day: 0,
    settings: DEFAULT_SETTINGS,
    players: [{ id: host.id, name: checkedName(host.name), isHost: true, alive: true, role: null }],
    ...freshRound(),
  };
}

export function addPlayer(state: GameState, player: NewPlayer): GameState {
  requirePhase(state, "lobby");
  const name = checkedName(player.name);
  if (state.players.length >= MAX_PLAYERS) {
    throw new GameError(`최대 ${MAX_PLAYERS}명까지 들어올 수 있어요.`);
  }
  if (state.players.some((existing) => existing.id === player.id)) {
    throw new GameError("이미 방에 들어와 있어요.");
  }
  // 투표 버튼은 이름으로만 구별하므로 같은 이름이 둘이면 안 된다
  if (state.players.some((existing) => existing.name === name)) {
    throw new GameError("같은 닉네임이 이미 있어요.");
  }
  return {
    ...state,
    players: [...state.players, { id: player.id, name, isHost: false, alive: true, role: null }],
  };
}

function withoutPlayer(state: GameState, playerId: string): GameState {
  return {
    ...state,
    players: state.players.filter((player) => player.id !== playerId),
    ready: state.ready.filter((id) => id !== playerId),
  };
}

export function removePlayer(state: GameState, hostId: string, targetId: string): GameState {
  requirePhase(state, "lobby");
  requireHost(state, hostId);
  if (getPlayer(state, targetId).isHost) throw new GameError("방장은 내보낼 수 없어요.");
  return withoutPlayer(state, targetId);
}

// 대기실에서 스스로 나간다. 방장이 나가면 가장 먼저 들어온 사람이 방장을 이어받는다.
// 마지막 사람이 나가면 players가 빈 상태를 돌려주고, 방을 지우는 일은 부르는 쪽이 한다.
export function leaveRoom(state: GameState, playerId: string): GameState {
  requirePhase(state, "lobby");
  const leaving = getPlayer(state, playerId);
  const next = withoutPlayer(state, playerId);
  const [newHost] = next.players;
  if (!leaving.isHost || !newHost) return next;
  return {
    ...next,
    players: next.players.map((player) => ({ ...player, isHost: player.id === newHost.id })),
    ready: next.ready.filter((id) => id !== newHost.id),
  };
}

export function setReady(state: GameState, playerId: string, ready: boolean): GameState {
  requirePhase(state, "lobby");
  if (getPlayer(state, playerId).isHost) throw new GameError("방장은 준비할 필요가 없어요.");
  const others = state.ready.filter((id) => id !== playerId);
  return { ...state, ready: ready ? [...others, playerId] : others };
}

// 준비완료를 아직 누르지 않은 사람 (방장 제외)
export function notReadyIds(state: GameState): string[] {
  return state.players
    .filter((player) => !player.isHost && !state.ready.includes(player.id))
    .map((player) => player.id);
}

export function updateSettings(
  state: GameState,
  hostId: string,
  patch: Partial<Settings>,
): GameState {
  requirePhase(state, "lobby");
  requireHost(state, hostId);
  const merged = { ...state.settings, ...patch };
  return {
    ...state,
    settings: {
      ...merged,
      mafiaCount:
        merged.mafiaCount === null ? null : clamp(merged.mafiaCount, 1, maxMafiaCount(MAX_PLAYERS)),
      discussionSeconds: clamp(merged.discussionSeconds, 60, 600),
      defenseSeconds: clamp(merged.defenseSeconds, 10, 120),
      nightThinkSeconds: clamp(merged.nightThinkSeconds, 3, 10),
    },
  };
}

export function startGame(state: GameState, hostId: string, rng: Rng): GameState {
  requirePhase(state, "lobby");
  requireHost(state, hostId);
  const playerCount = state.players.length;
  if (playerCount < MIN_PLAYERS) {
    throw new GameError(`${MIN_PLAYERS}명 이상 모여야 시작할 수 있어요.`);
  }
  if (playerCount > MAX_PLAYERS) {
    throw new GameError(`최대 ${MAX_PLAYERS}명까지 할 수 있어요.`);
  }
  if (notReadyIds(state).length > 0) {
    throw new GameError("아직 준비하지 않은 사람이 있어요.");
  }
  const deck = shuffle(
    buildRoleDeck(playerCount, effectiveMafiaCount(state.settings, playerCount)),
    rng,
  );
  const players = state.players.map((player, index) => ({
    ...player,
    alive: true,
    role: deck[index],
  }));
  const mafiaIds = players.filter((player) => player.role === "mafia").map((player) => player.id);
  return {
    ...state,
    ...freshRound(),
    phase: "roleReveal",
    day: 1,
    players,
    mafiaOrder: shuffle(mafiaIds, rng),
  };
}

// 이번 단계에서 행동해야 하는 사람
export function requiredActors(state: GameState): string[] {
  switch (state.phase) {
    case "roleReveal":
      return state.players.map((player) => player.id);
    case "night":
      return state.night && isPickStep(state.night.step) ? aliveIds(state) : [];
    case "vote":
      return aliveIds(state);
    case "judgment":
      return aliveIds(state).filter((id) => id !== state.accusedId);
    default:
      return [];
  }
}

// 이번 단계에서 행동을 마친 사람
export function submittedActors(state: GameState): string[] {
  switch (state.phase) {
    case "roleReveal":
      return state.roleConfirmed;
    case "night":
      if (state.night?.step === "pick1") return Object.keys(state.night.firstPicks);
      if (state.night?.step === "pick2") return Object.keys(state.night.secondPicks);
      return [];
    case "vote":
      return Object.keys(state.votes);
    case "judgment":
      return Object.keys(state.judgments);
    default:
      return [];
  }
}

// 밤은 생각 시간부터 시작한다 (달이 날아오는 연출 시간만큼 더 길게). 전날 낮의 투표·처형 기록은 이때 지운다.
function beginNight(state: GameState, now: number, rng: Rng): GameState {
  const alive = aliveIds(state);
  const layouts: Record<string, string[]> = {};
  for (const id of alive) layouts[id] = shuffle(alive, rng);
  return {
    ...state,
    phase: "night",
    night: { step: "think1", layouts, firstPicks: {}, secondPicks: {}, armed: {}, whiteLights: {} },
    lastTally: null,
    accusedId: null,
    lastExecution: null,
    phaseEndsAt: now + NIGHT_INTRO_MS + state.settings.nightThinkSeconds * 1000,
  };
}

function beginDiscussion(state: GameState, now: number): GameState {
  return { ...state, phase: "discussion", phaseEndsAt: now + state.settings.discussionSeconds * 1000 };
}

function beginFirstRound(state: GameState, now: number, rng: Rng): GameState {
  return state.settings.startWithDay ? beginDiscussion(state, now) : beginNight(state, now, rng);
}

export function confirmRole(state: GameState, playerId: string, now: number, rng: Rng): GameState {
  requirePhase(state, "roleReveal");
  getPlayer(state, playerId);
  if (state.roleConfirmed.includes(playerId)) return state;
  const next = { ...state, roleConfirmed: [...state.roleConfirmed, playerId] };
  return isEveryoneDone(requiredActors(next), next.roleConfirmed)
    ? beginFirstRound(next, now, rng)
    : next;
}

// 밤에 고를 수 있는 대상. 화면에는 모두 같은 버튼이 보이지만 직업마다 눌리는 대상이 다르다.
export function nightTargets(state: GameState, playerId: string): string[] {
  const actor = getPlayer(state, playerId);
  if (!actor.alive) return [];
  const alive = state.players.filter((player) => player.alive);
  const others = alive.filter((player) => player.id !== playerId);
  switch (actor.role) {
    case "mafia":
      return alive.filter((player) => player.role !== "mafia").map((player) => player.id);
    case "doctor":
      // 의사는 자기 자신도 지킬 수 있다
      return alive.map((player) => player.id);
    case "police":
      return others.map((player) => player.id);
    default:
      // 시민의 선택은 아무 효과가 없으니 누구든 누를 수 있다
      return alive.map((player) => player.id);
  }
}

function withDeath(state: GameState, playerId: string): GameState {
  const players = state.players.map((player) =>
    player.id === playerId ? { ...player, alive: false } : player,
  );
  return { ...state, players, winner: checkWinner(players) };
}

// 2차에 켜지는 하얀불을 정한다. 모든 화면에 하나씩 켜져서 화면만 봐서는 직업을 알 수 없다.
function pickWhiteLights(state: GameState, night: NightState, rng: Rng): Record<string, string> {
  const alive = state.players.filter((player) => player.alive);
  const mafiaIds = alive.filter((player) => player.role === "mafia").map((player) => player.id);
  const leaderId = mafiaLeaderId(state);
  const lights: Record<string, string> = {};
  for (const player of alive) {
    if (player.role !== "mafia" || mafiaIds.length === 1) {
      lights[player.id] = alive[Math.floor(rng() * alive.length)].id;
      continue;
    }
    // 대표는 동료의 선택을, 나머지 마피아는 대표의 선택을 본다.
    // 대표의 동료가 둘이고 선택이 갈리면 그중 하나를 무작위로 보여 준다.
    const shownIds = player.id === leaderId ? mafiaIds.filter((id) => id !== leaderId) : [leaderId];
    const picks = shownIds.flatMap((id) => (id && id in night.firstPicks ? [night.firstPicks[id]] : []));
    const shown = pickMafiaTarget(picks, rng);
    if (shown) lights[player.id] = shown;
  }
  return lights;
}

function resolveNight(state: GameState, night: NightState, rng: Rng): GameState {
  const alive = state.players.filter((player) => player.alive);
  // 2차를 누르지 않고 넘어갔으면(목업의 단계 넘기기) 1차 선택을 그대로 쓴다
  const picks = { ...night.firstPicks, ...night.secondPicks };

  // 목표는 대표 마피아가 정한다. 대표가 한 번도 누르지 않았을 때만 다른 마피아의 1차 선택을 쓴다.
  const leaderId = mafiaLeaderId(state);
  const followerPicks = alive
    .filter((player) => player.role === "mafia" && player.id !== leaderId)
    .flatMap((player) => (player.id in night.firstPicks ? [night.firstPicks[player.id]] : []));
  const leaderPick = leaderId !== null && leaderId in picks ? picks[leaderId] : null;
  const targetId = leaderPick ?? pickMafiaTarget(followerPicks, rng);

  const doctor = alive.find((player) => player.role === "doctor");
  const saved = targetId !== null && doctor !== undefined && picks[doctor.id] === targetId;
  const killedId = saved ? null : targetId;

  // 조사 결과는 밤이 끝난 뒤에 알려 준다. 1차 직후에 알려 주면 하룻밤에 두 명을 조사할 수 있다.
  const police = alive.find((player) => player.role === "police");
  const investigations =
    police && police.id in picks
      ? [
          ...state.investigations,
          {
            day: state.day,
            policeId: police.id,
            targetId: picks[police.id],
            isMafia: getPlayer(state, picks[police.id]).role === "mafia",
          },
        ]
      : state.investigations;

  const after = killedId ? withDeath(state, killedId) : state;
  const lastNight = { killedId, saved, targetId, picks };
  return {
    ...after,
    phase: after.winner ? "gameOver" : "morning",
    day: state.settings.startWithDay ? state.day + 1 : state.day,
    night: null,
    investigations,
    lastNight,
    nightHistory: [...state.nightHistory, { ...lastNight, day: state.day }],
    phaseEndsAt: null,
  };
}

// 생각 단계는 정해진 시간이 지나면, 선택 단계는 살아 있는 모두가 누르면 다음으로 넘어간다
// 선택 시간 안에 정하지 않은 사람은 골라 둔 사람으로, 골라 두지도 않았으면 1차는 무작위, 2차는 1차 선택 그대로.
// 그래서 마피아는 언제나 누군가를 노리고, 폰을 내려놓은 사람이 있어도 밤이 멈추지 않는다.
function fillMissingPicks(state: GameState, night: NightState, rng: Rng): NightState {
  const key = night.step === "pick1" ? "firstPicks" : "secondPicks";
  const picks = { ...night[key] };
  for (const id of aliveIds(state)) {
    if (id in picks) continue;
    const targets = nightTargets(state, id);
    const armed = night.armed?.[id];
    const first = key === "secondPicks" ? night.firstPicks[id] : undefined;
    picks[id] =
      armed && targets.includes(armed)
        ? armed
        : first && targets.includes(first)
          ? first
          : targets[Math.floor(rng() * targets.length)];
  }
  return { ...night, [key]: picks, armed: {} };
}

function nextNightStep(state: GameState, now: number, rng: Rng): GameState {
  const night = getNight(state);
  const thinkSeconds = state.settings.nightThinkSeconds * 1000;
  switch (night.step) {
    case "think1":
      return { ...state, night: { ...night, step: "pick1" }, phaseEndsAt: now + NIGHT_PICK_MS };
    case "pick1": {
      const filled = fillMissingPicks(state, night, rng);
      return {
        ...state,
        night: { ...filled, step: "think2", whiteLights: pickWhiteLights(state, filled, rng) },
        phaseEndsAt: now + thinkSeconds,
      };
    }
    case "think2":
      return { ...state, night: { ...night, step: "pick2", armed: {} }, phaseEndsAt: now + NIGHT_PICK_MS };
    case "pick2":
      return resolveNight(state, fillMissingPicks(state, night, rng), rng);
  }
}

// 정해진 시각(생각 시간 끝, 또는 모두 누른 뒤 3초)이 지났으면 다음 단계로 넘긴다. 아직이면 그대로 돌려준다.
// 밤이 실제로 다음 단계로 넘어가는 시각. 선택 단계는 보이는 마감에 NIGHT_PICK_LATE_MS를 더한다.
// 화면(시간 확인 요청)과 목업도 이 시각에 맞춰 넘긴다.
export function nightStepDueAt(phase: Phase, step: NightStep | null, phaseEndsAt: number | null): number | null {
  if (phase !== "night" || phaseEndsAt === null || step === null) return null;
  return phaseEndsAt + (isPickStep(step) ? NIGHT_PICK_LATE_MS : 0);
}

export function tickNight(state: GameState, now: number, rng: Rng): GameState {
  const due = nightStepDueAt(state.phase, state.night?.step ?? null, state.phaseEndsAt);
  if (due === null || now < due) return state;
  // 늦게 확인해도 정해진 시각을 기준으로 넘긴다
  return nextNightStep(state, due, rng);
}

// 기다리지 않고 바로 다음 단계로 넘긴다. 목업 조작과 테스트에서만 쓴다.
// 선택 단계를 이렇게 넘기면 누르지 않은 사람은 행동하지 않은 것으로 본다.
export function forceNightStep(state: GameState, now: number, rng: Rng): GameState {
  return nextNightStep(state, now, rng);
}

// 선택 단계가 끝나기 전까지는 몇 번이든 다시 누를 수 있고 마지막에 누른 사람으로 정해진다.
// 30초가 지나거나, 마지막 사람이 누르고 3초가 지나면 다음 단계로 넘어간다 (tickNight가 넘긴다).
export function submitNightAction(
  state: GameState,
  playerId: string,
  targetId: string,
  now: number,
): GameState {
  const night = getNight(state);
  if (!getPlayer(state, playerId).alive) throw new GameError("죽은 사람은 행동할 수 없어요.");
  if (!isPickStep(night.step)) throw new GameError("아직 누를 수 없어요.");
  if (!nightTargets(state, playerId).includes(targetId)) {
    throw new GameError("고를 수 없는 대상이에요.");
  }
  const picks = night.step === "pick1" ? "firstPicks" : "secondPicks";
  const next = {
    ...state,
    night: { ...night, [picks]: { ...night[picks], [playerId]: targetId } },
  };
  // 모두 눌렀으면 3초 뒤에 넘어가도록 마감을 당긴다. 그사이 다시 눌러도 마감은 그대로다.
  if (isEveryoneDone(requiredActors(next), submittedActors(next))) {
    const closing = now + NIGHT_PICK_GRACE_MS;
    return { ...next, phaseEndsAt: Math.min(next.phaseEndsAt ?? closing, closing) };
  }
  return next;
}

export function armNightAction(state: GameState, playerId: string, targetId: string): GameState {
  const night = getNight(state);
  if (!getPlayer(state, playerId).alive) throw new GameError("죽은 사람은 행동할 수 없어요.");
  if (!isPickStep(night.step)) throw new GameError("아직 누를 수 없어요.");
  if (!nightTargets(state, playerId).includes(targetId)) {
    throw new GameError("고를 수 없는 대상이에요.");
  }
  return { ...state, night: { ...night, armed: { ...night.armed, [playerId]: targetId } } };
}

function withExecution(state: GameState, lastExecution: ExecutionResult): GameState {
  return {
    ...state,
    lastExecution,
    dayHistory: [...state.dayHistory, { ...lastExecution, day: state.day }],
    phaseEndsAt: null,
  };
}

function executeAccused(state: GameState, judgments: Record<string, boolean>): GameState {
  if (!state.accusedId) throw new GameError("지목된 사람이 없어요.");
  const after = withDeath(state, state.accusedId);
  return withExecution(
    { ...after, phase: after.winner ? "gameOver" : "execution" },
    { outcome: "executed", playerId: state.accusedId, judgments },
  );
}

// 방장이 다음 단계로 넘긴다
export function advance(state: GameState, hostId: string, now: number, rng: Rng): GameState {
  requireHost(state, hostId);
  switch (state.phase) {
    case "morning":
      return beginDiscussion(state, now);
    case "discussion":
      return {
        ...state,
        phase: "vote",
        voteRound: 1,
        voteCandidates: aliveIds(state),
        votes: {},
        lastTally: null,
        accusedId: null,
        judgments: {},
        lastExecution: null,
        phaseEndsAt: null,
      };
    case "defense":
      return state.settings.judgmentVote
        ? { ...state, phase: "judgment", judgments: {}, phaseEndsAt: null }
        : executeAccused(state, {});
    case "execution":
      return { ...beginNight(state, now, rng), day: state.settings.startWithDay ? state.day : state.day + 1 };
    default:
      throw new GameError("지금은 넘길 수 없어요.");
  }
}

function resolveVote(state: GameState, now: number): GameState {
  const lastTally = { round: state.voteRound, ballots: state.votes };
  state = {
    ...state,
    voteLog: [
      ...state.voteLog,
      { kind: "vote", day: state.day, round: state.voteRound, ballots: state.votes },
    ],
  };
  const decision = decideVote(state.votes);
  switch (decision.type) {
    case "accused":
      return {
        ...state,
        phase: "defense",
        accusedId: decision.playerId,
        lastTally,
        phaseEndsAt: now + state.settings.defenseSeconds * 1000,
      };
    case "revote":
      return {
        ...state,
        voteRound: state.voteRound + 1,
        voteCandidates: aliveIds(state).filter((id) => decision.candidates.includes(id)),
        votes: {},
        lastTally,
      };
    case "noDeath":
      return withExecution(
        { ...state, phase: "execution", accusedId: null, lastTally },
        { outcome: "tie", playerId: null, judgments: {} },
      );
  }
}

export function submitVote(
  state: GameState,
  playerId: string,
  targetId: string,
  now: number,
): GameState {
  requirePhase(state, "vote");
  if (!getPlayer(state, playerId).alive) throw new GameError("죽은 사람은 투표할 수 없어요.");
  if (playerId in state.votes) throw new GameError("이미 투표했어요.");
  if (targetId === ABSTAIN) {
    if (!state.settings.allowAbstain) throw new GameError("기권은 할 수 없어요.");
  } else {
    if (targetId === playerId) throw new GameError("자기 자신에게는 투표할 수 없어요.");
    if (!state.voteCandidates.includes(targetId)) throw new GameError("고를 수 없는 대상이에요.");
  }
  const next = { ...state, votes: { ...state.votes, [playerId]: targetId } };
  return isEveryoneDone(requiredActors(next), submittedActors(next)) ? resolveVote(next, now) : next;
}

// 찬성(처형)이 반대보다 많아야 처형한다. 같으면 살려 준다.
function resolveJudgment(state: GameState): GameState {
  if (state.accusedId) {
    state = {
      ...state,
      voteLog: [
        ...state.voteLog,
        { kind: "judgment", day: state.day, accusedId: state.accusedId, judgments: state.judgments },
      ],
    };
  }
  const answers = Object.values(state.judgments);
  const yes = answers.filter((execute) => execute).length;
  if (yes > answers.length - yes) return executeAccused(state, state.judgments);
  return withExecution(
    { ...state, phase: "execution" },
    { outcome: "spared", playerId: state.accusedId, judgments: state.judgments },
  );
}

export function submitJudgment(state: GameState, playerId: string, execute: boolean): GameState {
  requirePhase(state, "judgment");
  getPlayer(state, playerId);
  if (!requiredActors(state).includes(playerId)) {
    throw new GameError("찬반 투표에 참여할 수 없어요.");
  }
  if (playerId in state.judgments) throw new GameError("이미 투표했어요.");
  const next = { ...state, judgments: { ...state.judgments, [playerId]: execute } };
  return isEveryoneDone(requiredActors(next), submittedActors(next)) ? resolveJudgment(next) : next;
}

// 방장이 안 누른 사람을 기다리지 않고 넘긴다. 폰을 내려놓은 친구 때문에 게임이 멈추지 않게 한다.
// 직업 확인은 모두 확인한 것으로, 밤 선택은 안 누른 사람을 대신 정해, 투표는 안 낸 사람을 기권으로,
// 찬반 투표는 안 고른 사람을 빼고 센다.
export function hostSkip(state: GameState, hostId: string, now: number, rng: Rng): GameState {
  requireHost(state, hostId);
  switch (state.phase) {
    case "roleReveal":
      return beginFirstRound({ ...state, roleConfirmed: state.players.map((player) => player.id) }, now, rng);
    case "night":
      if (!state.night || !isPickStep(state.night.step)) throw new GameError("지금은 넘길 수 없어요.");
      return nextNightStep(state, now, rng);
    case "vote":
      return resolveVote(state, now);
    case "judgment":
      return resolveJudgment(state);
    default:
      throw new GameError("지금은 넘길 수 없어요.");
  }
}

// 같은 사람들과 한 판 더 하도록 대기실로 돌아간다
export function resetToLobby(state: GameState, hostId: string): GameState {
  requirePhase(state, "gameOver");
  requireHost(state, hostId);
  return {
    ...state,
    ...freshRound(),
    phase: "lobby",
    day: 0,
    players: state.players.map((player) => ({ ...player, alive: true, role: null })),
  };
}
