import { useEffect, useState } from "react";
import { NIGHT_INTRO_MS } from "@mafia/shared/engine";
import { isPickStep } from "@mafia/shared/rules";
import type { PlayerView } from "@mafia/shared/view";

// 안내가 떠 있는 시간
const SHOW_MS = 3200;
// 단계가 바뀌면 전체 화면 알림(PhaseBanner)이 먼저 뜨므로 그 뒤에 띄운다. 밤·아침은 달·해 연출이 더 길다.
const AFTER_BANNER_MS = 1500;
const AFTER_TRAVEL_MS = NIGHT_INTRO_MS;

// 지금 무엇을 하면 되는지. 한 줄에 들어가게 짧게 쓴다. 밤에는 직업이 드러나지 않게 모두에게 같은 글이다.
function hintFor(view: PlayerView): string {
  const { me, phase, night } = view;
  const myTurn = view.requiredIds.includes(me.id) && !view.submittedIds.includes(me.id);
  switch (phase) {
    case "lobby":
      if (me.isHost) return "모두 준비하면 '게임 시작'";
      return me.ready ? "방장이 시작하길 기다려요" : "'준비완료'를 눌러 주세요";
    case "roleReveal":
      return myTurn ? "카드를 꾹 눌러 직업을 확인해요" : "모두 확인할 때까지 기다려요";
    case "night":
      if (!me.alive) return "죽은 사람은 조용히 지켜봐요";
      if (night.step === "think1") return "누구를 고를지 생각해요";
      if (night.step === "pick1") return "한 명을 두 번 눌러요 · 시민도";
      if (night.step === "think2") return "파란불은 내 1차 선택이에요";
      if (night.step && isPickStep(night.step)) return "2차로 한 명을 두 번 눌러요";
      return "";
    case "morning":
      return me.isHost ? "결과 확인 뒤 '토론 시작'" : "지난밤 결과를 확인해요";
    case "discussion":
      return me.isHost ? "이야기 뒤 '투표 시작'" : "누가 마피아일지 이야기해요";
    case "vote":
      if (!me.alive) return "죽은 사람은 투표할 수 없어요";
      if (!myTurn) return "모두 투표할 때까지 기다려요";
      return view.settings.allowAbstain ? "두 번 눌러 투표 · 기권 가능" : "처형할 사람을 두 번 눌러요";
    case "defense":
      return view.accusedId === me.id ? "마지막으로 할 말을 하세요" : "지목된 사람의 말을 들어요";
    case "judgment":
      return myTurn ? "처형·살리기 중 하나를 두 번" : "모두 고를 때까지 기다려요";
    case "execution":
      return me.isHost ? "결과 확인 뒤 '밤으로 넘어가기'" : "투표 결과를 확인해요";
    case "gameOver":
      // 끝나자마자는 마지막 결과를 먼저 보여 주므로(GameOverScreen), 승리 팀을 알리기 전까지 끝났다는 티를 내지 않는다
      return view.lastExecution ? "투표 결과를 확인해요" : "지난밤 결과를 확인해요";
  }
}

type Hint = { key: string; text: string; delay: number };

type StepHintProps = {
  view: PlayerView;
};

// 단계가 바뀔 때마다 화면 맨 위에 잠깐 떠서 지금 할 일을 알려 주는 한 줄 안내
function StepHint({ view }: StepHintProps) {
  const key = `${view.phase}:${view.day}:${view.vote.round}:${view.night.step}:${view.me.id}`;
  const [lastKey, setLastKey] = useState<string | null>(null);
  const [lastPhase, setLastPhase] = useState<string | null>(null);
  const [hint, setHint] = useState<Hint | null>(null);
  const [visible, setVisible] = useState(false);

  // 렌더 중에 단계가 바뀐 것을 알아채 안내를 정한다 (React 문서의 "이전 렌더의 값 저장하기" 방식)
  if (key !== lastKey) {
    const phaseChanged = lastPhase !== null && lastPhase !== view.phase;
    setLastKey(key);
    setLastPhase(view.phase);
    setVisible(false);
    const text = hintFor(view);
    // 밤에 끝난 게임도 아침처럼 해가 떠오르는 알림이 먼저 뜬다 (PhaseBanner)
    const traveled =
      view.phase === "night" || view.phase === "morning" || (view.phase === "gameOver" && !view.lastExecution);
    const delay = phaseChanged ? (traveled ? AFTER_TRAVEL_MS : AFTER_BANNER_MS) : 0;
    setHint(text ? { key, text, delay } : null);
  }

  useEffect(() => {
    if (!hint) return;
    const show = setTimeout(() => setVisible(true), hint.delay);
    const hide = setTimeout(() => setVisible(false), hint.delay + SHOW_MS);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
  }, [hint]);

  if (!hint || !visible) return null;

  return (
    <p key={hint.key} className="step-hint" role="status">
      <span className="step-hint-tag">지금</span>
      {hint.text}
    </p>
  );
}

export default StepHint;
