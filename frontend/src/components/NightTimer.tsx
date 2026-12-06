import { useEffect, useState } from "react";
import { isPickStep } from "@mafia/shared/rules";
import type { NightStep } from "@mafia/shared/types";

const STEPS: NightStep[] = ["think1", "pick1", "think2", "pick2"];

type NightSecondsProps = {
  step: NightStep;
  endsAt: number | null;
};

// 지금 단계의 남은 초. 단계가 바뀔 때 새로 만들어야 시계가 바로 맞는다 (key={step}).
export function NightSeconds({ step, endsAt }: NightSecondsProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, []);

  const secondsLeft = endsAt === null ? 0 : Math.max(0, Math.ceil((endsAt - now) / 1000));

  return (
    <span className="night-seconds" role="timer" data-picking={isPickStep(step)}>
      {secondsLeft}
    </span>
  );
}

type NightStepsProps = {
  step: NightStep;
};

// 밤의 네 단계 중 어디까지 왔는지 보여 주는 막대
export function NightSteps({ step }: NightStepsProps) {
  return (
    <ol className="night-steps" aria-hidden="true">
      {STEPS.map((name) => (
        <li key={name} data-current={name === step} data-picking={isPickStep(name)} />
      ))}
    </ol>
  );
}
