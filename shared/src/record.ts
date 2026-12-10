import type { ExecutionResult, GameState, Role, Team } from "./types.ts";

export const RECORDS_PER_NICKNAME = 5;

export type RecordPlayer = { id: string; name: string; role: Role };

export type NightRecord = {
  day: number;
  actions: { actorId: string; targetId: string }[];
  targetId: string | null;
  killedId: string | null;
  saved: boolean;
};

export type DayRecord = {
  day: number;
  votes: { round: number; ballots: Record<string, string> }[];
  judgment: { accusedId: string; judgments: Record<string, boolean> } | null;
  outcome: ExecutionResult["outcome"];
  playerId: string | null;
};

export type GameRecord = {
  roomCode: string;
  winner: Team;
  players: RecordPlayer[];
  nights: NightRecord[];
  days: DayRecord[];
};

export type SavedGame = {
  finishedAt: string;
  record: GameRecord;
};

const ACTING_ROLES: Role[] = ["mafia", "doctor", "police"];

export function teamOf(role: Role): Team {
  return role === "mafia" ? "mafia" : "citizen";
}

export function toGameRecord(state: GameState): GameRecord | null {
  if (state.phase !== "gameOver" || !state.winner) return null;
  const order = new Map(state.players.map((player, index) => [player.id, String(index)]));
  const short = (id: string) => order.get(id) ?? id;
  const shortOrNull = (id: string | null) => (id === null ? null : short(id));
  const remap = <T>(entries: Record<string, T>, value: (item: T) => T = (item) => item) =>
    Object.fromEntries(Object.entries(entries).map(([key, item]) => [short(key), value(item)]));
  const roleOf = (id: string) => state.players.find((player) => player.id === id)?.role ?? null;

  const nights = state.nightHistory.map((night) => ({
    day: night.day,
    actions: Object.entries(night.picks)
      .filter(([actorId]) => ACTING_ROLES.includes(roleOf(actorId) ?? "citizen"))
      .sort(([a], [b]) => ACTING_ROLES.indexOf(roleOf(a)!) - ACTING_ROLES.indexOf(roleOf(b)!))
      .map(([actorId, targetId]) => ({ actorId: short(actorId), targetId: short(targetId) })),
    targetId: shortOrNull(night.targetId),
    killedId: shortOrNull(night.killedId),
    saved: night.saved,
  }));

  const days = state.dayHistory.map((result) => {
    const entries = state.voteLog.filter((entry) => entry.day === result.day);
    const judgment = entries.find((entry) => entry.kind === "judgment");
    return {
      day: result.day,
      votes: entries.flatMap((entry) =>
        entry.kind === "vote"
          ? [{ round: entry.round, ballots: remap(entry.ballots, (targetId) => short(targetId)) }]
          : [],
      ),
      judgment:
        judgment?.kind === "judgment"
          ? { accusedId: short(judgment.accusedId), judgments: remap(judgment.judgments) }
          : null,
      outcome: result.outcome,
      playerId: shortOrNull(result.playerId),
    };
  });

  return {
    roomCode: state.roomCode,
    winner: state.winner,
    players: state.players.map((player) => ({
      id: short(player.id),
      name: player.name,
      role: player.role ?? "citizen",
    })),
    nights,
    days,
  };
}
