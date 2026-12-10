import { useState } from "react";

// 서버에 보낸 값을 응답이 오기 전에 미리 화면에 보여 준다. 응답이 오면(거절돼도) 서버가 준 화면으로 돌아간다.
export function usePending<T>() {
  const [pending, setPending] = useState<{ value: T } | null>(null);

  const run = (value: T, request: () => Promise<void>) => {
    const mine = { value };
    setPending(mine);
    void request().finally(() => setPending((current) => (current === mine ? null : current)));
  };

  return [pending, run] as const;
}
