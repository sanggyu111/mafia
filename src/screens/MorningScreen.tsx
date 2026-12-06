import NightReport from "../components/NightReport";
import PlayerList from "../components/PlayerList";
import Screen from "../components/Screen";
import { ROLE_LABEL, particle } from "../game/labels";
import type { GameScreenProps } from "./types";

function MorningScreen({ view, api }: GameScreenProps) {
  const killed = view.players.find((player) => player.id === view.lastNight?.killedId);

  return (
    <Screen
      eyebrow={`${view.day}번째 아침`}
      title={killed ? `${particle(killed.name, "이", "가")} 죽었습니다` : "아무도 죽지 않았습니다"}
      subtitle={
        killed
          ? killed.role
            ? `직업은 ${particle(ROLE_LABEL[killed.role], "이었습니다", "였습니다")}.`
            : "지난밤 마피아에게 당했습니다."
          : view.lastNight?.saved
            ? "의사가 마피아의 공격을 막아 냈습니다."
            : "마피아가 아무도 노리지 않았습니다."
      }
      actions={
        view.me.isHost ? (
          <button type="button" className="btn" onClick={() => api.advancePhase()}>
            토론 시작
          </button>
        ) : (
          <p className="hint">방장이 토론을 시작하기를 기다리는 중…</p>
        )
      }
    >
      <NightReport view={view} />
      <PlayerList players={view.players} />
    </Screen>
  );
}

export default MorningScreen;
