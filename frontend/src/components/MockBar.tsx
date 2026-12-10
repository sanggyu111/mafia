import { useState, useSyncExternalStore } from "react";
import type { MockRoom } from "../api/mockGameApi";
import { SEEDED_ROOMS } from "../api/mockServer";
import { ROLE_LABEL } from "../labels";
import { SCENES } from "../mocks/scenes";
import type { Phase } from "@mafia/shared/types";

// 방장이 눌러야 넘어가는 단계
const HOST_PHASES: Phase[] = ["morning", "discussion", "defense", "execution", "gameOver"];

type MockBarProps = {
  // 들어가 있는 방. 첫 화면에서는 null이다.
  room: MockRoom | null;
};

// 연출만 따로 보는 장면을 고르면 그 장면 주소로 다시 연다
function SceneSelect() {
  return (
    <label>
      연출 보기
      <select
        value=""
        onChange={(event) => {
          window.location.search = `?scene=${event.target.value}`;
        }}
      >
        <option value="" disabled>
          고르기
        </option>
        {Object.entries(SCENES).map(([name, label]) => (
          <option key={name} value={name}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}

// 목업에서만 보이는 조작 막대
function MockBar({ room }: MockBarProps) {
  if (!room) {
    return (
      <aside className="mock-bar">
        <strong>목업</strong>
        {Object.entries(SEEDED_ROOMS).map(([code, password]) => (
          <span key={code}>
            미리 있는 방 {code} · 비밀번호 {password}
          </span>
        ))}
        <SceneSelect />
      </aside>
    );
  }
  return <RoomMockBar room={room} />;
}

// 방 안에서: 누구 시점으로 볼지 바꾸고, 가짜 친구를 더하고, 처음으로 되돌린다.
function RoomMockBar({ room }: { room: MockRoom }) {
  const { state, humanId } = useSyncExternalStore(room.subscribe, room.getSnapshot);
  const [showRoles, setShowRoles] = useState(false);
  const human = state.players.find((player) => player.id === humanId);

  return (
    <aside className="mock-bar">
      <strong>목업</strong>
      <label>
        시점
        <select value={humanId} onChange={(event) => room.setHumanId(event.target.value)}>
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
        <button type="button" disabled={!room.nextFriend()} onClick={room.addFriend}>
          + 친구
        </button>
      )}
      {HOST_PHASES.includes(state.phase) && !human?.isHost && (
        <button type="button" onClick={room.hostAdvance}>
          방장 대신 넘기기
        </button>
      )}
      {state.phase === "night" && (
        <button type="button" onClick={room.skipNightStep}>
          밤 단계 넘기기
        </button>
      )}
      <button type="button" onClick={room.reset}>
        처음부터
      </button>
      <SceneSelect />
    </aside>
  );
}

export default MockBar;
