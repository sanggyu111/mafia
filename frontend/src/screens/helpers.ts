import { ROLE_LABEL, particle } from "../labels";
import type { PlayerView } from "@mafia/shared/view";

export function playerName(view: PlayerView, playerId: string | null): string {
  return view.players.find((player) => player.id === playerId)?.name ?? "?";
}

// 지난밤 내가 한 일과 그 결과. 본인만 보는 내용이라 가려서 보여 줘야 한다.
export function describeMyNight(view: PlayerView): string[] {
  const night = view.lastNight;
  if (!night) return [];
  const picked = night.myPickId ? playerName(view, night.myPickId) : null;

  switch (view.me.role) {
    case "mafia":
      return [
        night.mafiaTargetId
          ? `지난밤 목표: ${playerName(view, night.mafiaTargetId)}`
          : "지난밤 아무도 노리지 않았습니다",
      ];
    case "doctor":
      return [
        picked
          ? `지난밤 ${particle(picked, "을", "를")} 지켰습니다`
          : "지난밤 아무도 지키지 않았습니다",
      ];
    case "police": {
      // 최근 조사가 맨 위에 오게 한다
      const records = [...view.investigations]
        .reverse()
        .map(
          (record) =>
            `${record.day}번째 밤 · ${playerName(view, record.targetId)}: 마피아 ${record.isMafia ? "맞음" : "아님"}`,
        );
      return picked ? records : ["지난밤 아무도 조사하지 않았습니다", ...records];
    }
    default:
      return ["시민은 밤사이 한 일이 없습니다"];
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
        subtitle: "동점인 사람들에게만 표가 몰려 그냥 넘어갑니다.",
      };
  }
}
