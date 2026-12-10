import { useId, useState } from "react";
import { ABSTAIN } from "@mafia/shared/rules";
import type { VoteLogEntry } from "@mafia/shared/types";
import type { PlayerView } from "@mafia/shared/view";
import { playerName } from "../screens/helpers";

// 그림 한 줄의 높이와 세 칸(투표한 사람 · 화살표 · 받은 사람)의 크기 (viewBox 단위)
const ROW = 30;
const EDGE = 4;
const ARROW_GAP = 8;
const ARROW_LENGTH = 84;
const TARGET_GAP = 10;
// 이름이 짧아도 이만큼은 둔다 (전에 쓰던 320 폭 그림과 같은 배치)
const MIN_VOTER_WIDTH = 104;
const MIN_TARGET_WIDTH = 106;
// App.css의 .vote-diagram text, .vote-target-count 글자 크기와 같아야 한다
const NAME_SIZE = 15;
const COUNT_SIZE = 13;
const COUNT_GAP = 6;

// 글자 폭을 em 단위로 어림한다. 그림 밖으로 나가지 않게 실제보다 조금 넉넉히 잡는다.
function textEm(text: string): number {
  return [...text].reduce((sum, char) => {
    const code = char.codePointAt(0) ?? 0;
    if (code > 0xffff) return sum + 1.3; // 이모지
    if (code >= 0x80) return sum + 1.05; // 한글 등
    return sum + (/[MWmw@%]/.test(char) ? 0.95 : 0.65);
  }, 0);
}

// 가장 긴 이름에 맞춰 세 칸의 위치와 그림 폭을 정한다. 폭이 넓어지면 그림이 카드 폭에 맞게 줄어든다.
function layoutOf(view: PlayerView, groups: Group[]) {
  const voterWidth = Math.max(
    MIN_VOTER_WIDTH,
    ...groups.flatMap((group) => group.voterIds.map((id) => textEm(playerName(view, id)) * NAME_SIZE)),
  );
  const targetWidth = Math.max(
    MIN_TARGET_WIDTH,
    ...groups.map(
      (group) =>
        textEm(group.label) * NAME_SIZE * 1.05 + COUNT_GAP + textEm(`${group.voterIds.length}표`) * COUNT_SIZE,
    ),
  );
  const voterRight = EDGE + voterWidth;
  const arrowFrom = voterRight + ARROW_GAP;
  const arrowTo = arrowFrom + ARROW_LENGTH;
  const targetLeft = arrowTo + TARGET_GAP;
  return { voterRight, arrowFrom, arrowTo, targetLeft, width: targetLeft + targetWidth + EDGE };
}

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

// 버튼에 쓰는 짧은 이름
function shortTitleOf(entry: VoteLogEntry): string {
  if (entry.kind === "judgment") return "찬반 투표";
  return entry.round > 1 ? `재투표 ${entry.round - 1}` : "투표";
}

function titleOf(view: PlayerView, entry: VoteLogEntry): string {
  if (entry.kind === "judgment") return `찬반 투표 · ${playerName(view, entry.accusedId)}`;
  return shortTitleOf(entry);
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
  const { voterRight, arrowFrom, arrowTo, targetLeft, width } = layoutOf(view, groups);

  return (
    <svg
      className="vote-diagram"
      viewBox={`0 0 ${width} ${Math.max(total, 1) * ROW}`}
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
              const bend = (arrowFrom + arrowTo) / 2;
              return (
                <g key={voterId}>
                  <text className="vote-voter" x={voterRight} y={y}>
                    {playerName(view, voterId)}
                  </text>
                  <path
                    className="vote-arrow"
                    d={`M${arrowFrom} ${y}C${bend} ${y} ${bend} ${targetY} ${arrowTo} ${targetY}`}
                    markerEnd={`url(#${arrowId})`}
                  />
                </g>
              );
            })}
            <text className="vote-target" x={targetLeft} y={targetY}>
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

type DayVotesProps = {
  view: PlayerView;
  entries: VoteLogEntry[];
};

// 하루의 투표(첫 투표, 재투표, 찬반 투표)를 한 번에 하나씩 보여 주고, 아래 버튼으로 고른다.
// 버튼은 그날 한 투표 수만큼 생긴다. 고르기 전에는 가장 최근 투표를 보여 준다.
function DayVotes({ view, entries }: DayVotesProps) {
  const [picked, setPicked] = useState<number | null>(null);
  const index = picked !== null && picked < entries.length ? picked : entries.length - 1;
  const entry = entries[index];

  return (
    <div className="vote-log-entry">
      <p className="vote-log-title">{titleOf(view, entry)}</p>
      <p className="vote-log-heads" aria-hidden="true">
        <span>투표한 사람</span>
        <span>받은 사람</span>
      </p>
      <VoteDiagram view={view} groups={groupsOf(view, entry)} />
      {entries.length > 1 && (
        <div
          className="segmented vote-log-picker"
          role="group"
          aria-label="볼 투표 고르기"
          style={{ gridTemplateColumns: `repeat(${entries.length}, minmax(0, 1fr))` }}
        >
          {entries.map((item, itemIndex) => (
            <button
              key={itemIndex}
              type="button"
              aria-pressed={itemIndex === index}
              onClick={() => setPicked(itemIndex)}
            >
              {shortTitleOf(item)}
            </button>
          ))}
        </div>
      )}
    </div>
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
          <DayVotes view={view} entries={log.filter((entry) => entry.day === day)} />
        </details>
      ))}
    </section>
  );
}

export default VoteLog;
