import type { NightStep, Player, Role, Rng, Settings, Team } from "./types.ts";

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 10;

export function recommendedMafiaCount(playerCount: number): number {
  if (playerCount <= 5) return 1;
  if (playerCount <= 8) return 2;
  return 3;
}

// 첫날 밤에 한 명이 죽어도 마피아와 나머지의 수가 같아지지 않는 최대치
export function maxMafiaCount(playerCount: number): number {
  return Math.max(1, Math.floor((playerCount - 2) / 2));
}

export function effectiveMafiaCount(settings: Settings, playerCount: number): number {
  const wanted = settings.mafiaCount ?? recommendedMafiaCount(playerCount);
  return Math.min(Math.max(1, wanted), maxMafiaCount(playerCount));
}

export function buildRoleDeck(playerCount: number, mafiaCount: number): Role[] {
  const citizenCount = Math.max(0, playerCount - mafiaCount - 2);
  return [
    ...Array<Role>(mafiaCount).fill("mafia"),
    "doctor",
    "police",
    ...Array<Role>(citizenCount).fill("citizen"),
  ];
}

export function shuffle<T>(items: T[], rng: Rng): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// 밤의 네 단계 중 버튼을 누를 수 있는 단계인지
export function isPickStep(step: NightStep): boolean {
  return step === "pick1" || step === "pick2";
}

export function teamOf(role: Role): Team {
  return role === "mafia" ? "mafia" : "citizen";
}

// 마피아가 모두 죽으면 시민 승리, 마피아 수가 나머지 수 이상이면 마피아 승리
export function checkWinner(players: Player[]): Team | null {
  const alive = players.filter((player) => player.alive);
  const mafiaCount = alive.filter((player) => player.role === "mafia").length;
  const otherCount = alive.length - mafiaCount;
  if (mafiaCount === 0) return "citizen";
  if (mafiaCount >= otherCount) return "mafia";
  return null;
}

// 기권표. 투표 대상 자리에 이 값을 넣고, 누구의 득표에도 세지 않는다.
export const ABSTAIN = "abstain";

// 사람마다 받은 표 수. 기권표는 세지 않는다.
export function countVotes(ballots: Record<string, string>): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const targetId of Object.values(ballots)) {
    if (targetId === ABSTAIN) continue;
    counts[targetId] = (counts[targetId] ?? 0) + 1;
  }
  return counts;
}

function topVoted(counts: Record<string, number>): string[] {
  const top = Math.max(0, ...Object.values(counts));
  return Object.keys(counts).filter((id) => counts[id] === top);
}

export type VoteDecision =
  | { type: "accused"; playerId: string }
  | { type: "revote"; candidates: string[] }
  | { type: "noDeath" };

// 동점일 때: 동점자 말고 다른 사람도 표를 받았으면 동점자끼리 재투표,
// 동점자들만 표를 나눠 가졌으면 아무도 죽지 않는다. 모두 기권했어도 아무도 죽지 않는다.
export function decideVote(ballots: Record<string, string>): VoteDecision {
  const counts = countVotes(ballots);
  const tied = topVoted(counts);
  if (tied.length === 0) return { type: "noDeath" };
  if (tied.length === 1) return { type: "accused", playerId: tied[0] };
  const othersGotVotes = Object.keys(counts).length > tied.length;
  return othersGotVotes ? { type: "revote", candidates: tied } : { type: "noDeath" };
}

// 마피아가 여러 명이면 가장 많이 고른 사람, 갈리면 그중에서 무작위
export function pickMafiaTarget(picks: string[], rng: Rng): string | null {
  if (picks.length === 0) return null;
  const counts: Record<string, number> = {};
  for (const targetId of picks) {
    counts[targetId] = (counts[targetId] ?? 0) + 1;
  }
  const tied = topVoted(counts);
  return tied[Math.floor(rng() * tied.length)];
}
