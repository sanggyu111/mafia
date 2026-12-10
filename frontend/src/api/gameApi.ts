import type { SavedGame } from "@mafia/shared/record";
import type { EntryInput } from "@mafia/shared/room";
import type { Settings } from "@mafia/shared/types";
import type { PlayerView } from "@mafia/shared/view";

// 첫 화면이 쓰는 창구. 방을 만들거나 들어가는 데 성공하면 게임 화면으로 넘어간다.
// 입장 정보가 잘못되면 EntryError를 던진다.
export type RoomApi = {
  createRoom: (input: EntryInput) => Promise<void>;
  joinRoom: (input: EntryInput) => Promise<void>;
  recentGames: (nickname: string) => Promise<SavedGame[]>;
};

// 방에 들어온 뒤 화면이 쓰는 유일한 창구. 지금은 목업 구현을 쓰고, 나중에 Supabase 구현으로 바꿔 끼운다.
export type GameApi = {
  subscribe: (onChange: () => void) => () => void;
  getView: () => PlayerView;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
  kickPlayer: (playerId: string) => Promise<void>;
  setReady: (ready: boolean) => Promise<void>;
  leaveRoom: () => Promise<void>;
  startGame: () => Promise<void>;
  confirmRole: () => Promise<void>;
  submitNightAction: (targetId: string) => Promise<void>;
  armNightAction: (targetId: string) => Promise<void>;
  advancePhase: () => Promise<void>;
  submitVote: (targetId: string) => Promise<void>;
  submitJudgment: (execute: boolean) => Promise<void>;
  playAgain: () => Promise<void>;
  // 방장이 안 누른 사람을 기다리지 않고 넘긴다
  hostSkip: () => Promise<void>;
};
