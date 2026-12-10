import { useState } from "react";
import type { ReactNode } from "react";

type HoldToRevealProps = {
  label: string;
  children: ReactNode;
  onReveal?: () => void;
  // 다른 내용과 함께 놓을 때 쓰는 낮은 모양
  compact?: boolean;
  // 모양을 더 입힐 때 붙이는 이름
  className?: string;
};

// 누르고 있는 동안에만 내용을 보여 준다. 옆 사람이 화면을 훔쳐보기 어렵게 하기 위해서다.
function HoldToReveal({ label, children, onReveal, compact, className }: HoldToRevealProps) {
  const [revealed, setRevealed] = useState(false);

  const show = () => {
    setRevealed(true);
    onReveal?.();
  };
  const hide = () => setRevealed(false);

  return (
    <button
      type="button"
      className={["hold", compact && "compact", className].filter(Boolean).join(" ")}
      data-revealed={revealed}
      onPointerDown={show}
      onPointerUp={hide}
      onPointerLeave={hide}
      onPointerCancel={hide}
      onKeyDown={(event) => {
        if (event.key === " " || event.key === "Enter") show();
      }}
      onKeyUp={hide}
      onBlur={hide}
      onContextMenu={(event) => event.preventDefault()}
    >
      {revealed ? children : <span className="hold-label">{label}</span>}
    </button>
  );
}

export default HoldToReveal;
