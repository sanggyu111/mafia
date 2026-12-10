import type { PublicPlayer } from "@mafia/shared/view";

type PlayerPickerProps = {
  players: PublicPlayer[];
  // 한 번 눌러 골라 둔 사람. 같은 사람을 한 번 더 누르면 결정된다.
  armedId: string | null;
  onTap: (playerId: string) => void;
  // 플레이어 id → 이름 아래에 작게 보여 줄 글
  notes?: Record<string, string>;
};

function PlayerPicker({ players, armedId, onTap, notes = {} }: PlayerPickerProps) {
  return (
    <div className="player-grid">
      {players.map((player) => (
        <button
          key={player.id}
          type="button"
          className="player-btn"
          data-armed={player.id === armedId}
          onClick={() => onTap(player.id)}
        >
          {player.name}
          {player.isMe && <span className="tag"> (나)</span>}
          {notes[player.id] && <span className="note">{notes[player.id]}</span>}
        </button>
      ))}
    </div>
  );
}

export default PlayerPicker;
