import {
  GameError,
  mafiaLeaderId,
  nightTargets,
  requiredActors,
  submittedActors,
} from "./engine.ts";
import { toGameRecord } from "./record.ts";
import type { GameRecord } from "./record.ts";
import { ABSTAIN, buildRoleDeck, countVotes, effectiveMafiaCount } from "./rules.ts";
import type {
  GameState,
  NightStep,
  Phase,
  Player,
  Role,
  Settings,
  Team,
  VoteLogEntry,
} from "./types.ts";

export type PublicPlayer = {
  id: string;
  name: string;
  isHost: boolean;
  alive: boolean;
  isMe: boolean;
  // 대기실에서 준비완료를 눌렀는지. 방장은 항상 false다.
  ready: boolean;
  // 모두에게 공개된 직업만 담는다 (게임이 끝났거나, 죽은 사람 직업 공개 설정일 때)
  role: Role | null;
};

// 한 플레이어가 볼 수 있는 정보만 담은 화면용 데이터.
// 나중에 서버가 플레이어마다 이 모양으로 내려 준다.
export type PlayerView = {
  roomCode: string;
  phase: Phase;
  day: number;
  settings: Settings;
  winner: Team | null;
  phaseEndsAt: number | null;
  // me.role은 공개 여부와 상관없이 내 직업이다. 화면에는 가려서 보여 줘야 한다.
  me: PublicPlayer;
  players: PublicPlayer[];
  // 내가 마피아일 때만 채워지는 동료 마피아 id
  teammateIds: string[];
  // 내가 마피아일 때만 채워지는 대표 마피아 id. 밤의 목표는 대표의 선택으로 정해진다.
  leaderId: string | null;
  roleCounts: Record<Role, number>;
  requiredIds: string[];
  submittedIds: string[];
  night: {
    step: NightStep | null;
    // 내 화면에 보이는 버튼 순서
    layout: string[];
    // 그중 내가 고를 수 있는 사람
    targetIds: string[];
    myFirstPickId: string | null;
    mySecondPickId: string | null;
    myArmedId: string | null;
    // 2차에 켜지는 하얀불. 파란불은 내 1차 선택이다.
    whiteLightId: string | null;
  };
  // 경찰 본인에게만 채워진다
  investigations: { day: number; targetId: string; isMafia: boolean }[];
  // 밤마다 무슨 일이 있었는지 (누가 죽었는지, 의사가 막았는지). 아침에 모두에게 알려지는 것이라 누구에게나 같다.
  nightResults: { day: number; killedId: string | null; saved: boolean }[];
  // 내가 밤마다 누른 사람과 그 결과. 화면에서는 누르고 있을 때만 보여 옆에서 봐도 직업을 알 수 없다.
  // marked의 뜻은 직업마다 다르다: 마피아는 우리 목표가 죽음, 의사는 공격을 막아 냄, 경찰은 마피아 맞음, 시민은 누른 사람이 죽음.
  // targetId는 마피아에게만 채워진다: 대표가 정한 실제 목표 (내 선택과 다를 수 있다).
  nightLog: { day: number; pickId: string; marked: boolean; targetId: string | null }[];
  // 투표 내역 공개 설정일 때만 채워진다
  voteLog: VoteLogEntry[] | null;
  lastNight: {
    killedId: string | null;
    saved: boolean;
    myPickId: string | null;
    // 마피아에게만 채워진다
    mafiaTargetId: string | null;
  } | null;
  vote: {
    round: number;
    candidateIds: string[];
    myVote: string | null;
  };
  lastTally: {
    round: number;
    counts: Record<string, number>;
    // 기권한 사람 수
    abstained: number;
    // 투표 내역 공개 설정일 때만 채워진다 (기권은 대상 자리에 ABSTAIN)
    ballots: Record<string, string> | null;
  } | null;
  accusedId: string | null;
  myJudgment: boolean | null;
  lastExecution: {
    outcome: "executed" | "spared" | "tie";
    playerId: string | null;
    yes: number;
    no: number;
    judgments: Record<string, boolean> | null;
  } | null;
  record: GameRecord | null;
};

function isRolePublic(state: GameState, target: Player): boolean {
  if (state.phase === "gameOver") return true;
  return !target.alive && state.settings.revealRoleOnDeath;
}

function countRoles(roles: (Role | null)[]): Record<Role, number> {
  const counts: Record<Role, number> = { mafia: 0, doctor: 0, police: 0, citizen: 0 };
  for (const role of roles) {
    if (role) counts[role] += 1;
  }
  return counts;
}

