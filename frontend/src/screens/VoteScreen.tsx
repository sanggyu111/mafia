import HostSkip from "../components/HostSkip";
import PlayerPicker from "../components/PlayerPicker";
import Progress from "../components/Progress";
import Screen from "../components/Screen";
import Tally from "../components/Tally";
import VoteLog from "../components/VoteLog";
import { ABSTAIN } from "@mafia/shared/rules";
import { usePending } from "../hooks/usePending";
import { useTwoTap } from "../hooks/useTwoTap";
import { playerName } from "./helpers";
import type { GameScreenProps } from "./types";

function VoteScreen({ view, api }: GameScreenProps) {
  const { me, vote } = view;
  // 같은 사람을 두 번 눌러야 투표된다
  const { armedId, tap } = useTwoTap(String(vote.round));
  // 투표를 보낸 직후 서버 응답 전에도 바로 "투표를 마쳤어요"를 보여 준다. 거절되면 되돌린다.
  const [sending, run] = usePending<string>();
  const myVote = vote.myVote ?? sending?.value ?? null;
  const send = (targetId: string) => run(targetId, () => api.submitVote(targetId));
  const isRevote = vote.round > 1;
  const eyebrow = `${view.day}번째 낮 · ${isRevote ? "재투표" : "투표"}`;
  const title = isRevote ? "동점이라 다시 투표합니다" : "처형할 사람에게 투표하세요";
  const subtitle = isRevote
    ? `${vote.candidateIds.map((id) => playerName(view, id)).join(", ")} 중에서 두 번 눌러 고르세요.`
    : "같은 사람을 두 번 누르면 투표돼요.";

  const skip = <HostSkip view={view} api={api} />;

  if (!me.alive) {
    return (
      <Screen
        eyebrow={eyebrow}
        title="투표가 진행 중입니다"
        subtitle="당신은 죽었습니다. 조용히 지켜봐 주세요."
        headAction={skip}
      >
        <Progress view={view} />
        <VoteLog view={view} />
      </Screen>
    );
  }

  if (myVote) {
    return (
      <Screen
        eyebrow={eyebrow}
        title="투표를 마쳤어요"
        headAction={skip}
        subtitle={myVote === ABSTAIN ? "기권했습니다." : `${playerName(view, myVote)}에게 투표했습니다.`}
      >
        <Progress view={view} />
        <VoteLog view={view} />
      </Screen>
    );
  }

  return (
    <Screen
      eyebrow={eyebrow}
      title={title}
      headAction={skip}
      subtitle={subtitle}
      actions={
        // 기권도 사람 칸과 같이 골라 두기를 한 곳에서만 해서, 둘이 동시에 "한 번 더" 상태가 되지 않게 한다
        view.settings.allowAbstain && (
          <button
            type="button"
            className="btn ghost"
            data-armed={armedId === ABSTAIN}
            onClick={() => tap(ABSTAIN, send)}
          >
            {armedId === ABSTAIN ? "한 번 더 누르면 기권" : "기권"}
          </button>
        )
      }
    >
      <PlayerPicker
        players={view.players.filter(
          (player) => vote.candidateIds.includes(player.id) && !player.isMe,
        )}
        armedId={armedId}
        onTap={(playerId) => tap(playerId, send)}
      />
      {isRevote && <Tally view={view} />}
      <VoteLog view={view} />
    </Screen>
  );
}

export default VoteScreen;
