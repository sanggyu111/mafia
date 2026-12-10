import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

type Slide = {
  title: string;
  body: ReactNode;
};

// 설정을 모두 켠 기준의 게임 설명 (죽은 사람 직업 공개, 찬반 투표, 투표 기권, 투표 내역 공개)
const SLIDES: Slide[] = [
  {
    title: "마피아 게임",
    body: (
      <>
        <p>시민 팀과 마피아 팀의 대결이에요. 4~10명이 함께해요.</p>
        <p>폰이 사회자 대신 직업을 나눠 주고, 밤 행동과 투표를 받아요. 이야기는 얼굴을 보고 직접 해요.</p>
      </>
    ),
  },
  {
    title: "직업",
    body: (
      <dl className="guide-roles">
        <dt className="role-mafia">마피아</dt>
        <dd>밤마다 한 명을 노려요. 다른 마피아가 누구인지 알아요.</dd>
        <dt className="role-doctor">의사</dt>
        <dd>밤마다 한 명을 지켜요. 자기 자신도 지킬 수 있어요.</dd>
        <dt className="role-police">경찰</dt>
        <dd>밤마다 한 명을 조사해 마피아인지 알아내요.</dd>
        <dt className="role-citizen">시민</dt>
        <dd>능력은 없지만 토론과 투표로 마피아를 찾아요.</dd>
      </dl>
    ),
  },
  {
    title: "하루의 흐름",
    body: (
      <>
        <ol className="guide-flow">
          <li>밤 · 직업마다 한 명을 골라요</li>
          <li>아침 · 지난밤 결과를 알려요</li>
          <li>토론 · 누가 마피아일지 이야기해요</li>
          <li>투표 · 처형할 사람을 골라요</li>
          <li>최후 변론 · 지목된 사람이 말해요</li>
          <li>찬반 투표 · 처형할지 정해요</li>
        </ol>
        <p>방장이 "첫날 낮부터 시작"을 켜면 첫날은 밤 없이 토론부터 해요.</p>
      </>
    ),
  },
  {
    title: "밤: 모두 두 번 골라요",
    body: (
      <>
        <ol className="guide-steps" aria-label="1차 생각, 1차 선택, 2차 생각, 2차 선택">
          <li>생각 5초</li>
          <li data-pick="true">선택</li>
          <li>생각 5초</li>
          <li data-pick="true">선택</li>
        </ol>
        <p>시민도 아무나 한 명을 골라요. 모두 같은 때에 같은 횟수로 누르니 손놀림으로 직업을 알 수 없어요.</p>
        <p>선택마다 30초가 있고, 모두 고르면 3초 뒤에 넘어가요. 그 3초 동안은 다시 골라 바꿀 수 있어요. 버튼 배치는 사람마다 달라요.</p>
      </>
    ),
  },
  {
    title: "밤: 파란불과 하얀불",
    body: (
      <>
        <div className="guide-lights" aria-hidden="true">
          <span className="player-btn" data-light="blue">
            지훈
          </span>
          <span className="player-btn" data-light="white">
            서연
          </span>
        </div>
        <p>2차 선택 전에 버튼 두 개에 불이 들어와요. 파란불은 내가 1차에 누른 사람이에요.</p>
        <p>마피아에게 하얀불은 동료의 선택이에요. 다른 직업에게는 뜻 없는 불이에요.</p>
        <p>마피아의 목표는 대표 마피아의 2차 선택으로 정해져요.</p>
      </>
    ),
  },
  {
    title: "아침",
    body: (
      <>
        <p>마피아가 노린 사람이 죽고, 그 사람의 직업이 공개돼요.</p>
        <p>의사가 같은 사람을 지켰다면 아무도 죽지 않아요.</p>
        <p>
          "내 밤 기록"에 밤마다 내가 누른 이름이 쌓여요. 경찰의 조사 결과 같은 내용은 누르고 있을 때만
          보여요.
        </p>
      </>
    ),
  },
  {
    title: "낮: 토론과 투표",
    body: (
      <>
        <p>3분 동안 토론한 뒤 처형할 사람에게 투표해요. 고르기 어려우면 기권해도 돼요. 가장 많이 받은 사람이 최후 변론을 해요.</p>
        <p>이어서 찬반 투표를 해요. 처형이 더 많아야 처형되고, 같으면 살아남아요.</p>
        <p>동점이면 다른 사람도 표를 받았을 때만 동점자끼리 다시 투표해요. 동점자끼리만 표를 나눠 가졌으면 아무도 죽지 않아요.</p>
        <p>누가 누구에게 투표했는지는 "투표 기록"에 남아요.</p>
      </>
    ),
  },
  {
    title: "이기는 법",
    body: (
      <dl className="guide-roles">
        <dt className="role-citizen">시민 팀</dt>
        <dd>마피아를 모두 찾아 없애면 이겨요.</dd>
        <dt className="role-mafia">마피아 팀</dt>
        <dd>살아 있는 마피아 수가 나머지 사람 수와 같아지면 이겨요.</dd>
      </dl>
    ),
  },
  {
    title: "폰 쓰는 법",
    body: (
      <>
        <p>
          밤 선택과 모든 투표는 같은 버튼을 두 번 눌러야 정해져요. 한 번 누르면 "한 번 더" 표시만 떠서, 잘못 눌러도
          괜찮아요. 골라만 두고 시간이 끝나면 골라 둔 사람으로 정해져요.
        </p>
        <p>직업과 밤 결과는 카드를 누르고 있을 때만 보여요. 화면을 손으로 가리고 확인하세요.</p>
        <p>죽은 사람은 말하지 않고 조용히 지켜봐요.</p>
        <p>게임 중에는 폰 화면이 저절로 꺼지지 않아요.</p>
      </>
    ),
  },
];

