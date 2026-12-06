import type { Role, Team } from "@mafia/shared/types";

export const ROLE_LABEL: Record<Role, string> = {
  mafia: "마피아",
  doctor: "의사",
  police: "경찰",
  citizen: "시민",
};

export const ROLE_GUIDE: Record<Role, string> = {
  mafia: "밤마다 한 명을 골라 죽입니다. 목표는 대표 마피아가 정합니다.",
  doctor: "밤마다 한 명을 골라 마피아의 공격에서 지킵니다.",
  police: "밤마다 한 명을 조사해 마피아인지 알아냅니다.",
  citizen: "낮 토론과 투표로 마피아를 찾아내세요. 밤에는 들키지 않게 아무나 누릅니다.",
};

export const NIGHT_PROMPT: Record<Role, string> = {
  mafia: "죽일 사람",
  doctor: "지킬 사람",
  police: "조사할 사람",
  citizen: "아무나 한 명",
};

export const TEAM_LABEL: Record<Team, string> = {
  mafia: "마피아",
  citizen: "시민",
};

// 받침이 있으면 withBatchim, 없으면 without을 붙인다. 예: particle("지훈", "이", "가") → "지훈이"
export function particle(word: string, withBatchim: string, without: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  const hasBatchim = code >= 0 && code <= 11171 && code % 28 !== 0;
  return word + (hasBatchim ? withBatchim : without);
}
