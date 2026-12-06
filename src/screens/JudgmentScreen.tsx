import Progress from "../components/Progress";
import Screen from "../components/Screen";
import { particle } from "../game/labels";
import { playerName } from "./helpers";
import type { GameScreenProps } from "./types";

function JudgmentScreen({ view, api }: GameScreenProps) {
  const accused = playerName(view, view.accusedId);
  const eyebrow = `${view.day}번째 낮 · 찬반 투표`;
  const canJudge = view.requiredIds.includes(view.me.id) && view.myJudgment === null;

  if (!canJudge) {
    const subtitle =
      view.me.id === view.accusedId
        ? "다른 사람들이 당신의 운명을 정하고 있습니다."
        : view.me.alive
          ? `${view.myJudgment ? "처형" : "살려 주기"}에 투표했습니다.`
          : "당신은 죽었습니다. 조용히 지켜봐 주세요.";
    return (
      <Screen eyebrow={eyebrow} title="찬반 투표가 진행 중입니다" subtitle={subtitle}>
        <Progress view={view} />
      </Screen>
    );
  }

  return (
    <Screen
      eyebrow={eyebrow}
      title={`${particle(accused, "을", "를")} 처형할까요?`}
      subtitle="처형이 더 많아야 처형됩니다. 같으면 살아남습니다."
      actions={
        <>
          <button type="button" className="btn danger" onClick={() => api.submitJudgment(true)}>
            처형
          </button>
          <button type="button" className="btn ghost" onClick={() => api.submitJudgment(false)}>
            살려 주기
          </button>
        </>
      }
    >
      <Progress view={view} />
    </Screen>
  );
}

export default JudgmentScreen;
