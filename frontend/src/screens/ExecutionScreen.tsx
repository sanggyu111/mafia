import AdvanceButton from "../components/AdvanceButton";
import ExecutionOutcome from "../components/ExecutionOutcome";
import Screen from "../components/Screen";
import Tally from "../components/Tally";
import { describeExecution, executionRevealMs, playerName } from "./helpers";
import type { GameScreenProps } from "./types";

function ExecutionScreen({ view, api }: GameScreenProps) {
  const execution = view.lastExecution;
  const text = describeExecution(view);
  if (!execution || !text) return null;

  const judged = execution.yes + execution.no > 0;
  const namesWho = (execute: boolean) =>
    Object.entries(execution.judgments ?? {})
      .filter(([, answer]) => answer === execute)
      .map(([voterId]) => playerName(view, voterId))
      .join(", ");

  return (
    <Screen
      revealAfterMs={executionRevealMs(view)}
      eyebrow={`${view.day}번째 낮 · 결과`}
      title={text.title}
      subtitle={text.subtitle}
      actions={
        view.me.isHost ? (
          <AdvanceButton api={api}>
            밤으로 넘어가기
          </AdvanceButton>
        ) : (
          <p className="hint">방장이 밤으로 넘기기를 기다리는 중…</p>
        )
      }
    >
      <ExecutionOutcome view={view} />
      {judged && (
        <section className="card">
          <h2>찬반 투표 결과</h2>
          <ul className="tally">
            <li>
              <span className="player-name">처형</span>
              {execution.judgments && <span className="tag">{namesWho(true)}</span>}
              <strong>{execution.yes}표</strong>
            </li>
            <li>
              <span className="player-name">살려 주기</span>
              {execution.judgments && <span className="tag">{namesWho(false)}</span>}
              <strong>{execution.no}표</strong>
            </li>
          </ul>
        </section>
      )}
      <Tally view={view} />
    </Screen>
  );
}

export default ExecutionScreen;
