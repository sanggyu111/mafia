import { useEffect, useState } from "react";
import HoldToReveal from "../components/HoldToReveal";
import HostSkip from "../components/HostSkip";
import { NightCount, NightSeconds, NightSteps } from "../components/NightTimer";
import Screen from "../components/Screen";
import { NIGHT_PROMPT, ROLE_LABEL } from "../labels";
import { isPickStep } from "@mafia/shared/rules";
import type { NightStep, Role } from "@mafia/shared/types";
import type { PlayerView } from "@mafia/shared/view";
import { usePending } from "../hooks/usePending";
import { useTwoTap } from "../hooks/useTwoTap";
import { playerName } from "./helpers";
import type { GameScreenProps } from "./types";

// 선택 마감보다 이만큼 먼저 버튼을 잠근다. 누른 것이 서버에 닿는 데 걸리는 시간을 넉넉히 잡은 값이다.
const LOCK_EARLY_MS = 500;

// 직업과 상관없이 모두에게 같은 글이 보여야 화면만 보고 직업을 알 수 없다
// 버튼 위치가 흔들리지 않게 어느 단계든 한 줄에 들어가는 짧은 글만 쓴다.
const STEP_TEXT: Record<NightStep, { label: string; title: string; subtitle: string }> = {
  think1: { label: "1차 생각", title: "누구를 고를까요?", subtitle: "아직은 누를 수 없어요." },
  pick1: { label: "1차 선택", title: "한 명을 누르세요", subtitle: "같은 사람을 두 번 누르면 결정." },
  think2: { label: "2차 생각", title: "불빛을 확인하세요", subtitle: "파란불은 내 선택이에요." },
  pick2: { label: "2차 선택", title: "한 번 더 고르세요", subtitle: "두 번 누르면 결정 · 안 하면 1차 그대로." },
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
  // 같은 사람을 두 번 눌러야 결정된다. 첫 번째 누름은 골라 두기.
  const { armedId, tap: arm } = useTwoTap(step ?? "");
  // 결정을 보낸 직후 서버 응답 전에도 바로 ✓를 보여 준다
  const [sending, send] = usePending<{ step: NightStep; id: string }>();
  const selectedId =
    step === "pick1" ? night.myFirstPickId : step === "pick2" ? night.mySecondPickId : null;
  const confirmedId = (sending?.value.step === step ? sending.value.id : null) ?? selectedId;

  // 고를 수 없는 사람은 결정해도 아무 일이 없다. 경고를 띄우면 그것으로 직업이 드러난다.
  const decide = (playerId: string) => {
    if (!step || !night.targetIds.includes(playerId)) return;
    send({ step, id: playerId }, () => api.submitNightAction(playerId));
  };

  // 선택 단계의 마감 시각. 지나면 서버는 다음 단계로 넘어가므로, 그 뒤에 누르면 거절 알림("아직 누를 수 없어요")만 뜬다.
  // 서버가 넘어갔다는 소식이 오기 전 그 짧은 틈에도 버튼을 잠근다.
  // 마감 직전에 누른 것도 서버에 닿기 전에 마감이 지나면 거절되므로, LOCK_EARLY_MS만큼 먼저 잠근다.
  const deadline = step && isPickStep(step) && view.phaseEndsAt !== null ? view.phaseEndsAt - LOCK_EARLY_MS : null;
  const [expiredAt, setExpiredAt] = useState<number | null>(null);
  useEffect(() => {
    if (deadline === null) return;
    const timer = setTimeout(() => setExpiredAt(deadline), Math.max(0, deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [deadline]);
  const expired = deadline !== null && expiredAt === deadline;

  const shownArmedId = armedId ?? (confirmedId ? null : night.myArmedId);
  const tapPlayer = (playerId: string) => {
    if (deadline !== null && Date.now() >= deadline) return;
    if (step && armedId !== playerId && night.targetIds.includes(playerId)) {
      void api.armNightAction(playerId);
    }
    arm(playerId, decide);
  };

  if (!step) return null;

  const eyebrow = `${view.day}번째 밤 · ${STEP_TEXT[step].label}`;
  // 선택 단계에서 모두 눌렀으면 3초 뒤에 넘어간다. 그동안은 다시 눌러 바꿀 수 있다.
  const closing =
    isPickStep(step) && view.requiredIds.length > 0 && view.submittedIds.length >= view.requiredIds.length;
  // 생각 단계와 마지막 3초는 남은 초를, 선택 단계는 몇 명이 눌렀는지와 남은 시간을 보여 준다
  const clock =
    isPickStep(step) && !closing ? (
      <NightCount
        done={view.submittedIds.length}
        total={view.requiredIds.length}
        endsAt={view.phaseEndsAt}
      />
    ) : (
      <NightSeconds
        key={`${step}:${closing}`}
        step={step}
        endsAt={view.phaseEndsAt}
        // 밤이 되는 연출(달이 날아옴) 동안에는 숫자를 숨기고, 생각 시간부터 보여 준다
        maxSeconds={closing ? undefined : view.settings.nightThinkSeconds}
      />
    );
  // 방장에게는 안 누른 사람을 기다리지 않고 넘기는 버튼도 붙는다
  const seconds = (
    <div className="night-aside">
      {clock}
      <HostSkip view={view} api={api} />
    </div>
  );
  const subtitle = closing ? "모두 눌렀어요. 곧 넘어가요." : STEP_TEXT[step].subtitle;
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

  const locked = !isPickStep(step) || expired;
  const secondRound = step === "think2" || step === "pick2";
  const [guideHead, guideDetail] = nightGuide(view, me.role);

  return (
    <Screen
      eyebrow={eyebrow}
      title={STEP_TEXT[step].title}
      subtitle={subtitle}
      aside={seconds}
      pinned={steps}
      actions={
        // 모든 직업에게 같은 모양으로 보이는 안내 카드. 누르고 있을 때만 내용이 보인다.
        <HoldToReveal compact className="night-guide" label="누르고 있으면 내 직업 안내가 보여요">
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
              data-armed={playerId === shownArmedId}
              aria-pressed={playerId === confirmedId}
              disabled={locked}
              onClick={() => tapPlayer(playerId)}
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
