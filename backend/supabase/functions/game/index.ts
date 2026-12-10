// 마피아 게임 서버 함수. 폰의 요청 하나를 받아 규칙(shared)대로 처리하고 저장한다.
//   createRoom  방 만들기        { nickname, roomCode, password }
//   joinRoom    방 들어가기      { nickname, roomCode, password }
//   play        게임 행동 하나   { roomCode, move: GameAction }
// 응답: { ok: true, view, serverNow } | { ok: false, message, field? }

import { createClient } from "npm:@supabase/supabase-js@2";
import { applyAction, parseAction } from "../_shared/game/actions.ts";
import * as engine from "../_shared/game/engine.ts";
import { toGameRecord } from "../_shared/game/record.ts";
import { GameError } from "../_shared/game/engine.ts";
import { EntryError, entryProblem } from "../_shared/game/room.ts";
import type { EntryInput } from "../_shared/game/room.ts";
import type { GameState } from "../_shared/game/types.ts";
import { toPlayerView } from "../_shared/game/view.ts";
import type { PlayerView } from "../_shared/game/view.ts";
import { hashPassword, verifyPassword } from "./password.ts";

// 다른 요청과 겹쳐 저장이 거절되면 다시 시도하는 횟수와, 다시 하기 전에 쉬는 시간(무작위로 흩음)
const SAVE_ATTEMPTS = 10;
const RETRY_JITTER_MS = [10, 50];

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// 서버 함수만 쓰는 비밀 키. 예전 방식(SERVICE_ROLE_KEY)이 꺼진 프로젝트에서는 새 방식(SECRET_KEYS)을 쓴다.
function secretKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}") as Record<string, string>;
  const first = Object.values(keys)[0];
  if (!first) throw new Error("서버 비밀 키가 없어요.");
  return first;
}

const admin = createClient(Deno.env.get("SUPABASE_URL")!, secretKey(), {
  auth: { persistSession: false, autoRefreshToken: false },
});

// 방이 없어졌거나 끝난 방. 폰은 첫 화면으로 돌아가야 한다.
class RoomGone extends Error {}

class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

// 플레이어 id는 요청 내용이 아니라 로그인 토큰에서 꺼낸다. 남인 척 행동할 수 없다.
async function userIdOf(req: Request): Promise<string> {
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) throw new HttpError(401, "로그인이 필요해요.");
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "로그인이 필요해요.");
  return data.user.id;
}

function entryInput(body: Record<string, unknown>): EntryInput {
  const input = {
    nickname: typeof body.nickname === "string" ? body.nickname.trim() : "",
    roomCode: typeof body.roomCode === "string" ? body.roomCode : "",
    password: typeof body.password === "string" ? body.password : "",
  };
  const problem = entryProblem(input);
  if (problem) throw problem;
  return input;
}

// abandoned: 아무도 없어 끝난 방인지 (DB의 abandoned() 계산 칸. 대기실 3분, 게임 중 30분, 게임 끝 10분)
type RoomRow = { state: GameState; version: number; abandoned: boolean; password_hash: string };

async function readRoom(code: string): Promise<RoomRow | null> {
  const { data, error } = await admin
    .from("rooms")
    .select("state, version, abandoned, password_hash")
    .eq("code", code)
    .maybeSingle();
  if (error) throw error;
  return data as RoomRow | null;
}

function isExpired(room: RoomRow): boolean {
  return room.abandoned;
}

// 방에 있는 사람마다 화면 데이터를 만든다. 빠진 사람(내보내짐·나감)은 null을 보내 첫 화면으로 돌려보낸다.
function viewsFor(before: GameState | null, after: GameState) {
  const views: { playerId: string; view: PlayerView | null }[] = after.players.map((player) => ({
    playerId: player.id,
    view: toPlayerView(after, player.id),
  }));
  for (const player of before?.players ?? []) {
    if (!after.players.some((current) => current.id === player.id)) {
      views.push({ playerId: player.id, view: null });
    }
  }
  return views;
}

