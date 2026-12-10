import type { CSSProperties } from "react";
import type { PlayerView } from "@mafia/shared/view";
import { ROLE_LABEL } from "../labels";

// 이름 아래에서 올라오는 불길. 가로 위치, 크기, 흔들리는 박자를 조금씩 다르게 둔다.
const FLAMES = [
  { x: "18%", size: 0.7, beat: "0.9s" },
  { x: "32%", size: 1, beat: "0.7s" },
  { x: "46%", size: 1.25, beat: "0.8s" },
  { x: "60%", size: 0.95, beat: "0.65s" },
  { x: "74%", size: 1.1, beat: "0.85s" },
  { x: "86%", size: 0.65, beat: "0.75s" },
];

// 타고 나서 위로 날리는 불티
const EMBERS = ["22%", "38%", "50%", "63%", "79%"];

// 살아남을 때 불을 끄는 빗줄기. 가로 위치와 떨어지기 시작하는 때를 조금씩 다르게 둔다.
const RAINDROPS = Array.from({ length: 18 }, (_, index) => ({
  x: `${4 + ((index * 37) % 92)}%`,
  delay: `${((index * 7) % 10) * 0.06}s`,
}));

function Rain() {
  return (
    <div className="rain" aria-hidden="true">
      {RAINDROPS.map((drop) => (
        <span
          key={drop.x}
          className="raindrop"
          style={{ "--x": drop.x, "--delay": drop.delay } as CSSProperties}
        />
      ))}
    </div>
  );
}

function Flames() {
  return (
    <div className="flames" aria-hidden="true">
      {FLAMES.map((flame) => (
        <span
          key={flame.x}
          className="flame"
          style={{ "--x": flame.x, "--size": flame.size, "--beat": flame.beat } as CSSProperties}
        />
      ))}
    </div>
  );
}

// 글자마다 조금씩 늦게 타도록 한 글자씩 나눈다
function BurningName({ name }: { name: string }) {
  return (
    <span className="plate-name burning-name" style={{ "--chars": [...name].length } as CSSProperties}>
      {[...name].map((char, index) => (
        <span key={index} className="char" style={{ "--i": index } as CSSProperties}>
          {char}
        </span>
      ))}
    </span>
  );
}

// 동점일 때 표를 가장 많이 받은 사람들
function tiedNames(view: PlayerView): string[] {
  const counts = view.lastTally?.counts ?? {};
  const top = Math.max(0, ...Object.values(counts));
  return Object.keys(counts)
    .filter((id) => counts[id] === top)
    .map((id) => view.players.find((player) => player.id === id)?.name ?? "?");
}

type ExecutionOutcomeProps = {
  view: PlayerView;
};

// 투표 결과를 작은 무대에서 보여 준다.
// 처형되면 이름이 불에 타고, 살아남으면 불이 붙으려다 꺼지고, 동점이면 저울이 흔들리다 멈춘다.
function ExecutionOutcome({ view }: ExecutionOutcomeProps) {
  const execution = view.lastExecution;
  if (!execution) return null;
  const target = view.players.find((player) => player.id === execution.playerId);

  if (execution.outcome === "executed" && target) {
    return (
      <div className="stage" data-kind="burn" role="img" aria-label={`${target.name}이(가) 불에 탔습니다`}>
        <div className="plate">
          <BurningName name={target.name} />
          <Flames />
          {EMBERS.map((x, index) => (
            <span
              key={x}
              className="ember"
              style={{ "--x": x, "--delay": `${index * 0.18}s` } as CSSProperties}
            />
          ))}
          <span className="smoke" aria-hidden="true" />
        </div>
        <span className="stamp" data-tone="danger">
          처형{target.role && ` · ${ROLE_LABEL[target.role]}`}
        </span>
      </div>
    );
  }

  if (execution.outcome === "spared" && target) {
    return (
      <div className="stage" data-kind="fizzle" role="img" aria-label={`${target.name}이(가) 살아남았습니다`}>
        <Rain />
        <div className="plate">
          <span className="plate-name" style={{ "--chars": [...target.name].length } as CSSProperties}>
            {target.name}
          </span>
          <Flames />
          <span className="smoke" aria-hidden="true" />
        </div>
        <span className="stamp" data-tone="good">
          생존
        </span>
      </div>
    );
  }

  const names = tiedNames(view);
  return (
    <div className="stage" data-kind="tie" role="img" aria-label="동점이라 아무도 죽지 않았습니다">
      <svg className="scales" viewBox="0 0 200 120" aria-hidden="true">
        <path className="post" d="M100 16v92M70 110h60" />
        <g className="beam">
          <path d="M30 24h140" />
          <path d="M30 24l-16 34h32ZM170 24l-16 34h32Z" />
        </g>
      </svg>
      {names.length > 0 && <p className="tie-names">{names.join(" = ")}</p>}
      <span className="stamp" data-tone="calm">
        아무도 안 죽음
      </span>
    </div>
  );
}

export default ExecutionOutcome;
