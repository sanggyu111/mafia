import type { PlayerView } from "@mafia/shared/view";

type ProgressProps = {
  view: PlayerView;
};

// 이번 단계에서 몇 명이 행동을 마쳤는지, 누구를 기다리는지 보여 준다
function Progress({ view }: ProgressProps) {
  const waiting = view.players.filter(
    (player) => view.requiredIds.includes(player.id) && !view.submittedIds.includes(player.id),
  );
  const total = view.requiredIds.length;

  return (
    <div className="progress" aria-live="polite">
      <p className="progress-count">
        {total - waiting.length} / {total}명 완료
      </p>
      {waiting.length > 0 && (
        <p className="hint">기다리는 중: {waiting.map((player) => player.name).join(", ")}</p>
      )}
    </div>
  );
}

export default Progress;
