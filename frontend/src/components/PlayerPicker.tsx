import type { PublicPlayer } from "@mafia/shared/view";

type PlayerPickerProps = {
  players: PublicPlayer[];
  selectedId: string | null;
  onSelect: (playerId: string) => void;
  // 플레이어 id → 이름 아래에 작게 보여 줄 글
  notes?: Record<string, string>;
};

function PlayerPicker({ players, selectedId, onSelect, notes = {} }: PlayerPickerProps) {
  return (
    <div className="player-grid">
      {players.map((player) => (
        <button
          key={player.id}
          type="button"
          className="player-btn"
          aria-pressed={player.id === selectedId}
          onClick={() => onSelect(player.id)}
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
