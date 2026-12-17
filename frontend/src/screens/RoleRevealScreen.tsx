import { useState } from "react";
import HoldToReveal from "../components/HoldToReveal";
import Progress from "../components/Progress";
import HostSkip from "../components/HostSkip";
import Screen from "../components/Screen";
import { usePending } from "../hooks/usePending";
import { ROLE_GUIDE, ROLE_LABEL } from "../labels";
import { playerName } from "./helpers";
import type { GameScreenProps } from "./types";

function RoleRevealScreen({ view, api }: GameScreenProps) {
  const [seen, setSeen] = useState(false);
  // 누르자마자 확인한 모습을 보여 준다
  const [sending, run] = usePending<true>();
  const { role } = view.me;
  if (!role) return null;

  const confirmed = view.submittedIds.includes(view.me.id) || sending !== null;
  const teammates = view.players.filter((player) => view.teammateIds.includes(player.id));

  return (
    <Screen
      eyebrow="직업 확인"
      title="내 직업을 확인하세요"
      headAction={<HostSkip view={view} api={api} />}
      subtitle="다른 사람이 보지 못하게 가리고 확인하세요. 카드를 누르고 있는 동안만 보여요."
      actions={
        confirmed ? (
          <Progress view={view} />
        ) : (
          <button type="button" className="btn" disabled={!seen} onClick={() => run(true, () => api.confirmRole())}>
            확인했어요
          </button>
        )
      }
    >
      <HoldToReveal label="누르고 있으면 직업이 보여요" onReveal={() => setSeen(true)}>
        <span className={`role-name role-${role}`}>{ROLE_LABEL[role]}</span>
        <span className="role-guide">{ROLE_GUIDE[role]}</span>
        {teammates.length > 0 && (
          <span className="role-guide">
            동료 마피아: {teammates.map((player) => player.name).join(", ")}
            <br />
            대표 마피아: {view.leaderId === view.me.id ? "나" : playerName(view, view.leaderId)}
          </span>
        )}
      </HoldToReveal>
    </Screen>
  );
}

export default RoleRevealScreen;
