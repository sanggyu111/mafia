import { useState } from "react";
import type { FormEvent } from "react";
import { RECORDS_PER_NICKNAME, teamOf } from "@mafia/shared/record";
import type { SavedGame } from "@mafia/shared/record";
import { NICKNAME_MAX_LENGTH } from "@mafia/shared/room";
import type { RoomApi } from "../api/gameApi";
import { ROLE_LABEL } from "../labels";
import GameRecordView from "./GameRecordView";
import RecordDialog from "./RecordDialog";

type HistoryDialogProps = {
  api: RoomApi;
  initialNickname: string;
  onClose: () => void;
};

type Search = { nickname: string; games: SavedGame[] };

function formatDate(iso: string): string {
  const date = new Date(iso);
  const two = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}.${two(date.getMonth() + 1)}.${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

function HistoryDialog({ api, initialNickname, onClose }: HistoryDialogProps) {
  const [nickname, setNickname] = useState(initialNickname);
  const [search, setSearch] = useState<Search | null>(null);
  const [opened, setOpened] = useState<SavedGame | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const name = nickname.trim();
    if (!name || busy) return;
    setBusy(true);
    setError(null);
    try {
      setSearch({ nickname: name, games: await api.recentGames(name) });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "기록을 불러오지 못했어요.");
    } finally {
      setBusy(false);
    }
  };

  if (opened) {
    return (
      <RecordDialog title={formatDate(opened.finishedAt)} onClose={onClose} onBack={() => setOpened(null)}>
        <GameRecordView record={opened.record} />
      </RecordDialog>
    );
  }

  return (
    <RecordDialog title="기록 보기" onClose={onClose}>
      <form className="history-form" onSubmit={submit}>
        <label className="field">
          <span className="field-label">플레이했던 닉네임</span>
          <input
            value={nickname}
            maxLength={NICKNAME_MAX_LENGTH}
            onChange={(event) => setNickname(event.target.value)}
            autoComplete="nickname"
            enterKeyHint="search"
          />
        </label>
        <button type="submit" className="btn small" disabled={busy || !nickname.trim()}>
          {busy ? "찾는 중…" : "찾기"}
        </button>
      </form>
      <p className="history-note">
        닉네임마다 최근 {RECORDS_PER_NICKNAME}게임까지만 저장돼요. 더 오래된 게임은 지워져요.
      </p>
      {error && (
        <p className="field-note" data-error="true" role="alert">
          {error}
        </p>
      )}
      {search &&
        (search.games.length === 0 ? (
          <p className="hint">"{search.nickname}"(으)로 끝까지 한 게임이 없어요.</p>
        ) : (
          <ul className="history-list">
            {search.games.map((game) => {
              const me = game.record.players.find((player) => player.name === search.nickname);
              const won = me ? teamOf(me.role) === game.record.winner : null;
              return (
                <li key={game.finishedAt + game.record.roomCode}>
                  <button type="button" onClick={() => setOpened(game)}>
                    <span className="history-date">{formatDate(game.finishedAt)}</span>
                    {me && <span className={`role-chip role-${me.role}`}>{ROLE_LABEL[me.role]}</span>}
                    {won !== null && (
                      <span className="history-outcome" data-won={won}>
                        {won ? "승리" : "패배"}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        ))}
    </RecordDialog>
  );
}

export default HistoryDialog;
