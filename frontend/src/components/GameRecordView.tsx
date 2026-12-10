import { useState } from "react";
import type { DayRecord, GameRecord, NightRecord } from "@mafia/shared/record";
import { ABSTAIN } from "@mafia/shared/rules";
import { ROLE_LABEL, particle } from "../labels";

type Tab = "night" | "day";

const TAB_LABEL: Record<Tab, string> = { night: "밤", day: "낮" };

type GameRecordViewProps = {
  record: GameRecord;
};

function GameRecordView({ record }: GameRecordViewProps) {
  const [tab, setTab] = useState<Tab>("night");
  const player = (id: string | null) => record.players.find((candidate) => candidate.id === id);
  const name = (id: string | null) => player(id)?.name ?? "?";

  const tagged = (id: string) => {
    const found = player(id);
    return (
      <span className="record-name">
        {found?.name ?? "?"}
        {found && <span className={`role-${found.role}`}>({ROLE_LABEL[found.role]})</span>}
      </span>
    );
  };

  const nightResult = (night: NightRecord) => {
    if (night.killedId) return `${particle(name(night.killedId), "이", "가")} 죽었습니다`;
    if (night.saved) return `의사가 ${particle(name(night.targetId), "을", "를")} 살렸습니다`;
    return "아무도 죽지 않았습니다";
  };

  const dayResult = (day: DayRecord) => {
    if (day.outcome === "executed") return `${particle(name(day.playerId), "이", "가")} 처형되었습니다`;
    if (day.outcome === "spared") return `${particle(name(day.playerId), "이", "가")} 살아남았습니다`;
    return "아무도 죽지 않았습니다";
  };

  const judges = (day: DayRecord, execute: boolean) =>
    Object.entries(day.judgment?.judgments ?? {})
      .filter(([, answer]) => answer === execute)
      .map(([id]) => name(id))
      .join(", ") || "없음";

  return (
    <div className="record">
      <div className="segmented" role="group" aria-label="밤 기록 또는 낮 기록">
        {(["night", "day"] as const).map((value) => (
          <button key={value} type="button" aria-pressed={tab === value} onClick={() => setTab(value)}>
            {TAB_LABEL[value]}
          </button>
        ))}
      </div>

      {tab === "night" &&
        (record.nights.length === 0 ? (
          <p className="hint">지나간 밤이 없어요.</p>
        ) : (
          record.nights.map((night) => (
            <section key={night.day} className="record-block">
              <h3>{night.day}번째 밤</h3>
              <ul className="record-lines">
                {night.actions.map((action) => (
                  <li key={action.actorId}>
                    {tagged(action.actorId)}
                    <span className="record-arrow" aria-label="고른 사람">
                      →
                    </span>
                    {tagged(action.targetId)}
                  </li>
                ))}
              </ul>
              <p className="record-result" data-dead={night.killedId !== null}>
                {nightResult(night)}
              </p>
            </section>
          ))
        ))}

      {tab === "day" &&
        (record.days.length === 0 ? (
          <p className="hint">낮 투표 없이 끝났어요.</p>
        ) : (
          record.days.map((day) => (
            <section key={day.day} className="record-block">
              <h3>{day.day}번째 낮</h3>
              {day.votes.map((vote) => (
                <div key={vote.round}>
                  <p className="record-step">{vote.round > 1 ? `재투표 ${vote.round - 1}` : "투표"}</p>
                  {Object.keys(vote.ballots).length === 0 ? (
                    <p className="hint">아무도 투표하지 않았어요.</p>
                  ) : (
                    <ul className="record-lines">
                      {Object.entries(vote.ballots).map(([voterId, targetId]) => (
                        <li key={voterId}>
                          <span className="record-name">{name(voterId)}</span>
                          <span className="record-arrow" aria-label="투표">
                            →
                          </span>
                          <span className="record-name">{targetId === ABSTAIN ? "기권" : name(targetId)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
              {day.judgment && (
                <div>
                  <p className="record-step">찬반 투표 · {name(day.judgment.accusedId)}</p>
                  <dl className="record-judgment">
                    <dt>처형</dt>
                    <dd>{judges(day, true)}</dd>
                    <dt>살려 주기</dt>
                    <dd>{judges(day, false)}</dd>
                  </dl>
                </div>
              )}
              <p className="record-result" data-dead={day.outcome === "executed"}>
                {dayResult(day)}
              </p>
            </section>
          ))
        ))}
    </div>
  );
}

export default GameRecordView;
