import type { GameApi } from "../api/gameApi";
import type { PlayerView } from "@mafia/shared/view";
import ConfirmButton from "./ConfirmButton";

type HostSkipProps = {
  view: PlayerView;
  api: GameApi;
};

// 방장에게만 보이는 "기다리지 않고 넘기기". 아직 안 누른 사람이 있을 때만 나온다.
// 폰을 내려놓은 친구가 있어도 게임이 멈추지 않게 한다. 두 번 눌러야 넘어간다.
function HostSkip({ view, api }: HostSkipProps) {
  const waiting = view.requiredIds.filter((id) => !view.submittedIds.includes(id)).length;
  if (!view.me.isHost || waiting === 0) return null;

  return (
    <ConfirmButton
      className="chip-btn host-skip"
      label={`넘기기 (${waiting}명 대기)`}
      confirmLabel="한 번 더 누르면 넘겨요"
      onConfirm={() => void api.hostSkip()}
    />
  );
}

export default HostSkip;
