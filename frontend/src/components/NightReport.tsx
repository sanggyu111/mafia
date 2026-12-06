import type { PlayerView } from "@mafia/shared/view";
import { describeMyNight } from "../screens/helpers";
import HoldToReveal from "./HoldToReveal";

type NightReportProps = {
  view: PlayerView;
};

// 지난밤 내 행동의 결과를 본인만 확인하는 카드. 직업이 드러나지 않게 밤을 보낸 모두에게 보인다.
function NightReport({ view }: NightReportProps) {
  const { me, lastNight } = view;
  if (!lastNight || !me.role) return null;
  if (!me.alive && lastNight.killedId !== me.id) return null;

  return (
    <HoldToReveal compact label="누르고 있으면 지난밤 내 결과가 보여요">
      {describeMyNight(view).map((line) => (
        <span key={line} className="night-note">
          {line}
        </span>
      ))}
    </HoldToReveal>
  );
}

export default NightReport;
