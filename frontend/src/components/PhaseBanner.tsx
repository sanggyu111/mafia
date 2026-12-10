import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { Phase } from "@mafia/shared/types";
import type { PlayerView } from "@mafia/shared/view";
import { NIGHT_INTRO_MS } from "@mafia/shared/engine";
import { particle } from "../labels";
import { playerName } from "../screens/helpers";

// 알림이 떠 있는 시간. 밤은 생각 시간을 덜 잡아먹도록 짧게 둔다.
export const SHOW_MS = 1500;
// 밤·아침에는 달이나 해가 날아오는 연출이 있어 더 길다. 서버도 밤 생각 시간을 이만큼 늦게 시작한다 (NIGHT_INTRO_MS).
export const TRAVEL_MS = NIGHT_INTRO_MS;

type Banner = {
  key: string;
  tone: "night" | "dawn" | "day" | "alert";
  // 오른쪽에서 날아와 가운데 머물다 왼쪽으로 사라지는 달·해 (밤과 아침만)
  traveler?: "moon" | "sun";
  icon: ReactNode;
  eyebrow?: string;
  title: string;
  subtitle?: string;
};

// 한 줄 그림들. 크기와 색은 CSS가 정한다.
const ICONS = {
  moon: (
    <svg viewBox="0 0 48 48">
      <path d="M31 6a17 17 0 1 0 11 30A15 15 0 0 1 31 6Z" />
      <path className="spark" d="M12 10v4M10 12h4M38 16v3M36.5 17.5h3" />
    </svg>
  ),
  sun: (
    <svg viewBox="0 0 48 48">
      <circle cx="24" cy="28" r="9" />
      <path d="M4 38h40M24 9v5M10 15l3.5 3.5M38 15l-3.5 3.5M6 28h4M38 28h4" />
    </svg>
  ),
  cards: (
    <svg viewBox="0 0 48 48">
      <rect x="8" y="10" width="20" height="28" rx="3" transform="rotate(-10 18 24)" />
      <rect x="20" y="10" width="20" height="28" rx="3" transform="rotate(8 30 24)" />
      <path d="M30 20l-2 8h5l-2 6" />
    </svg>
  ),
  talk: (
    <svg viewBox="0 0 48 48">
      <path d="M6 10h24v14H16l-6 5v-5H6Z" />
      <path d="M34 18h8v14h-4v5l-6-5H20v-4" />
    </svg>
  ),
  ballot: (
    <svg viewBox="0 0 48 48">
      <path d="M8 26h32v14H8Z" />
      <path d="M16 26V8h16v18M20 16l3 3 6-6" />
    </svg>
  ),
  mic: (
    <svg viewBox="0 0 48 48">
      <rect x="18" y="6" width="12" height="22" rx="6" />
      <path d="M12 22a12 12 0 0 0 24 0M24 34v8M17 42h14" />
    </svg>
  ),
  scales: (
    <svg viewBox="0 0 48 48">
      <path d="M24 6v34M14 42h20M8 12h32M8 12l-5 12h10ZM40 12l-5 12h10Z" />
    </svg>
  ),
  gavel: (
    <svg viewBox="0 0 48 48">
      <path d="M18 8l12 12M12 14l12 12M15 11l12 12M24 26l14 14" />
      <path d="M8 42h18" />
    </svg>
  ),
  door: (
    <svg viewBox="0 0 48 48">
      <path d="M12 42V6h20v36M8 42h32M27 24h1" />
    </svg>
  ),
};

// 날아오는 초승달과 해
const CELESTIAL = {
  moon: (
    <svg viewBox="0 0 100 100" className="crescent">
      <path d="M64 10a42 42 0 1 0 26 74A36 36 0 0 1 64 10Z" />
    </svg>
  ),
  sun: (
    <svg viewBox="0 0 100 100" className="sun">
      <g className="sun-rays">
        {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
          <path key={angle} d="M50 4v12" transform={`rotate(${angle} 50 50)`} />
        ))}
      </g>
      <circle cx="50" cy="50" r="24" />
    </svg>
  ),
};

