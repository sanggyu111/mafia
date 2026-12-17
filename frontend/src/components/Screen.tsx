import type { CSSProperties, ReactNode } from "react";

type ScreenProps = {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  // 제목 오른쪽에 놓는 내용 (예: 남은 초)
  aside?: ReactNode;
  headAction?: ReactNode;
  // 내용이 스크롤되어도 제목 아래에 계속 보이는 영역 (예: 타이머)
  pinned?: ReactNode;
  children?: ReactNode;
  // 화면 아래에 고정되는 버튼 영역
  actions?: ReactNode;
  // 결과 화면: 결과 연출(.stage) 말고 제목·목록·버튼을 이 시간(ms) 뒤에 보여 준다
  revealAfterMs?: number;
};

function Screen({
  eyebrow,
  title,
  subtitle,
  aside,
  headAction,
  pinned,
  children,
  actions,
  revealAfterMs,
}: ScreenProps) {
  const reveal = revealAfterMs !== undefined;
  return (
    <main
      className="screen"
      data-reveal={reveal || undefined}
      style={reveal ? ({ "--reveal-at": `${revealAfterMs}ms` } as CSSProperties) : undefined}
    >
      <header className="screen-head">
        <div className="screen-head-text">
          {headAction !== undefined ? (
            <div className="eyebrow-row">
              <p className="eyebrow">{eyebrow}</p>
              {headAction}
            </div>
          ) : (
            eyebrow && <p className="eyebrow">{eyebrow}</p>
          )}
          <h1>{title}</h1>
          {subtitle && <p className="subtitle">{subtitle}</p>}
        </div>
        {aside}
      </header>
      {pinned && <div className="screen-pinned">{pinned}</div>}
      <div className="screen-body">{children}</div>
      {actions && <footer className="screen-actions">{actions}</footer>}
    </main>
  );
}

export default Screen;
