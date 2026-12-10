import type { CSSProperties } from "react";
import type { PlayerView } from "@mafia/shared/view";
import { ROLE_LABEL } from "../labels";

// 이름 아래로 흘러내리는 자국의 위치와 시작 시각
const DRIPS = [
  { x: "44%", delay: "0s", length: "22px" },
  { x: "51%", delay: "0.15s", length: "32px" },
  { x: "57%", delay: "0.3s", length: "16px" },
];

function Crosshair() {
  return (
    <svg className="crosshair" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="38" />
      <circle cx="50" cy="50" r="5" />
      <path d="M50 2v26M50 72v26M2 50h26M72 50h26" />
    </svg>
  );
}

function BulletHole() {
  return (
    <svg className="bullet-hole" viewBox="0 0 100 100" aria-hidden="true">
      <path className="crack" d="M50 50L22 30M50 50L80 24M50 50L84 66M50 50L30 82M50 50L12 56M50 50L60 92" />
      <circle className="hole" cx="50" cy="50" r="9" />
    </svg>
  );
}

function Shield() {
  return (
    <svg className="shield" viewBox="0 0 100 100" aria-hidden="true">
      <path d="M50 8l34 12v26c0 22-15 38-34 46C31 84 16 68 16 46V20Z" />
      <path className="cross" d="M50 32v32M34 48h32" />
    </svg>
  );
}

type NightOutcomeProps = {
  view: PlayerView;
};

// 지난밤 결과를 작은 무대에서 보여 준다.
// 죽었으면 이름에 총을 쏘고, 의사가 살렸으면 방패가 막는다.
function NightOutcome({ view }: NightOutcomeProps) {
  const night = view.lastNight;
  if (!night) return null;
  const killed = view.players.find((player) => player.id === night.killedId);

  if (killed) {
    return (
      <div className="stage" data-kind="shot" role="img" aria-label={`${killed.name}이(가) 총에 맞았습니다`}>
        <div className="plate">
          <span className="plate-name" style={{ "--chars": [...killed.name].length } as CSSProperties}>
            {killed.name}
          </span>
          <BulletHole />
          {DRIPS.map((drip) => (
            <span
              key={drip.x}
              className="drip"
              style={{ "--x": drip.x, "--delay": drip.delay, "--length": drip.length } as CSSProperties}
            />
          ))}
        </div>
        <Crosshair />
        <div className="flash" />
        <span className="stamp" data-tone="danger">
          사망{killed.role && ` · ${ROLE_LABEL[killed.role]}`}
        </span>
      </div>
    );
  }

  // 모두 눌러야 밤이 끝나서 마피아는 반드시 누군가를 노린다. 죽지 않았다면 의사가 막은 것이다.
  return (
    <div className="stage" data-kind="saved" role="img" aria-label="의사가 총알을 막았습니다">
      <div className="plate">
        <span className="plate-name">???</span>
      </div>
      <Crosshair />
      <div className="flash" />
      <Shield />
      <span className="stamp" data-tone="good">
        생존
      </span>
    </div>
  );
}

export default NightOutcome;
