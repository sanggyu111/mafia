import { useEffect, useState } from "react";

type CountdownProps = {
  endsAt: number | null;
};

function Countdown({ endsAt }: CountdownProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);

  if (endsAt === null) return null;

  const secondsLeft = Math.max(0, Math.ceil((endsAt - now) / 1000));
  const minutes = Math.floor(secondsLeft / 60);
  const seconds = String(secondsLeft % 60).padStart(2, "0");

  return (
    <p className="countdown" role="timer" data-done={secondsLeft === 0}>
      {secondsLeft === 0 ? "시간 끝!" : `${minutes}:${seconds}`}
    </p>
  );
}

export default Countdown;
