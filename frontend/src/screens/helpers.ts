import { ROLE_LABEL, particle } from "../labels";
import type { PlayerView } from "@mafia/shared/view";

export function playerName(view: PlayerView, playerId: string | null): string {
  return view.players.find((player) => player.id === playerId)?.name ?? "?";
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