// 이만큼 옆으로 밀면 다음·이전 장으로 넘어간다
const SWIPE_PX = 50;

type GameGuideProps = {
  onClose: () => void;
};

// 작은 창에서 한 장씩 넘겨 보는 게임 설명
function GameGuide({ onClose }: GameGuideProps) {
  const [page, setPage] = useState(0);
  const startX = useRef<number | null>(null);
  const last = SLIDES.length - 1;
  const slide = SLIDES[page];

  const go = (next: number) => setPage(Math.min(Math.max(next, 0), last));

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight") setPage((current) => Math.min(current + 1, last));
      if (event.key === "ArrowLeft") setPage((current) => Math.max(current - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, last]);

  return (
    <div className="guide-backdrop" onClick={onClose}>
      <section
        className="guide"
        role="dialog"
        aria-modal="true"
        aria-label="게임 설명"
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => {
          startX.current = event.clientX;
        }}
        onPointerUp={(event) => {
          if (startX.current === null) return;
          const moved = event.clientX - startX.current;
          startX.current = null;
          if (moved <= -SWIPE_PX) go(page + 1);
          if (moved >= SWIPE_PX) go(page - 1);
        }}
      >
        <header className="guide-head">
          <span className="guide-page">
            {page + 1} / {SLIDES.length}
          </span>
          <button type="button" className="chip-btn" onClick={onClose}>
            닫기
          </button>
        </header>
        <div key={page} className="guide-slide">
          <h2>{slide.title}</h2>
          {slide.body}
        </div>
        <ol className="guide-dots" aria-hidden="true">
          {SLIDES.map((item, index) => (
            <li key={item.title} data-current={index === page} />
          ))}
        </ol>
        <footer className="guide-nav">
          <button type="button" className="btn ghost small" disabled={page === 0} onClick={() => go(page - 1)}>
            이전
          </button>
          {page < last ? (
            <button type="button" className="btn small" onClick={() => go(page + 1)}>
              다음
            </button>
          ) : (
            <button type="button" className="btn small" onClick={onClose}>
              다 봤어요
            </button>
          )}
        </footer>
      </section>
    </div>
  );
}

export default GameGuide;
