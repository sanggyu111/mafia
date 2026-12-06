import { useState } from "react";
import PlayerPicker from "../components/PlayerPicker";
import Progress from "../components/Progress";
import Screen from "../components/Screen";
import Tally from "../components/Tally";
import { playerName } from "./helpers";
import type { GameScreenProps } from "./types";

function VoteScreen({ view, api }: GameScreenProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { me, vote } = view;
  const isRevote = vote.round > 1;
  const eyebrow = `${view.day}번째 낮 · ${isRevote ? "재투표" : "투표"}`;
  const title = isRevote ? "동점이라 다시 투표합니다" : "처형할 사람에게 투표하세요";
  const subtitle = isRevote
    ? `${vote.candidateIds.map((id) => playerName(view, id)).join(", ")} 중에서 고르세요.`
    : undefined;

  if (!me.alive) {
    return (
      <Screen eyebrow={eyebrow} title="투표가 진행 중입니다" subtitle="당신은 죽었습니다. 조용히 지켜봐 주세요.">
        <Progress view={view} />
      </Screen>
    );
  }

  if (vote.myVote) {
    return (
      <Screen
        eyebrow={eyebrow}
        title="투표를 마쳤어요"
        subtitle={`${playerName(view, vote.myVote)}에게 투표했습니다.`}
      >
        <Progress view={view} />
      </Screen>
    );
  }

  return (
    <Screen
      eyebrow={eyebrow}
      title={title}
      subtitle={subtitle}
      actions={
        <button
          type="button"
          className="btn"
          disabled={!selectedId}
          onClick={() => selectedId && api.submitVote(selectedId)}
        >
          이 사람에게 투표
        </button>
      }
    >
      <PlayerPicker
        players={view.players.filter(
          (player) => vote.candidateIds.includes(player.id) && !player.isMe,
        )}
        selectedId={selectedId}
        onSelect={setSelectedId}
      />
      {isRevote && <Tally view={view} />}
    </Screen>
  );
}

export default VoteScreen;
