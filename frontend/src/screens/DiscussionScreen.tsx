import AdvanceButton from "../components/AdvanceButton";
import Countdown from "../components/Countdown";
import NightLog from "../components/NightLog";
import PlayerList from "../components/PlayerList";
import Screen from "../components/Screen";
import VoteLog from "../components/VoteLog";
import type { GameScreenProps } from "./types";

function DiscussionScreen({ view, api }: GameScreenProps) {
  return (
    <Screen
      eyebrow={`${view.day}번째 낮`}
      title="토론 시간"
      subtitle="누가 마피아인지 이야기해 보세요."
      pinned={<Countdown endsAt={view.phaseEndsAt} />}
      actions={
        view.me.isHost ? (
          <AdvanceButton api={api}>
            투표 시작
          </AdvanceButton>
        ) : (
          <p className="hint">방장이 투표를 시작하기를 기다리는 중…</p>
        )
      }
    >
      {/* 방장이 아침 화면을 빨리 넘겨도 밤 기록을 볼 수 있게 여기에도 둔다 */}
      <NightLog view={view} />
      <PlayerList players={view.players} />
      <VoteLog view={view} />
    </Screen>
  );
}

export default DiscussionScreen;
