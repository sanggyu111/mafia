import { RECORDS_PER_NICKNAME } from "@mafia/shared/record";
import type { GameRecord, SavedGame } from "@mafia/shared/record";

const RECORDS_KEY = "mafia-mock-records-v1";

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function load(): SavedGame[] {
  try {
    return JSON.parse(storage()?.getItem(RECORDS_KEY) ?? "[]") as SavedGame[];
  } catch {
    return [];
  }
}

function hasPlayer(game: SavedGame, nickname: string): boolean {
  return game.record.players.some((player) => player.name === nickname);
}

export function saveMockRecord(record: GameRecord, finishedAt = new Date()) {
  const games = [{ finishedAt: finishedAt.toISOString(), record }, ...load()];
  const kept = games.filter((game, index) =>
    game.record.players.some(
      (player) => games.slice(0, index).filter((newer) => hasPlayer(newer, player.name)).length < RECORDS_PER_NICKNAME,
    ),
  );
  try {
    storage()?.setItem(RECORDS_KEY, JSON.stringify(kept));
  } catch {
    return;
  }
}

export function recentMockRecords(nickname: string): SavedGame[] {
  const name = nickname.trim();
  return load()
    .filter((game) => hasPlayer(game, name))
    .slice(0, RECORDS_PER_NICKNAME);
}