async function save(code: string, version: number, before: GameState | null, after: GameState) {
  const { data, error } = await admin.rpc("save_room", {
    p_code: code,
    p_expected_version: version,
    p_state: after,
    p_views: viewsFor(before, after),
  });
  if (error) throw error;
  return data === true;
}

type Saved = { state: GameState; version: number };

// 방 상태를 읽어 바꾸고 저장한다. 그새 다른 요청이 먼저 저장했으면 다시 읽어서 다시 한다.
async function mutate(code: string, change: (state: GameState) => GameState): Promise<Saved> {
  for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt++) {
    if (attempt > 0) {
      const [min, max] = RETRY_JITTER_MS;
      await new Promise((resolve) => setTimeout(resolve, min + Math.random() * (max - min)));
    }
    const room = await readRoom(code);
    if (!room || isExpired(room)) throw new RoomGone();
    const next = change(room.state);
    // 바뀐 것이 없으면 (예: 아직 끝나지 않은 시간 확인) 저장하지 않는다
    if (next === room.state) return { state: next, version: room.version };
    if (await save(code, room.version, room.state, next)) return { state: next, version: room.version + 1 };
  }
  throw new GameError("다른 사람의 요청과 겹쳤어요. 다시 눌러 주세요.");
}

// 부른 사람의 새 화면 데이터를 바로 돌려준다. version으로 폰이 실시간 알림과 비교해 더 새것만 쓴다.
function success({ state, version }: Saved, userId: string): Response {
  const inRoom = state.players.some((player) => player.id === userId);
  return reply({
    ok: true,
    view: inRoom ? toPlayerView(state, userId) : null,
    version,
    serverNow: Date.now(),
  });
}

async function createRoom(userId: string, body: Record<string, unknown>): Promise<Response> {
  const { nickname, roomCode, password } = entryInput(body);
  const state = engine.createGame(roomCode, { id: userId, name: nickname });
  // 끝난 같은 코드의 방 지우기, 방 넣기, 방장 화면 데이터 넣기를 DB 함수 하나가 한 번에 한다
  const { data: created, error } = await admin.rpc("create_room", {
    p_code: roomCode,
    p_password_hash: await hashPassword(password),
    p_state: state,
    p_views: viewsFor(null, state),
  });
  if (error) throw error;
  if (created !== true) {
    throw new EntryError("roomCode", "이미 있는 입장 코드예요. 다른 코드를 써 주세요.");
  }
  return success({ state, version: 1 }, userId);
}

async function joinRoom(userId: string, body: Record<string, unknown>): Promise<Response> {
  const { nickname, roomCode, password } = entryInput(body);
  const found = await readRoom(roomCode);
  // 아무도 없는 방은 끝난 방이다 (마지막 사람이 나간 직후). 들어가면 방장이 없는 방이 된다.
  if (!found || isExpired(found) || found.state.players.length === 0) {
    throw new EntryError("roomCode", "그런 방이 없어요. 입장 코드를 확인해 주세요.");
  }
  // 이미 이 방에 있는 사람(폰이 잠겼다 돌아왔거나 저장소가 지워진 친구)은 잠금 계산을 건너뛴다.
  // 그래야 누가 일부러 틀려서 방을 잠가도 이미 들어온 친구는 다시 들어올 수 있다.
  const isMember = found.state.players.some((player) => player.id === userId);
  if (isMember) {
    if (!(await verifyPassword(password, found.password_hash))) {
      throw new EntryError("password", "비밀번호가 맞지 않아요.");
    }
  } else {
    // 시도를 먼저 기록한다. 동시에 몰아 보내거나 계정을 바꿔도 틀린 횟수를 못 속인다.
    const { data: attemptId, error: attemptError } = await admin.rpc("begin_join_attempt", {
      p_code: roomCode,
      p_player: userId,
    });
    if (attemptError) throw attemptError;
    if (attemptId === null) {
      throw new EntryError("password", "비밀번호를 여러 번 틀렸어요. 10분 뒤에 다시 해 주세요.");
    }
    // 비밀번호가 실제로 틀렸을 때만 기록을 남긴다. 서버 오류로 실패한 시도는 틀린 횟수에 넣지 않는다.
    let wrong = false;
    try {
      wrong = !(await verifyPassword(password, found.password_hash));
    } finally {
      if (!wrong) await admin.from("join_failures").delete().eq("id", attemptId);
    }
    if (wrong) throw new EntryError("password", "비밀번호가 맞지 않아요.");
  }

  let saved: Saved;
  try {
    saved = await mutate(roomCode, (current) => {
      // 이미 들어와 있는 사람은 그대로 돌려보낸다 (폰을 바꿨거나 기억이 지워졌을 때)
      if (current.players.some((player) => player.id === userId)) return current;
      if (current.players.length === 0) throw new RoomGone();
      if (current.phase !== "lobby") {
        throw new EntryError("roomCode", "이미 게임이 시작된 방이에요.");
      }
      try {
        return engine.addPlayer(current, { id: userId, name: nickname });
      } catch (error) {
        const message = error instanceof Error ? error.message : "들어갈 수 없어요.";
        throw new EntryError(message.includes("닉네임") ? "nickname" : "roomCode", message);
      }
    });
  } catch (error) {
    if (error instanceof RoomGone) {
      throw new EntryError("roomCode", "그런 방이 없어요. 입장 코드를 확인해 주세요.");
    }
    throw error;
  }
  return success(saved, userId);
}

