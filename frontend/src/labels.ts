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

// 숫자를 읽었을 때 받침이 있는지 (영, 일, 삼, 육, 칠, 팔 / 이, 사, 오, 구)
const DIGIT_BATCHIM: Record<string, boolean> = {
  "0": true,
  "1": true,
  "2": false,
  "3": true,
  "4": false,
  "5": false,
  "6": true,
  "7": true,
  "8": true,
  "9": false,
};

// 영문 끝 글자를 읽었을 때 받침이 있는지 (Tom→톰, Bob→밥, Jun→준, Sam→샘). 모음·y·r 등은 받침 없음.
const LATIN_BATCHIM = new Set(["b", "c", "d", "g", "k", "l", "m", "n", "p", "t"]);

// 한 글자에 받침이 있는지. 한글·숫자·영문이 아니라 판단할 수 없으면 null.
function charBatchim(char: string): boolean | null {
  const code = char.charCodeAt(0) - 0xac00;
  if (code >= 0 && code <= 11171) return code % 28 !== 0;
  if (char in DIGIT_BATCHIM) return DIGIT_BATCHIM[char];
  if (/[a-z]/i.test(char)) return LATIN_BATCHIM.has(char.toLowerCase());
  return null;
}

// 받침이 있으면 withBatchim, 없으면 without을 붙인다. 예: particle("지훈", "이", "가") → "지훈이"
// 숫자·영문으로 끝나는 이름도 읽는 소리대로 붙인다 ("친구1" → "친구1이").
// 이모지·기호처럼 판단할 수 없는 글자는 건너뛰고 그 앞의 글자로 정한다 ("지훈😀" → "지훈😀이").
// 판단할 글자가 하나도 없으면 받침 없는 쪽을 쓴다 ("😀" → "😀가").
export function particle(word: string, withBatchim: string, without: string): string {
  // 이모지처럼 두 칸을 쓰는 글자도 한 글자로 보도록 글자 단위로 나눈다
  const chars = [...word];
  for (let index = chars.length - 1; index >= 0; index--) {
    const batchim = charBatchim(chars[index]);
    if (batchim !== null) return word + (batchim ? withBatchim : without);
  }
  return word + without;
}
