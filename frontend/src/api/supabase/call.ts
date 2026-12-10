import type { SupabaseClient } from "@supabase/supabase-js";
import type { EntryField } from "@mafia/shared/room";
import type { PlayerView } from "@mafia/shared/view";

// 서버 함수 game의 응답. backend/supabase/functions/game/index.ts와 모양이 같아야 한다.
export type GameReply =
  | { ok: true; view: PlayerView | null; version: number; serverNow: number }
  | { ok: false; message: string; field?: EntryField };

export type GameCall = (body: Record<string, unknown>) => Promise<GameReply>;

const OFFLINE = "서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.";
const SERVER_TROUBLE = "서버에 문제가 생겼어요. 잠시 뒤 다시 해 주세요.";

// 저장된 로그인을 더는 쓸 수 없을 때 (사용자가 지워졌거나, 오래돼 새로 받지도 못할 때).
// 저장된 로그인은 이미 지웠으므로, 받는 쪽은 새로 로그인하거나 첫 화면으로 돌아가면 된다.
export class AuthLostError extends Error {
  constructor() {
    super("로그인이 풀렸어요. 다시 들어와 주세요.");
  }
}

type Attempt = { reply: GameReply | null; status: number | null };

async function attempt(client: SupabaseClient, body: Record<string, unknown>): Promise<Attempt> {
  const { data, error } = await client.functions.invoke<GameReply>("game", { body });
  if (!error && data) return { reply: data, status: 200 };
  // 401·500처럼 200이 아닌 응답도 본문에 이유가 들어 있다
  const raw = (error as { context?: unknown } | null)?.context;
  const context = raw instanceof Response ? raw : null;
  const parsed: unknown = await context?.json().catch(() => null);
  const reply =
    parsed && typeof parsed === "object" && (parsed as GameReply).ok === false
      ? (parsed as GameReply)
      : null;
  return { reply, status: context?.status ?? null };
}

function settle({ reply, status }: Attempt): GameReply {
  if (reply) return reply;
  // 응답은 왔는데 이유가 없으면 서버 쪽 문제, 응답 자체가 없으면 연결 문제다
  throw new Error(status === null ? OFFLINE : SERVER_TROUBLE);
}

export function gameCaller(client: SupabaseClient): GameCall {
  return async (body) => {
    const first = await attempt(client, body);
    if (first.status !== 401) return settle(first);

    // 폰이 오래 잠들어 로그인 토큰이 만료됐을 수 있다. 새로 받아 한 번 더 보낸다.
    const { error } = await client.auth.refreshSession();
    if (!error) {
      const second = await attempt(client, body);
      if (second.status !== 401) return settle(second);
    }
    // 새로 받지도 못하면 이 기기에 저장된 로그인을 지운다
    await client.auth.signOut({ scope: "local" });
    throw new AuthLostError();
  };
}
