import type { PlayerView } from "@mafia/shared/view";
import { playerName } from "../screens/helpers";
import HoldToReveal from "./HoldToReveal";

type NightLogProps = {
  view: PlayerView;
};

type Entry = PlayerView["nightLog"][number];

// 밤마다 모두에게 알려진 일: 누가 죽었는지, 의사가 막았는지
function summaryOf(view: PlayerView, result: PlayerView["nightResults"][number]): string {
  if (result.killedId) return `${playerName(view, result.killedId)} 죽음`;
  return result.saved ? "의사가 막음" : "아무 일 없음";
}

// 누르고 있을 때만 보이는 내 행동과 결과. 직업마다 뜻이 달라 겉으로는 보이지 않게 한다.
function myActionOf(view: PlayerView, entry: Entry | undefined): string {
  if (view.me.role === "citizen") return "시민 · 밤 행동의 결과는 없어요";
  if (!entry) return "누르지 않음";
  const name = (id: string) => playerName(view, id);
  switch (view.me.role) {
    case "mafia": {
      // 목표는 대표가 정한다. 내 선택이 목표와 다르면 함께 적는다.
      const target = entry.targetId ?? entry.pickId;
      const mine = entry.pickId === target ? "" : ` (내 선택 ${name(entry.pickId)})`;
      return `목표 ${name(target)} · ${entry.marked ? "죽음" : "의사가 막음"}${mine}`;
    }
    case "doctor":
      return `지킨 사람 ${name(entry.pickId)} · ${entry.marked ? "공격을 막아 냄" : "공격이 없었음"}`;
    case "police":
      return `조사 ${name(entry.pickId)} · ${entry.marked ? "마피아 맞음" : "마피아 아님"}`;
    default:
      return "";
  }
}

// 밤마다 한 줄씩 쌓이는 기록.
// 겉으로는 모두에게 같은 요약(누가 죽었는지·의사가 막았는지)만 보이고, 내 행동과 결과는 누르고 있을 때만 보인다.
// 모든 직업이 같은 모양이라 옆에서 봐도 직업을 알 수 없다.
function NightLog({ view }: NightLogProps) {
  const { me, nightResults, nightLog } = view;
  if (!me.role || nightResults.length === 0) return null;

  return (
    <section className="card night-log">
      <h2>밤 기록</h2>
      <ol>
        {nightResults.map((result) => (
          <li key={result.day}>
            <span className="night-log-day">{result.day}번째 밤</span>
            <span className="night-log-name" data-dead={result.killedId !== null}>
              {summaryOf(view, result)}
            </span>
          </li>
        ))}
      </ol>
      <HoldToReveal compact label="누르고 있으면 내 밤 행동이 보여요">
        {nightResults.map((result) => (
          <span key={result.day} className="night-note">
            {result.day}번째 밤 · {myActionOf(view, nightLog.find((entry) => entry.day === result.day))}
          </span>
        ))}
      </HoldToReveal>
    </section>
  );
}

export default NightLog;
