import { useEffect, useState } from "react";
import { isPickStep } from "@mafia/shared/rules";
import type { NightStep } from "@mafia/shared/types";

const STEPS: NightStep[] = ["think1", "pick1", "think2", "pick2"];

type NightSecondsProps = {
  step: NightStep;
  endsAt: number | null;
  // 남은 초가 이보다 많으면 숫자를 숨긴다. 밤이 되는 연출 동안에는 생각 시간보다 많이 남아 있다.
  maxSeconds?: number;
};

// 지금 단계의 남은 초. 단계가 바뀔 때 새로 만들어야 시계가 바로 맞는다 (key={step}).
export function NightSeconds({ step, endsAt, maxSeconds }: NightSecondsProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, []);

  const secondsLeft = endsAt === null ? 0 : Math.max(0, Math.ceil((endsAt - now) / 1000));
  // 자리는 남겨 두고 숫자만 감춰서, 숫자가 나타날 때 화면이 흔들리지 않게 한다
  const hidden = maxSeconds !== undefined && secondsLeft > maxSeconds;

  return (
    <span className="night-seconds" role="timer" data-picking={isPickStep(step)} data-hidden={hidden}>
      {hidden ? maxSeconds : secondsLeft}
    </span>
  );
}

type NightCountProps = {
  done: number;
  total: number;
  // 선택 시간이 끝나는 시각 (30초)
  endsAt: number | null;
};

// 선택 단계에서 몇 명이 눌렀는지와 남은 시간. 모두 누르거나 시간이 끝나면 다음 단계로 넘어간다.
export function NightCount({ done, total, endsAt }: NightCountProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);

  const secondsLeft = endsAt === null ? null : Math.max(0, Math.ceil((endsAt - now) / 1000));

  return (
    <span className="night-seconds night-count" role="status" data-picking="true">
      {done}/{total}
      {secondsLeft !== null && (
        <small className="night-count-left" data-hurry={secondsLeft <= 10}>
          {secondsLeft}초
        </small>
      )}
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
