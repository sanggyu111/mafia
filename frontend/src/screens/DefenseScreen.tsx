import AdvanceButton from "../components/AdvanceButton";
import Countdown from "../components/Countdown";
import Screen from "../components/Screen";
import Tally from "../components/Tally";
import { playerName } from "./helpers";
import type { GameScreenProps } from "./types";

function DefenseScreen({ view, api }: GameScreenProps) {
  const accused = playerName(view, view.accusedId);
  const isAccused = view.me.id === view.accusedId;

  return (
    <Screen
      eyebrow={`${view.day}번째 낮 · 최후 변론`}
      title={isAccused ? "당신이 지목되었습니다" : `${accused}의 최후 변론`}
      subtitle={
        isAccused ? "마지막으로 하고 싶은 말을 하세요." : `${accused}의 이야기를 들어 보세요.`
      }
      pinned={<Countdown endsAt={view.phaseEndsAt} />}
      actions={
        view.me.isHost ? (
          <AdvanceButton api={api}>
            {view.settings.judgmentVote ? "찬반 투표 시작" : "변론 끝 · 처형하기"}
          </AdvanceButton>
        ) : (
          <p className="hint">방장이 변론을 끝내기를 기다리는 중…</p>
        )
      }
    >
      <Tally view={view} />
    </Screen>
  );
}

export default DefenseScreen;
