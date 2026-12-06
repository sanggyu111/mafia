import HoldToReveal from "../components/HoldToReveal";
import { NightSeconds, NightSteps } from "../components/NightTimer";
import Screen from "../components/Screen";
import { NIGHT_PROMPT, ROLE_LABEL } from "../labels";
import { isPickStep } from "@mafia/shared/rules";
import type { NightStep, Role } from "@mafia/shared/types";
import type { PlayerView } from "@mafia/shared/view";
import { playerName } from "./helpers";
import type { GameScreenProps } from "./types";

// 직업과 상관없이 모두에게 같은 글이 보여야 화면만 보고 직업을 알 수 없다
// 버튼 위치가 흔들리지 않게 어느 단계든 한 줄에 들어가는 짧은 글만 쓴다.
const STEP_TEXT: Record<NightStep, { label: string; title: string; subtitle: string }> = {
  think1: { label: "1차 생각", title: "누구를 고를까요?", subtitle: "아직은 누를 수 없어요." },
  pick1: { label: "1차 선택", title: "한 명을 누르세요", subtitle: "누구든 한 명을 누르세요." },
  think2: { label: "2차 생각", title: "불빛을 확인하세요", subtitle: "파란불은 내 선택이에요." },
  pick2: { label: "2차 선택", title: "한 번 더 누르세요", subtitle: "안 누르면 1차 선택 그대로." },
};

// 누르고 있을 때만 보이는 내 직업 안내. 항상 두 줄이어야 화면이 흔들리지 않는다.
function nightGuide(view: PlayerView, role: Role): [string, string] {
  const head = `${ROLE_LABEL[role]} · ${NIGHT_PROMPT[role]}`;
  switch (role) {
    case "mafia": {
      const hasTeammate = view.players.some(
        (player) => player.alive && view.teammateIds.includes(player.id),
      );
      if (!hasTeammate) return [head, "2차 선택이 최종 목표예요"];
      return view.leaderId === view.me.id
        ? [`${head} · 내가 대표`, "하얀불은 동료의 선택 · 내 2차 선택이 목표"]
        : [
            `${head} · 대표는 ${playerName(view, view.leaderId)}`,
            "하얀불은 대표의 선택 · 목표는 대표가 결정",
          ];
    }
    case "doctor":
      return [head, "2차 선택이 최종이에요"];
    case "police":
      return [head, "2차 선택이 최종 · 결과는 아침에"];
    case "citizen":
      return [head, "효과는 없어요 · 하얀불도 뜻이 없어요"];
  }
}

function NightScreen({ view, api }: GameScreenProps) {
  const { me, night } = view;
  const { step } = night;
  if (!step) return null;

  const eyebrow = `${view.day}번째 밤 · ${STEP_TEXT[step].label}`;
  const seconds = <NightSeconds key={step} step={step} endsAt={view.phaseEndsAt} />;
  const steps = <NightSteps step={step} />;

  if (!me.alive || !me.role) {
    return (
      <Screen
        eyebrow={eyebrow}
        title="밤이 되었습니다"
        subtitle="당신은 죽었습니다. 조용히 지켜봐 주세요."
        aside={seconds}
        pinned={steps}
      />
    );
  }

  const locked = !isPickStep(step);
  const secondRound = step === "think2" || step === "pick2";
  const selectedId =
    step === "pick1" ? night.myFirstPickId : step === "pick2" ? night.mySecondPickId : null;
  const [guideHead, guideDetail] = nightGuide(view, me.role);

  // 고를 수 없는 사람을 눌러도 아무 반응이 없다. 경고를 띄우면 그것으로 직업이 드러난다.
  const tap = (playerId: string) => {
    if (night.targetIds.includes(playerId)) api.submitNightAction(playerId);
  };

  return (
    <Screen
      eyebrow={eyebrow}
      title={STEP_TEXT[step].title}
      subtitle={STEP_TEXT[step].subtitle}
      aside={seconds}
      pinned={steps}
      actions={
        <HoldToReveal compact label="누르고 있으면 내 직업 안내가 보여요">
          <span className="night-note">{guideHead}</span>
          <span className="night-note">{guideDetail}</span>
        </HoldToReveal>
      }
    >
      <div className="player-grid night-grid" data-locked={locked}>
        {night.layout.map((playerId) => {
          const blue = secondRound && playerId === night.myFirstPickId;
          const white = secondRound && playerId === night.whiteLightId;
          const light = blue && white ? "both" : blue ? "blue" : white ? "white" : undefined;
          return (
            <button
              key={playerId}
              type="button"
              className="player-btn"
              data-light={light}
              aria-pressed={playerId === selectedId}
              disabled={locked}
              onClick={() => tap(playerId)}
            >
              <span className="player-btn-name">
                {playerName(view, playerId)}
                {playerId === me.id && <span className="tag"> (나)</span>}
              </span>
            </button>
          );
        })}
      </div>
    </Screen>
  );
}

export default NightScreen;
