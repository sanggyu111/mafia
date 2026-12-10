import { useEffect, useState } from "react";
import type { ReactNode } from "react";

// 한 번 누른 뒤 이 시간 안에 한 번 더 눌러야 결정된다
const CONFIRM_MS = 3000;

type ConfirmButtonProps = {
  label: ReactNode;
  // 한 번 눌렀을 때 바뀌는 글 (예: "한 번 더 누르면 처형")
  confirmLabel: ReactNode;
  onConfirm: () => void;
  className?: string;
  disabled?: boolean;
};

// 두 번 눌러야 결정되는 버튼. 잘못 눌러 바로 결정되는 것을 막는다.
function ConfirmButton({ label, confirmLabel, onConfirm, className, disabled }: ConfirmButtonProps) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [armed]);

  return (
    <button
      type="button"
      className={className}
      data-armed={armed}
      disabled={disabled}
      onClick={() => {
        if (!armed) return setArmed(true);
        setArmed(false);
        onConfirm();
      }}
    >
      {armed ? confirmLabel : label}
    </button>
  );
}

export default ConfirmButton;
