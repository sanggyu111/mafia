import { useRef, useState } from "react";
import type { FormEvent } from "react";
import type { RoomApi } from "../api/gameApi";
import GameGuide from "../components/GameGuide";
import HistoryDialog from "../components/HistoryDialog";
import Screen from "../components/Screen";
import {
  DEFAULT_PASSWORD,
  DEFAULT_ROOM_CODE,
  EntryError,
  NICKNAME_MAX_LENGTH,
  entryProblem,
  normalizePassword,
  normalizeRoomCode,
} from "@mafia/shared/room";
import type { EntryField } from "@mafia/shared/room";

type Mode = "create" | "join";

const NICKNAME_KEY = "mafia-nickname";

const MODE_TEXT: Record<Mode, { title: string; subtitle: string; submit: string; busy: string }> = {
  create: {
    title: "방 만들기",
    subtitle: "만든 뒤 입장 코드와 비밀번호를 친구들에게 알려 주세요.",
    submit: "방 만들기",
    busy: "만드는 중…",
  },
  join: {
    title: "방 들어가기",
    subtitle: "방장에게 받은 입장 코드와 비밀번호를 넣어 주세요.",
    submit: "입장하기",
    busy: "들어가는 중…",
  },
};

// 다음에 들어올 때 닉네임을 다시 치지 않도록 이 폰에 기억해 둔다
function savedNickname(): string {
  try {
    return localStorage.getItem(NICKNAME_KEY) ?? "";
  } catch {
    return "";
  }
}

function saveNickname(nickname: string) {
  try {
    localStorage.setItem(NICKNAME_KEY, nickname);
  } catch {
    // 기억하지 못해도 입장에는 문제가 없다
  }
}

// 칸을 누르면 값 전체를 골라 둔다. 기본값을 지우지 않고 바로 덮어쓸 수 있다.
function selectAll(input: HTMLInputElement) {
  requestAnimationFrame(() => input.setSelectionRange(0, input.value.length));
}

// 제목 옆의 중절모. 빨간 띠를 두른 마피아 모자다.
function Fedora() {
  return (
    <svg className="fedora" viewBox="0 0 120 72" aria-hidden="true">
      <path
        className="fedora-crown"
        d="M30 50c0-20 6-38 18-40 6-1 9 5 12 5s6-6 12-5c12 2 18 20 18 40Z"
      />
      <path className="fedora-band" d="M30 42c20 5 40 5 60 0v9c-20 4-40 4-60 0Z" />
      <path className="fedora-brim" d="M4 54c18-6 38-8 56-8s38 2 56 8c-10 8-34 11-56 11S14 62 4 54Z" />
    </svg>
  );
}

type EntryScreenProps = {
  api: RoomApi;
  // 초대 링크로 들어왔을 때의 입장 코드
  linkedRoomCode: string | null;
};

function EntryScreen({ api, linkedRoomCode }: EntryScreenProps) {
  const linkedCode = normalizeRoomCode(linkedRoomCode ?? "");
  const [mode, setMode] = useState<Mode>(linkedCode ? "join" : "create");
  const [nickname, setNickname] = useState(savedNickname);
  const [roomCode, setRoomCode] = useState(linkedCode || DEFAULT_ROOM_CODE);
  const [password, setPassword] = useState(DEFAULT_PASSWORD);
  const [error, setError] = useState<EntryError | null>(null);
  const [busy, setBusy] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const inputs = useRef<Partial<Record<EntryField, HTMLInputElement | null>>>({});
  const text = MODE_TEXT[mode];

  const showError = (next: EntryError) => {
    setError(next);
    inputs.current[next.field]?.focus();
  };

  const change = (field: EntryField, value: string) => {
    if (error?.field === field) setError(null);
    if (field === "nickname") setNickname(value);
    if (field === "roomCode") setRoomCode(normalizeRoomCode(value));
    if (field === "password") setPassword(normalizePassword(value));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const input = { nickname: nickname.trim(), roomCode, password };
    const problem = entryProblem(input);
    if (problem) return showError(problem);
    setBusy(true);
    try {
      await (mode === "create" ? api.createRoom(input) : api.joinRoom(input));
      saveNickname(input.nickname);
    } catch (caught) {
      setBusy(false);
      showError(
        caught instanceof EntryError
          ? caught
          : new EntryError("roomCode", "연결에 문제가 생겼어요. 잠시 뒤 다시 해 주세요."),
      );
    }
  };

  const note = (field: EntryField, hint: string) =>
    error?.field === field ? (
      <span className="field-note" data-error="true" role="alert">
        {error.message}
      </span>
    ) : (
      <span className="field-note">{hint}</span>
    );

  return (
    <>
      <Screen
        title="마피아 게임"
        subtitle={text.subtitle}
        aside={<Fedora />}
        pinned={
          <div className="segmented" role="group" aria-label="방 만들기 또는 들어가기">
            {(["create", "join"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                disabled={busy}
                onClick={() => {
                  setMode(value);
                  setError(null);
                }}
              >
                {MODE_TEXT[value].title}
              </button>
            ))}
          </div>
        }
        actions={
          // 폼 밖에 있어도 form 속성으로 묶여 있어 키보드의 이동·완료 키로도 제출된다
          <button type="submit" form="entry-form" className="btn" disabled={busy}>
            {busy ? text.busy : text.submit}
          </button>
        }
      >
        <form id="entry-form" className="entry-form" onSubmit={submit} noValidate>
          <label className="field">
            <span className="field-label">닉네임</span>
            <input
              ref={(element) => {
                inputs.current.nickname = element;
              }}
              value={nickname}
              onChange={(event) => change("nickname", event.target.value)}
              placeholder="친구들이 알아볼 이름"
              autoComplete="nickname"
              enterKeyHint="go"
              aria-invalid={error?.field === "nickname"}
            />
            {note("nickname", `${NICKNAME_MAX_LENGTH}글자까지`)}
          </label>
          <div className="field-row">
            <label className="field">
              <span className="field-label">입장 코드</span>
              <input
                ref={(element) => {
                  inputs.current.roomCode = element;
                }}
                className="code-input"
                value={roomCode}
                onChange={(event) => change("roomCode", event.target.value)}
                onFocus={(event) => selectAll(event.currentTarget)}
                autoCapitalize="characters"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="go"
                aria-invalid={error?.field === "roomCode"}
              />
              {note("roomCode", "영문 4자리")}
            </label>
            <label className="field">
              <span className="field-label">비밀번호</span>
              <input
                ref={(element) => {
                  inputs.current.password = element;
                }}
                className="code-input"
                value={password}
                onChange={(event) => change("password", event.target.value)}
                onFocus={(event) => selectAll(event.currentTarget)}
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                enterKeyHint="go"
                aria-invalid={error?.field === "password"}
              />
              {note("password", "숫자 4자리")}
            </label>
          </div>
        </form>
        <button type="button" className="text-btn" onClick={() => setGuideOpen(true)}>
          처음이라면 · 게임 설명 보기
        </button>
      </Screen>
      <button type="button" className="chip-btn corner-btn" onClick={() => setHistoryOpen(true)}>
        기록 보기
      </button>
      {guideOpen && <GameGuide onClose={() => setGuideOpen(false)} />}
      {historyOpen && (
        <HistoryDialog api={api} initialNickname={nickname.trim()} onClose={() => setHistoryOpen(false)} />
      )}
    </>
  );
}

export default EntryScreen;
