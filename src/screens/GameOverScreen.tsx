import PlayerList from "../components/PlayerList";
import Screen from "../components/Screen";
import { TEAM_LABEL, particle } from "../game/labels";
import { describeExecution, playerName } from "./helpers";
import type { GameScreenProps } from "./types";

function GameOverScreen({ view, api }: GameScreenProps) {
  if (!view.winner) return null;

  // 밤에 끝났으면 마지막 밤 결과를, 낮에 끝났으면 처형 결과를 알려 준다
  const lastEvent = view.lastExecution
    ? describeExecution(view)?.title
    : view.lastNight?.killedId
      ? `${particle(playerName(view, view.lastNight.killedId), "이", "가")} 죽었습니다`
      : undefined;

  return (
    <Screen
      eyebrow="게임 끝"
      title={`${TEAM_LABEL[view.winner]}의 승리`}
      subtitle={lastEvent}
      actions={
        view.me.isHost ? (
          <button type="button" className="btn" onClick={() => api.playAgain()}>
            다시 하기
          </button>
        ) : (
          <p className="hint">방장이 다시 시작하기를 기다리는 중…</p>
        )
      }
    >
      <PlayerList players={view.players} />
    </Screen>
  );
}

export default GameOverScreen;