async function play(userId: string, body: Record<string, unknown>): Promise<Response> {
  const roomCode = typeof body.roomCode === "string" ? body.roomCode : "";
  const action = parseAction(body.move);
  let saved: Saved;
  let finished = false;
  try {
    saved = await mutate(roomCode, (current) => {
      if (!current.players.some((player) => player.id === userId)) {
        throw new GameError("방에 없는 플레이어예요.");
      }
      const next = applyAction(current, userId, action, Date.now(), Math.random);
      finished = current.phase !== "gameOver" && next.phase === "gameOver";
      return next;
    });
  } catch (error) {
    // 방이 없어졌으면 "이 방에 더는 없음"으로 답해 폰이 첫 화면으로 돌아가게 한다
    if (error instanceof RoomGone) {
      return reply({ ok: true, view: null, version: 0, serverNow: Date.now() });
    }
    throw error;
  }
  // 마지막 사람이 나가면 방을 지운다. 그새 누가 들어왔으면(버전이 바뀌었으면) 지우지 않는다.
  if (saved.state.players.length === 0) {
    await admin.from("rooms").delete().eq("code", roomCode).eq("version", saved.version);
  }
  if (finished) await saveRecord(saved.state);
  return success(saved, userId);
}

async function saveRecord(state: GameState) {
  const record = toGameRecord(state);
  if (!record) return;
  const { error } = await admin.rpc("save_game_record", { p_room_code: state.roomCode, p_record: record });
  if (error) console.error(error);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return reply({ ok: false, message: "POST만 받아요." }, 405);
  try {
    const userId = await userIdOf(req);
    const body = await req.json().catch(() => null);
    if (typeof body !== "object" || body === null) throw new GameError("잘못된 요청이에요.");
    switch ((body as Record<string, unknown>).action) {
      case "createRoom":
        return await createRoom(userId, body);
      case "joinRoom":
        return await joinRoom(userId, body);
      case "play":
        return await play(userId, body);
      // 첫 화면이 서버 함수를 미리 깨울 때 보낸다. 아무것도 바꾸지 않는다.
      case "ping":
        return reply({ ok: true, view: null, version: 0, serverNow: Date.now() });
      default:
        throw new GameError("잘못된 요청이에요.");
    }
  } catch (error) {
    if (error instanceof EntryError) {
      return reply({ ok: false, message: error.message, field: error.field });
    }
    if (error instanceof GameError) return reply({ ok: false, message: error.message });
    if (error instanceof HttpError) return reply({ ok: false, message: error.message }, error.status);
    console.error(error);
    return reply({ ok: false, message: "서버에 문제가 생겼어요. 잠시 뒤 다시 해 주세요." }, 500);
  }
});