function myNightLog(state: GameState, viewer: Player): PlayerView["nightLog"] {
  return state.nightHistory.flatMap((night) => {
    const pickId = night.picks[viewer.id];
    if (!pickId) return [];
    const isMafia = viewer.role === "mafia";
    // 마피아의 결과는 내 선택이 아니라 대표가 정한 실제 목표로 본다
    const marked =
      viewer.role === "police"
        ? state.players.some((player) => player.id === pickId && player.role === "mafia")
        : viewer.role === "doctor"
          ? night.saved && night.targetId === pickId
          : isMafia
            ? night.killedId !== null && night.killedId === night.targetId
            : night.killedId === pickId;
    return [{ day: night.day, pickId, marked, targetId: isMafia ? night.targetId : null }];
  });
}

export function toPlayerView(state: GameState, viewerId: string): PlayerView {
  const viewer = state.players.find((player) => player.id === viewerId);
  if (!viewer) throw new GameError("방에 없는 플레이어예요.");

  const players = state.players.map((player) => ({
    id: player.id,
    name: player.name,
    isHost: player.isHost,
    alive: player.alive,
    isMe: player.id === viewerId,
    ready: state.ready.includes(player.id),
    role: isRolePublic(state, player) ? player.role : null,
  }));

  const playerCount = state.players.length;
  const roleCounts =
    state.phase === "lobby"
      ? countRoles(buildRoleDeck(playerCount, effectiveMafiaCount(state.settings, playerCount)))
      : countRoles(state.players.map((player) => player.role));

  const isMafia = viewer.role === "mafia";
  const mafiaIds = state.players
    .filter((player) => player.role === "mafia")
    .map((player) => player.id);
  const { night, lastNight } = state;

  const { openVote } = state.settings;
  const execution = state.lastExecution;
  const answers = execution ? Object.values(execution.judgments) : [];

  return {
    roomCode: state.roomCode,
    phase: state.phase,
    day: state.day,
    settings: state.settings,
    winner: state.winner,
    phaseEndsAt: state.phaseEndsAt,
    me: { ...players.find((player) => player.isMe)!, role: viewer.role },
    players,
    teammateIds: isMafia ? mafiaIds.filter((id) => id !== viewerId) : [],
    leaderId: isMafia ? mafiaLeaderId(state) : null,
    roleCounts,
    requiredIds: requiredActors(state),
    submittedIds: submittedActors(state),
    night: {
      step: night?.step ?? null,
      layout: night?.layouts[viewerId] ?? [],
      targetIds: night ? nightTargets(state, viewerId) : [],
      myFirstPickId: night?.firstPicks[viewerId] ?? null,
      mySecondPickId: night?.secondPicks[viewerId] ?? null,
      myArmedId: night?.armed?.[viewerId] ?? null,
      whiteLightId: night?.whiteLights[viewerId] ?? null,
    },
    investigations: state.investigations
      .filter((record) => record.policeId === viewerId)
      .map((record) => ({ day: record.day, targetId: record.targetId, isMafia: record.isMafia })),
    nightResults: state.nightHistory.map((record) => ({
      day: record.day,
      killedId: record.killedId,
      saved: record.saved,
    })),
    nightLog: myNightLog(state, viewer),
    voteLog: openVote ? state.voteLog : null,
    lastNight: lastNight && {
      killedId: lastNight.killedId,
      saved: lastNight.saved,
      myPickId: lastNight.picks[viewerId] ?? null,
      mafiaTargetId: isMafia ? lastNight.targetId : null,
    },
    vote: {
      round: state.voteRound,
      candidateIds: state.voteCandidates,
      myVote: state.votes[viewerId] ?? null,
    },
    lastTally: state.lastTally && {
      round: state.lastTally.round,
      counts: countVotes(state.lastTally.ballots),
      abstained: Object.values(state.lastTally.ballots).filter((id) => id === ABSTAIN).length,
      ballots: openVote ? state.lastTally.ballots : null,
    },
    accusedId: state.accusedId,
    myJudgment: state.judgments[viewerId] ?? null,
    lastExecution: execution && {
      outcome: execution.outcome,
      playerId: execution.playerId,
      yes: answers.filter((execute) => execute).length,
      no: answers.filter((execute) => !execute).length,
      judgments: openVote ? execution.judgments : null,
    },
    record: toGameRecord(state),
  };
}
