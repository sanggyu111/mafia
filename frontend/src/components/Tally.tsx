import { ABSTAIN } from "@mafia/shared/rules";
import type { PlayerView } from "@mafia/shared/view";

type TallyProps = {
  view: PlayerView;
};

// 직전 투표의 득표 수. 투표 내역 공개 설정이면 누가 찍었는지도 보여 준다.
function Tally({ view }: TallyProps) {
  const tally = view.lastTally;
  if (!tally) return null;

  const nameOf = (id: string) =>
    id === ABSTAIN ? "기권" : (view.players.find((player) => player.id === id)?.name ?? "?");
  const rows = Object.entries(tally.counts).sort((a, b) => b[1] - a[1]);

  return (
    <section className="card">
      <h2>득표 결과</h2>
      <ul className="tally">
        {rows.map(([targetId, count]) => (
          <li key={targetId}>
            <span className="player-name">{nameOf(targetId)}</span>
            {tally.ballots && (
              <span className="tag">
                {Object.keys(tally.ballots)
                  .filter((voterId) => tally.ballots?.[voterId] === targetId)
                  .map(nameOf)
                  .join(", ")}
              </span>
            )}
            <strong>{count}표</strong>
          </li>
        ))}
        {tally.abstained > 0 && (
          <li>
            <span className="player-name">기권</span>
            {tally.ballots && (
              <span className="tag">
                {Object.keys(tally.ballots)
                  .filter((voterId) => tally.ballots?.[voterId] === ABSTAIN)
                  .map(nameOf)
                  .join(", ")}
              </span>
            )}
            <strong>{tally.abstained}표</strong>
          </li>
        )}
      </ul>
    </section>
  );
}

export default Tally;
