import type { ReactNode } from "react";
import { ROLE_LABEL } from "../labels";
import type { PublicPlayer } from "@mafia/shared/view";

type PlayerListProps = {
  players: PublicPlayer[];
  // 각 줄 오른쪽에 붙일 내용 (예: 내보내기 버튼)
  trailing?: (player: PublicPlayer) => ReactNode;
};

function PlayerList({ players, trailing }: PlayerListProps) {
  return (
    <ul className="player-list">
      {players.map((player) => (
        <li key={player.id} data-dead={!player.alive}>
          <span className="player-name">
            {player.name}
            {player.isMe && <span className="tag"> (나)</span>}
            {player.isHost && <span className="tag"> · 방장</span>}
          </span>
          {player.role && <span className={`role-chip role-${player.role}`}>{ROLE_LABEL[player.role]}</span>}
          {!player.alive && <span className="tag">사망</span>}
          {trailing?.(player)}
        </li>
      ))}
    </ul>
  );
}

export default PlayerList;
