import { useState } from "react";

// 같은 칸을 두 번 누르면 결정한다. 첫 번째 누름은 골라 두기만 하고, 다른 칸을 누르면 그 칸으로 옮겨 간다.
// scope가 바뀌면(예: 밤의 1차 → 2차 선택) 골라 둔 것은 저절로 풀린다.
export function useTwoTap(scope: string) {
  const [armed, setArmed] = useState<{ scope: string; id: string } | null>(null);
  const armedId = armed?.scope === scope ? armed.id : null;

  const tap = (id: string, decide: (id: string) => void) => {
    if (armedId !== id) {
      setArmed({ scope, id });
      return;
    }
    setArmed(null);
    decide(id);
  };

  return { armedId, tap };
}
