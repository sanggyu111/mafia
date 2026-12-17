import Progress from "../components/Progress";
import HostSkip from "../components/HostSkip";
import Screen from "../components/Screen";
import { usePending } from "../hooks/usePending";
import { useTwoTap } from "../hooks/useTwoTap";
import { particle } from "../labels";
import { playerName } from "./helpers";
import type { GameScreenProps } from "./types";

function JudgmentScreen({ view, api }: GameScreenProps) {
  const accused = playerName(view, view.accusedId);
  const eyebrow = `${view.day}번째 낮 · 찬반 투표`;
  // 고른 직후 서버 응답 전에도 바로 "투표했습니다"를 보여 준다
  const [sending, run] = usePending<boolean>();
  const { armedId, tap } = useTwoTap("judgment");
  const myJudgment = view.myJudgment ?? sending?.value ?? null;
  const judge = (execute: boolean) => run(execute, () => api.submitJudgment(execute));
  const canJudge = view.requiredIds.includes(view.me.id) && myJudgment === null;

  if (!canJudge) {
    const subtitle =
      view.me.id === view.accusedId
        ? "다른 사람들이 당신의 운명을 정하고 있습니다."
        : view.me.alive
          ? `${myJudgment ? "처형" : "살려 주기"}에 투표했습니다.`
          : "당신은 죽었습니다. 조용히 지켜봐 주세요.";
    return (
      <Screen
        eyebrow={eyebrow}
        title="찬반 투표가 진행 중입니다"
        subtitle={subtitle}
        headAction={<HostSkip view={view} api={api} />}
      >
        <Progress view={view} />
      </Screen>
    );
  }

  return (
    <Screen
      eyebrow={eyebrow}
      title={`${particle(accused, "을", "를")} 처형할까요?`}
      headAction={<HostSkip view={view} api={api} />}
      subtitle="두 번 눌러 결정해요. 처형이 더 많아야 처형되고, 같으면 살아남아요."
      actions={
        // 같은 버튼을 두 번 눌러야 정해진다. 한쪽을 골라 두면 다른 쪽은 풀린다.
        <>
          <button
            type="button"
            className="btn danger"
            data-armed={armedId === "execute"}
            onClick={() => tap("execute", () => judge(true))}
          >
            {armedId === "execute" ? "한 번 더 누르면 처형" : "처형"}
          </button>
          <button
            type="button"
            className="btn ghost"
            data-armed={armedId === "spare"}
            onClick={() => tap("spare", () => judge(false))}
          >
            {armedId === "spare" ? "한 번 더 누르면 살려 주기" : "살려 주기"}
          </button>
        </>
      }
    >
      <Progress view={view} />
    </Screen>
  );
}

export default JudgmentScreen;
