import type { CSSProperties } from "react";
import type { Team } from "@mafia/shared/types";
import { TEAM_LABEL } from "../labels";

// 해가 뜰 때 퍼지는 빛줄기의 각도
const RAYS = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];

type VictoryOutcomeProps = {
  winner: Team;
};

// 이긴 편을 보여 주는 무대. 시민이 이기면 해가 뜨고, 마피아가 이기면 붉은 달이 뜬다.
function VictoryOutcome({ winner }: VictoryOutcomeProps) {
  return (
    <div className="stage" data-kind={winner === "citizen" ? "sunrise" : "bloodmoon"} role="img" aria-label={`${TEAM_LABEL[winner]}의 승리`}>
      <div className="sky-body" aria-hidden="true">
        {winner === "citizen" &&
          RAYS.map((angle) => (
            <span key={angle} className="ray" style={{ "--angle": `${angle}deg` } as CSSProperties} />
          ))}
      </div>
      <span className="horizon" aria-hidden="true" />
      <span className="stamp" data-tone={winner === "citizen" ? "good" : "danger"}>
        {TEAM_LABEL[winner]} 승리
      </span>
    </div>
  );
}

export default VictoryOutcome;
