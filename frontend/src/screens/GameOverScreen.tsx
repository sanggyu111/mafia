import { useEffect, useState } from "react";
import type { PlayerView } from "@mafia/shared/view";
import ExecutionOutcome from "../components/ExecutionOutcome";
import GameRecordView from "../components/GameRecordView";
import NightOutcome from "../components/NightOutcome";
import PlayerList from "../components/PlayerList";
import RecordDialog from "../components/RecordDialog";
import Screen from "../components/Screen";
import VictoryOutcome from "../components/VictoryOutcome";
import VoteLog from "../components/VoteLog";
import { ROLE_LABEL, TEAM_LABEL, particle } from "../labels";
import { describeExecution, executionRevealMs, nightRevealMs, playerName } from "./helpers";
import type { GameScreenProps } from "./types";

// 게임이 끝나면 마지막 결과(밤에 죽은 사람이나 처형) → 암전 → 승리 알림 → 결과 화면 순서로 보여 준다
type Stage = "event" | "blackout" | "announce" | "result";

// 마지막 결과를 읽는 시간. 연출이 끝나 제목이 나타난 뒤부터 센다.
const READ_MS = 3000;
// 화면이 어두워진 뒤 승리 알림이 뜨기까지의 시간
const BLACKOUT_MS = 1500;

// 게임이 끝나면 모든 직업이 공개되지만, 마지막 결과는 게임 중과 같은 규칙으로 보여 준다.
// "죽은 사람 직업 공개"가 꺼져 있으면 그 화면에서는 직업을 가린다 (직업은 결과 화면에서 다 같이 공개된다).
function duringGameView(view: PlayerView): PlayerView {
  if (view.settings.revealRoleOnDeath) return view;
  return { ...view, players: view.players.map((player) => ({ ...player, role: null })) };
}

// 처형으로 끝났으면 처형 결과, 밤에 끝났으면 죽은 사람. 처형 결과는 밤이 시작될 때 지워지므로 남아 있으면 낮에 끝난 것이다.
function lastEvent(view: PlayerView) {
  const execution = describeExecution(view);
  if (execution) {
    return {
      kind: "execution" as const,
      eyebrow: `${view.day}번째 낮 · 결과`,
      revealMs: executionRevealMs(view),
      ...execution,
    };
  }
  const killed = view.players.find((player) => player.id === view.lastNight?.killedId);
  if (!killed) return null;
  return {
    kind: "night" as const,
    eyebrow: `${view.day}번째 아침`,
    revealMs: nightRevealMs(),
    title: `${particle(killed.name, "이", "가")} 죽었습니다`,
    subtitle: killed.role
      ? `직업은 ${particle(ROLE_LABEL[killed.role], "이었습니다", "였습니다")}.`
      : "지난밤 마피아에게 당했습니다.",
  };
}

function GameOverScreen({ view, api }: GameScreenProps) {
  const [recordOpen, setRecordOpen] = useState(false);
  const eventView = duringGameView(view);
  const event = lastEvent(eventView);
  const [stage, setStage] = useState<Stage>(event ? "event" : "blackout");
  const eventMs = (event?.revealMs ?? 0) + READ_MS;

  useEffect(() => {
    if (stage !== "event" && stage !== "blackout") return;
    const timer = setTimeout(
      () => setStage(stage === "event" ? "blackout" : "announce"),
      stage === "event" ? eventMs : BLACKOUT_MS,
    );
    return () => clearTimeout(timer);
  }, [stage, eventMs]);

  if (!view.winner) return null;

  if (stage !== "result") {
    return (
      <>
        {event && (
          <Screen revealAfterMs={event.revealMs} eyebrow={event.eyebrow} title={event.title} subtitle={event.subtitle}>
            {event.kind === "night" ? <NightOutcome view={eventView} /> : <ExecutionOutcome view={eventView} />}
          </Screen>
        )}
        {stage !== "event" && (
          <div className="ending" role="dialog" aria-modal="true" aria-label="게임 끝">
            {stage === "announce" && (
              <div className="ending-body">
                <p className="ending-title" data-winner={view.winner}>
                  {particle(TEAM_LABEL[view.winner], "이", "가")} 승리하였습니다
                </p>
                <button type="button" className="btn" autoFocus onClick={() => setStage("result")}>
                  확인
                </button>
              </div>
            )}
          </div>
        )}
      </>
    );
  }

  // 밤에 끝났으면 마지막 밤 결과를, 낮에 끝났으면 처형 결과를 알려 준다
  const lastEventText = view.lastExecution
    ? describeExecution(view)?.title
    : view.lastNight?.killedId
      ? `${particle(playerName(view, view.lastNight.killedId), "이", "가")} 죽었습니다`
      : undefined;

  return (
    <>
      <Screen
        eyebrow="게임 끝"
        title={`${TEAM_LABEL[view.winner]}의 승리`}
        subtitle={lastEventText}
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
