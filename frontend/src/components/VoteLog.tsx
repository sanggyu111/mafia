import { useId } from "react";
import { ABSTAIN } from "@mafia/shared/rules";
import type { VoteLogEntry } from "@mafia/shared/types";
import type { PlayerView } from "@mafia/shared/view";
import { playerName } from "../screens/helpers";

// 그림 한 줄의 높이와 세 칸(투표한 사람 · 화살표 · 받은 사람)의 위치
const ROW = 30;
const WIDTH = 320;
const VOTER_RIGHT = 108;
const ARROW_FROM = 116;
const ARROW_TO = 200;
const TARGET_LEFT = 210;

type Group = { label: string; voterIds: string[] };

// 한 번의 투표를 받은 사람별 묶음으로 바꾼다. 표가 많은 사람이 위로 온다.
function groupsOf(view: PlayerView, entry: VoteLogEntry): Group[] {
  if (entry.kind === "judgment") {
    const voters = (execute: boolean) =>
      Object.keys(entry.judgments).filter((id) => entry.judgments[id] === execute);
    return [
      { label: "처형", voterIds: voters(true) },
      { label: "살려 주기", voterIds: voters(false) },
    ].filter((group) => group.voterIds.length > 0);
  }
  const byTarget = new Map<string, string[]>();
  for (const [voterId, targetId] of Object.entries(entry.ballots)) {
    byTarget.set(targetId, [...(byTarget.get(targetId) ?? []), voterId]);
  }
  return [...byTarget.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([targetId, voterIds]) => ({
      label: targetId === ABSTAIN ? "기권" : playerName(view, targetId),
      voterIds,
    }));
}

function titleOf(view: PlayerView, entry: VoteLogEntry): string {
  if (entry.kind === "judgment") return `찬반 투표 · ${playerName(view, entry.accusedId)}`;
  return entry.round > 1 ? `재투표 ${entry.round - 1}` : "투표";
}

type VoteDiagramProps = {
  view: PlayerView;
  groups: Group[];
};

// 왼쪽 줄에 투표한 사람, 오른쪽 줄에 받은 사람을 두고 화살표로 잇는다.
// 같은 사람을 찍은 투표자를 모아 두어 화살표가 받은 사람 한 곳으로 모인다.
function VoteDiagram({ view, groups }: VoteDiagramProps) {
  const arrowId = useId();
  const total = groups.reduce((sum, group) => sum + group.voterIds.length, 0);
  const starts = groups.map((_, index) =>
    groups.slice(0, index).reduce((sum, group) => sum + group.voterIds.length, 0),
  );

  return (
    <svg
      className="vote-diagram"
      viewBox={`0 0 ${WIDTH} ${Math.max(total, 1) * ROW}`}
      role="img"
      aria-label={groups
        .map((group) => `${group.label} ${group.voterIds.length}표`)
        .join(", ")}
    >
      <defs>
        <marker id={arrowId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M0 0L10 5L0 10Z" />
        </marker>
      </defs>
      {groups.map((group, groupIndex) => {
        const start = starts[groupIndex];
        const targetY = (start + group.voterIds.length / 2) * ROW;
        return (
          <g key={group.label}>
            {group.voterIds.map((voterId, index) => {
              const y = (start + index + 0.5) * ROW;
              const bend = (ARROW_FROM + ARROW_TO) / 2;
              return (
                <g key={voterId}>
                  <text className="vote-voter" x={VOTER_RIGHT} y={y}>
                    {playerName(view, voterId)}
                  </text>
                  <path
                    className="vote-arrow"
                    d={`M${ARROW_FROM} ${y}C${bend} ${y} ${bend} ${targetY} ${ARROW_TO} ${targetY}`}
                    markerEnd={`url(#${arrowId})`}
                  />
                </g>
              );
            })}
            <text className="vote-target" x={TARGET_LEFT} y={targetY}>
              {group.label}
              <tspan className="vote-target-count" dx="6">
                {group.voterIds.length}표
              </tspan>
            </text>
          </g>
        );
      })}
    </svg>
  );
}

type VoteLogProps = {
  view: PlayerView;
};

// 날마다 누가 누구에게 투표했는지 쌓아 보여 준다. 투표 내역 공개 설정일 때만 보인다.
function VoteLog({ view }: VoteLogProps) {
  const log = view.voteLog;
  if (!log || log.length === 0) return null;

  const days = [...new Set(log.map((entry) => entry.day))];

  return (
    <section className="card vote-log">
      <h2>투표 기록</h2>
      {days.map((day) => (
        // 가장 최근 날만 펼쳐 둔다
        <details key={day} open={day === days.at(-1)}>
          <summary>{day}번째 낮</summary>
          {log
            .filter((entry) => entry.day === day)
            .map((entry, index) => (
              <div key={index} className="vote-log-entry">
                <p className="vote-log-title">{titleOf(view, entry)}</p>
                <p className="vote-log-heads" aria-hidden="true">
                  <span>투표한 사람</span>
                  <span>받은 사람</span>
                </p>
                <VoteDiagram view={view} groups={groupsOf(view, entry)} />
              </div>
            ))}
        </details>
      ))}
    </section>
  );
}

export default VoteLog;
