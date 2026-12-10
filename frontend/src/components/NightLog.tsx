import type { Role } from "@mafia/shared/types";
import type { PlayerView } from "@mafia/shared/view";
import { playerName } from "../screens/helpers";
import HoldToReveal from "./HoldToReveal";

// 줄마다의 결과. 직업마다 뜻이 달라서 누르고 있을 때만 보여 준다. [그런 일이 있었을 때, 없었을 때]
const RESULT: Record<Role, [string, string]> = {
  mafia: ["죽음", "의사가 막음"],
  doctor: ["공격을 막아 냄", "공격이 없었음"],
  police: ["마피아 맞음", "마피아 아님"],
  citizen: ["죽음", "무사함"],
};

type NightLogProps = {
  view: PlayerView;
};

// 밤마다 내가 누른 사람이 한 줄씩 쌓이는 기록. 겉으로는 이름만 보여서 옆 사람이 봐도 직업을 알 수 없다.
function NightLog({ view }: NightLogProps) {
  const { me, nightLog } = view;
  const role = me.role;
  if (!role || nightLog.length === 0) return null;

  return (
    <section className="card night-log">
      <h2>내 밤 기록</h2>
      <ol>
        {nightLog.map((entry) => (
          <li key={entry.day}>
            <span className="night-log-day">{entry.day}번째 밤</span>
            <span className="night-log-name">{playerName(view, entry.pickId)}</span>
          </li>
        ))}
      </ol>
      <HoldToReveal compact label="누르고 있으면 결과가 보여요">
        {nightLog.map((entry) => (
          <span key={entry.day} className="night-note">
            {entry.day}번째 밤 · {playerName(view, entry.pickId)} ·{" "}
            {RESULT[role][entry.marked ? 0 : 1]}
          </span>
        ))}
      </HoldToReveal>
    </section>
  );
}

export default NightLog;
