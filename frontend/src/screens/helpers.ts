import { ROLE_LABEL, particle } from "../labels";
import type { PlayerView } from "@mafia/shared/view";

export function playerName(view: PlayerView, playerId: string | null): string {
  return view.players.find((player) => player.id === playerId)?.name ?? "?";
}

// 결과 무대(.stage)에서 도장이 찍히는 시각(ms). effects.css의 --start + --stamp-at과 같아야 한다.
// 결과 화면의 제목·목록·버튼은 이때 나타나, 연출을 보기 전에 글자로 결과를 알 수 없게 한다.
export function nightRevealMs(): number {
  // 총(shot)과 방패(saved) 모두: 해가 날아오는 알림 뒤 2.6초에 시작, 1.5초 뒤 도장
  return 2600 + 1500;
}

export function executionRevealMs(view: PlayerView): number {
  switch (view.lastExecution?.outcome) {
    case "executed":
      return 1500 + 2600; // 불에 탐(burn)
    case "spared":
      return 1500 + 2400; // 불이 꺼짐(fizzle)
    default:
      return 1500 + 1700; // 동점(tie)
  }
}

// 처형·생존·동점 결과를 제목과 설명 문장으로 바꾼다. 게임 끝 화면에서도 쓴다.
export function describeExecution(view: PlayerView): { title: string; subtitle: string } | null {
  const execution = view.lastExecution;
  if (!execution) return null;
  const target = view.players.find((player) => player.id === execution.playerId);
  const name = target?.name ?? "?";

  switch (execution.outcome) {
    case "executed":
      return {
        title: `${particle(name, "이", "가")} 처형되었습니다`,
        subtitle: target?.role
          ? `직업은 ${particle(ROLE_LABEL[target.role], "이었습니다", "였습니다")}.`
          : "투표로 처형되었습니다.",
      };
    case "spared":
      return {
        title: `${particle(name, "이", "가")} 살아남았습니다`,
        subtitle: "처형에 찬성한 사람이 더 많지 않았습니다.",
      };
    case "tie":
      return {
        title: "아무도 죽지 않았습니다",
        subtitle:
          view.lastTally && Object.keys(view.lastTally.counts).length === 0
            ? "모두 기권해서 그냥 넘어갑니다."
            : "동점인 사람들에게만 표가 몰려 그냥 넘어갑니다.",
      };
  }
}
