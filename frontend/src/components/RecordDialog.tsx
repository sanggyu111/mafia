import { useEffect } from "react";
import type { ReactNode } from "react";

type RecordDialogProps = {
  title: string;
  onClose: () => void;
  onBack?: () => void;
  children: ReactNode;
};

function RecordDialog({ title, onClose, onBack, children }: RecordDialogProps) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="guide-backdrop" onClick={onClose}>
      <section
        className="guide record-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="guide-head">
          {onBack ? (
            <button type="button" className="chip-btn" onClick={onBack}>
              목록
            </button>
          ) : (
            <span />
          )}
          <h2 className="record-title">{title}</h2>
          <button type="button" className="chip-btn" onClick={onClose}>
            닫기
          </button>
        </header>
        <div className="record-scroll">{children}</div>
      </section>
    </div>
  );
}

export default RecordDialog;
