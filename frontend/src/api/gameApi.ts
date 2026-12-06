import type { Settings } from "@mafia/shared/types";
import type { PlayerView } from "@mafia/shared/view";

// 화면이 쓰는 유일한 창구. 지금은 목업 구현을 쓰고, 나중에 Supabase 구현으로 바꿔 끼운다.
export type GameApi = {
  subscribe: (onChange: () => void) => () => void;
  getView: () => PlayerView;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
  kickPlayer: (playerId: string) => Promise<void>;
  startGame: () => Promise<void>;
  confirmRole: () => Promise<void>;
  submitNightAction: (targetId: string) => Promise<void>;
  advancePhase: () => Promise<void>;
  submitVote: (targetId: string) => Promise<void>;
  submitJudgment: (execute: boolean) => Promise<void>;
  playAgain: () => Promise<void>;
};
