import type { ReactNode } from "react";

type ScreenProps = {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  // 제목 오른쪽에 놓는 내용 (예: 남은 초)
  aside?: ReactNode;
  // 내용이 스크롤되어도 제목 아래에 계속 보이는 영역 (예: 타이머)
  pinned?: ReactNode;
  children?: ReactNode;
  // 화면 아래에 고정되는 버튼 영역
  actions?: ReactNode;
};

function Screen({ eyebrow, title, subtitle, aside, pinned, children, actions }: ScreenProps) {
  return (
    <main className="screen">
      <header className="screen-head">
        <div className="screen-head-text">
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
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
