import type { ReactNode } from "react";
import type { GameApi } from "../api/gameApi";
import { usePending } from "../hooks/usePending";

type AdvanceButtonProps = {
  api: GameApi;
  children: ReactNode;
};

// 방장이 다음 단계로 넘기는 버튼 (토론 시작, 투표 시작, 찬반 투표 시작, 밤으로 넘어가기 …).
// 화면이 바뀌기 전에 한 번 더 누르면 서버가 "지금은 넘길 수 없어요"로 거절하므로, 보내는 동안은 잠근다.
// 단계가 바뀌면 화면이 새로 만들어지므로 다시 풀 필요는 없다. 실패하면 응답이 온 뒤 다시 누를 수 있다.
function AdvanceButton({ api, children }: AdvanceButtonProps) {
  const [sending, send] = usePending<true>();
  return (
    <button
      type="button"
      className="btn"
      disabled={sending !== null}
      onClick={() => send(true, () => api.advancePhase())}
    >
      {children}
    </button>
  );
}

export default AdvanceButton;
