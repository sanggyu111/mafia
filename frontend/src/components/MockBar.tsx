import { useState, useSyncExternalStore } from "react";
import { mockRoom } from "../api/mockRoom";
import { ROLE_LABEL } from "../labels";
import type { Phase } from "@mafia/shared/types";

// 방장이 눌러야 넘어가는 단계
const HOST_PHASES: Phase[] = ["morning", "discussion", "defense", "execution", "gameOver"];

// 목업에서만 보이는 조작 막대. 누구 시점으로 볼지 바꾸고, 가짜 친구를 더하고, 처음으로 되돌린다.
function MockBar() {
  const { state, humanId } = useSyncExternalStore(mockRoom.subscribe, mockRoom.getSnapshot);
  const [showRoles, setShowRoles] = useState(false);
  const human = state.players.find((player) => player.id === humanId);

  return (
    <aside className="mock-bar">
      <strong>목업</strong>
      <label>
        시점
        <select value={humanId} onChange={(event) => mockRoom.setHumanId(event.target.value)}>
          {state.players.map((player) => (
            <option key={player.id} value={player.id}>
              {player.name}
              {showRoles && player.role ? ` · ${ROLE_LABEL[player.role]}` : ""}
              {player.alive ? "" : " (사망)"}
            </option>
          ))}
        </select>
      </label>
      <label>
        <input
          type="checkbox"
          checked={showRoles}
          onChange={(event) => setShowRoles(event.target.checked)}
        />
        직업 보기
      </label>
      {state.phase === "lobby" && (
        <button type="button" disabled={!mockRoom.nextFriend()} onClick={mockRoom.addFriend}>
          + 친구
        </button>
      )}
      {HOST_PHASES.includes(state.phase) && !human?.isHost && (
        <button type="button" onClick={mockRoom.hostAdvance}>
          방장 대신 넘기기
        </button>
      )}
      {state.phase === "night" && (
        <button type="button" onClick={mockRoom.skipNightStep}>
          밤 단계 넘기기
        </button>
      )}
      <button type="button" onClick={mockRoom.reset}>
        처음부터
      </button>
    </aside>
  );
}

export default MockBar;