function bannerFor(view: PlayerView, key: string): Banner | null {
  const day = `${view.day}번째`;
  const phase: Phase = view.phase;
  switch (phase) {
    case "lobby":
      return { key, tone: "day", icon: ICONS.door, title: "대기실로 돌아왔어요", subtitle: "준비완료를 다시 눌러 주세요." };
    case "roleReveal":
      return { key, tone: "night", icon: ICONS.cards, title: "게임 시작", subtitle: "각자 직업을 몰래 확인하세요." };
    case "night":
      return { key, tone: "night", traveler: "moon", icon: ICONS.moon, eyebrow: `${day} 밤`, title: "밤이 되었습니다" };
    case "morning":
      return {
        key,
        tone: "dawn",
        traveler: "sun",
        icon: ICONS.sun,
        eyebrow: `${day} 아침`,
        title: "아침이 밝았습니다",
        subtitle: "지난밤 무슨 일이 있었을까요?",
      };
    case "discussion":
      return { key, tone: "day", icon: ICONS.talk, eyebrow: `${day} 낮`, title: "토론 시간", subtitle: "누가 마피아일까요?" };
    case "vote":
      return view.vote.round > 1
        ? { key, tone: "alert", icon: ICONS.ballot, title: "재투표", subtitle: "동점인 사람 중에서 고르세요." }
        : { key, tone: "alert", icon: ICONS.ballot, eyebrow: `${day} 낮`, title: "투표 시간", subtitle: "처형할 사람을 고르세요." };
    case "defense":
      return {
        key,
        tone: "alert",
        icon: ICONS.mic,
        title: "최후 변론",
        subtitle: `${particle(playerName(view, view.accusedId), "이", "가")} 마지막으로 말합니다.`,
      };
    case "judgment":
      return { key, tone: "alert", icon: ICONS.scales, title: "찬반 투표", subtitle: "처형할까요, 살려 줄까요?" };
    case "execution":
      return { key, tone: "alert", icon: ICONS.gavel, title: "투표 결과" };
    case "gameOver":
      // 끝났다는 것은 GameOverScreen이 마지막 결과 → 암전 → 승리 알림으로 알린다.
      // 여기서는 마지막 결과에 맞는 알림(아침 또는 투표 결과)만 띄워, 승리 팀을 미리 드러내지 않는다.
      if (view.lastExecution) return bannerFor({ ...view, phase: "execution" }, key);
      return view.lastNight?.killedId ? bannerFor({ ...view, phase: "morning" }, key) : null;
  }
}

type PhaseBannerProps = {
  view: PlayerView;
};

// 단계가 바뀔 때 잠깐 전체 화면에 띄우는 알림. 처음 열었거나 새로고침했을 때는 띄우지 않는다.
function PhaseBanner({ view }: PhaseBannerProps) {
  const key = `${view.phase}:${view.day}:${view.vote.round}`;
  const [lastKey, setLastKey] = useState(key);
  const [banner, setBanner] = useState<Banner | null>(null);

  // 렌더 중에 단계가 바뀐 것을 알아채 알림을 정한다 (React 문서의 "이전 렌더의 값 저장하기" 방식)
  if (key !== lastKey) {
    setLastKey(key);
    setBanner(bannerFor(view, key));
  }

  const showMs = banner?.traveler ? TRAVEL_MS : SHOW_MS;

  useEffect(() => {
    if (!banner) return;
    const timer = setTimeout(() => setBanner(null), showMs);
    return () => clearTimeout(timer);
  }, [banner, showMs]);

  if (!banner) return null;

  return (
    <div
      key={banner.key}
      className="phase-banner"
      data-tone={banner.tone}
      style={{ animationDuration: `${showMs}ms` }}
      data-traveler={banner.traveler}
      role="status"
      onPointerDown={() => setBanner(null)}
    >
      {banner.traveler ? (
        <div className="sky-traveler" aria-hidden="true">
          {CELESTIAL[banner.traveler]}
        </div>
      ) : (
        <div className="phase-banner-icon" aria-hidden="true">
          {banner.icon}
        </div>
      )}
      {banner.eyebrow && <p className="phase-banner-eyebrow">{banner.eyebrow}</p>}
      <p className="phase-banner-title">{banner.title}</p>
      {banner.subtitle && <p className="phase-banner-subtitle">{banner.subtitle}</p>}
    </div>
  );
}

export default PhaseBanner;
