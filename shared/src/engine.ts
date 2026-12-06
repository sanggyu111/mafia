import {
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
} from "./rules";
import type { GameState, NightState, Player, Rng, Settings } from "./types";

// 규칙에 어긋난 요청일 때 던진다. message는 화면에 그대로 보여 준다.
export class GameError extends Error {}

export const DEFAULT_SETTINGS: Settings = {
  mafiaCount: null,
  discussionSeconds: 180,
  defenseSeconds: 30,
  nightThinkSeconds: 5,
  nightPickSeconds: 5,
  revealRoleOnDeath: false,
  judgmentVote: true,
  doctorSelfHeal: true,
  openVote: false,
};

type NewPlayer = { id: string; name: string };

function freshRound() {
  return {
    roleConfirmed: [],
    mafiaOrder: [],
    night: null,
    investigations: [],
    lastNight: null,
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

export function createGame(roomCode: string, host: NewPlayer): GameState {
  return {
    roomCode,
    phase: "lobby",
    day: 0,
    settings: DEFAULT_SETTINGS,
    players: [{ ...host, isHost: true, alive: true, role: null }],
    ...freshRound(),
  };
}

export function addPlayer(state: GameState, player: NewPlayer): GameState {
  requirePhase(state, "lobby");
  const name = player.name.trim();
  if (!name) throw new GameError("닉네임을 입력해 주세요.");
  if (state.players.length >= MAX_PLAYERS) {
    throw new GameError(`최대 ${MAX_PLAYERS}명까지 들어올 수 있어요.`);
  }
  if (state.players.some((existing) => existing.id === player.id)) {
    throw new GameError("이미 방에 들어와 있어요.");
  }
  return {
    ...state,
    players: [...state.players, { id: player.id, name, isHost: false, alive: true, role: null }],
  };
}

export function removePlayer(state: GameState, hostId: string, targetId: string): GameState {
  requirePhase(state, "lobby");
  requireHost(state, hostId);
  if (getPlayer(state, targetId).isHost) throw new GameError("방장은 내보낼 수 없어요.");
  return { ...state, players: state.players.filter((player) => player.id !== targetId) };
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
      nightPickSeconds: clamp(merged.nightPickSeconds, 3, 10),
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

// 밤은 생각 시간부터 시작한다. 전날 낮의 투표·처형 기록은 이때 지운다.
function beginNight(state: GameState, now: number, rng: Rng): GameState {
  const alive = aliveIds(state);
  const layouts: Record<string, string[]> = {};
  for (const id of alive) layouts[id] = shuffle(alive, rng);
  return {
    ...state,
    phase: "night",
    night: { step: "think1", layouts, firstPicks: {}, secondPicks: {}, whiteLights: {} },
    lastTally: null,
    accusedId: null,
    lastExecution: null,
    phaseEndsAt: now + state.settings.nightThinkSeconds * 1000,
  };
}

export function confirmRole(state: GameState, playerId: string, now: number, rng: Rng): GameState {
  requirePhase(state, "roleReveal");
  getPlayer(state, playerId);
  if (state.roleConfirmed.includes(playerId)) return state;
  const next = { ...state, roleConfirmed: [...state.roleConfirmed, playerId] };
  return isEveryoneDone(requiredActors(next), next.roleConfirmed)
    ? beginNight(next, now, rng)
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
      return (state.settings.doctorSelfHeal ? alive : others).map((player) => player.id);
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
  // 2차를 누르지 않았으면 1차 선택을 그대로 쓴다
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
  return {
    ...after,
    phase: after.winner ? "gameOver" : "morning",
    night: null,
    investigations,
    lastNight: { killedId, saved, targetId, picks },
    phaseEndsAt: null,
  };
}

function nextNightStep(state: GameState, rng: Rng): GameState {
  const night = getNight(state);
  // 늦게 넘겨도 시간이 밀리지 않도록 앞 단계가 끝난 시각부터 잰다
  const startedAt = state.phaseEndsAt ?? 0;
  const thinkEndsAt = startedAt + state.settings.nightThinkSeconds * 1000;
  const pickEndsAt = startedAt + state.settings.nightPickSeconds * 1000;
  switch (night.step) {
    case "think1":
      return { ...state, night: { ...night, step: "pick1" }, phaseEndsAt: pickEndsAt };
    case "pick1":
      return {
        ...state,
        night: { ...night, step: "think2", whiteLights: pickWhiteLights(state, night, rng) },
        phaseEndsAt: thinkEndsAt,
      };
    case "think2":
      return { ...state, night: { ...night, step: "pick2" }, phaseEndsAt: pickEndsAt };
    case "pick2":
      return resolveNight(state, night, rng);
  }
}

// 정해진 시간이 지났으면 밤의 다음 단계로 넘긴다. 아직이면 그대로 돌려준다.
export function tickNight(state: GameState, now: number, rng: Rng): GameState {
  let next = state;
  while (next.phase === "night" && next.phaseEndsAt !== null && now >= next.phaseEndsAt) {
    next = nextNightStep(next, rng);
  }
  return next;
}

// 선택 시간 안에는 몇 번이든 다시 누를 수 있고 마지막에 누른 사람으로 정해진다
export function submitNightAction(
  state: GameState,
  playerId: string,
  targetId: string,
  now: number,
): GameState {
  const night = getNight(state);
  if (!getPlayer(state, playerId).alive) throw new GameError("죽은 사람은 행동할 수 없어요.");
  if (!isPickStep(night.step)) throw new GameError("아직 누를 수 없어요.");
  if (state.phaseEndsAt !== null && now >= state.phaseEndsAt) {
    throw new GameError("선택 시간이 끝났어요.");
  }
  if (!nightTargets(state, playerId).includes(targetId)) {
    throw new GameError("고를 수 없는 대상이에요.");
  }
  const picks = night.step === "pick1" ? "firstPicks" : "secondPicks";
  return {
    ...state,
    night: { ...night, [picks]: { ...night[picks], [playerId]: targetId } },
  };
}

function executeAccused(state: GameState, judgments: Record<string, boolean>): GameState {
  if (!state.accusedId) throw new GameError("지목된 사람이 없어요.");
  const after = withDeath(state, state.accusedId);
  return {
    ...after,
    phase: after.winner ? "gameOver" : "execution",
    lastExecution: { outcome: "executed", playerId: state.accusedId, judgments },
    phaseEndsAt: null,
  };
}

// 방장이 다음 단계로 넘긴다
export function advance(state: GameState, hostId: string, now: number, rng: Rng): GameState {
  requireHost(state, hostId);
  switch (state.phase) {
    case "morning":
      return {
        ...state,
        phase: "discussion",
        phaseEndsAt: now + state.settings.discussionSeconds * 1000,
      };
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
      return { ...beginNight(state, now, rng), day: state.day + 1 };
    default:
      throw new GameError("지금은 넘길 수 없어요.");
  }
}

function resolveVote(state: GameState, now: number): GameState {
  const lastTally = { round: state.voteRound, ballots: state.votes };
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
      return {
        ...state,
        phase: "execution",
        accusedId: null,
        lastTally,
        lastExecution: { outcome: "tie", playerId: null, judgments: {} },
        phaseEndsAt: null,
      };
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
  if (targetId === playerId) throw new GameError("자기 자신에게는 투표할 수 없어요.");
  if (!state.voteCandidates.includes(targetId)) throw new GameError("고를 수 없는 대상이에요.");
  const next = { ...state, votes: { ...state.votes, [playerId]: targetId } };
  return isEveryoneDone(requiredActors(next), submittedActors(next)) ? resolveVote(next, now) : next;
}

// 찬성(처형)이 반대보다 많아야 처형한다. 같으면 살려 준다.
function resolveJudgment(state: GameState): GameState {
  const answers = Object.values(state.judgments);
  const yes = answers.filter((execute) => execute).length;
  if (yes > answers.length - yes) return executeAccused(state, state.judgments);
  return {
    ...state,
    phase: "execution",
    lastExecution: { outcome: "spared", playerId: state.accusedId, judgments: state.judgments },
    phaseEndsAt: null,
  };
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
