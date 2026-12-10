import { useState } from "react";
import GameRecordView from "../components/GameRecordView";
import PlayerList from "../components/PlayerList";
import RecordDialog from "../components/RecordDialog";
import Screen from "../components/Screen";
import VictoryOutcome from "../components/VictoryOutcome";
import VoteLog from "../components/VoteLog";
import { TEAM_LABEL, particle } from "../labels";
import { describeExecution, playerName } from "./helpers";
import type { GameScreenProps } from "./types";

function GameOverScreen({ view, api }: GameScreenProps) {
  const [recordOpen, setRecordOpen] = useState(false);
  if (!view.winner) return null;

  // 밤에 끝났으면 마지막 밤 결과를, 낮에 끝났으면 처형 결과를 알려 준다
  const lastEvent = view.lastExecution
    ? describeExecution(view)?.title
    : view.lastNight?.killedId
      ? `${particle(playerName(view, view.lastNight.killedId), "이", "가")} 죽었습니다`
      : undefined;

  return (
    <>
      <Screen
        eyebrow="게임 끝"
        title={`${TEAM_LABEL[view.winner]}의 승리`}
        subtitle={lastEvent}
        actions={
          <>
            {view.record && (
              <button type="button" className="btn ghost" onClick={() => setRecordOpen(true)}>
                기록 보기
              </button>
            )}
            {view.me.isHost ? (
              <button type="button" className="btn" onClick={() => api.playAgain()}>
                다시 하기
              </button>
            ) : (
              <p className="hint">방장이 다시 시작하기를 기다리는 중…</p>
            )}
          </>
        }
      >
        <VictoryOutcome winner={view.winner} />
        <PlayerList players={view.players} />
        <VoteLog view={view} />
      </Screen>
      {recordOpen && view.record && (
        <RecordDialog title="이번 게임 기록" onClose={() => setRecordOpen(false)}>
          <GameRecordView record={view.record} />
        </RecordDialog>
      )}
    </>
  );
}

export default GameOverScreen;
