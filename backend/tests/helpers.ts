import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServer } from "../../frontend/src/api/supabase/supabaseServer";
import type { RemoteEntry, SupabaseServer } from "../../frontend/src/api/supabase/supabaseServer";

// 로컬 Supabase의 주소와 키를 supabase status에서 읽는다
function localEnv(): Record<string, string> {
  const output = execFileSync("npx", ["supabase", "status", "-o", "env"], {
    cwd: new URL("..", import.meta.url).pathname,
    encoding: "utf8",
  });
  const env: Record<string, string> = {};
  for (const line of output.split("\n")) {
    const match = line.match(/^([A-Z_]+)="?([^"]*)"?$/);
    if (match) env[match[1]] = match[2];
  }
  return env;
}

const env = localEnv();
export const API_URL = env.API_URL;
export const ANON_KEY = env.ANON_KEY ?? env.PUBLISHABLE_KEY;
export const SERVICE_KEY = env.SERVICE_ROLE_KEY ?? env.SECRET_KEY;

function memoryStorage() {
  const saved = new Map<string, string>();
  return {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
    removeItem: (key: string) => void saved.delete(key),
  };
}

export type Player = {
  client: SupabaseClient;
  server: SupabaseServer;
  entry: () => RemoteEntry;
};

// 폰 한 대: 자기 로그인 저장소를 가진 Supabase 클라이언트 + 화면이 쓰는 서버 연결 코드
export async function newPlayer(): Promise<Player> {
  const storage = memoryStorage();
  const client = createClient(API_URL, ANON_KEY, {
    auth: { storage, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const server = createSupabaseServer({ client, storage });
  while (server.isRestoring()) await sleep(10);
  return {
    client,
    server,
    entry: () => {
      const entry = server.getEntry();
      if (!entry) throw new Error("방에 들어가 있지 않아요");
      return entry;
    },
  };
}

export function adminClient() {
  return createClient(API_URL, SERVICE_KEY, { auth: { persistSession: false } });
}

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// 테스트끼리 겹치지 않게 무작위 입장 코드를 쓴다
export function randomCode(): string {
  return Array.from({ length: 4 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join("");
}

// 조건이 맞을 때까지 기다린다 (Realtime으로 오는 변경을 기다릴 때)
export async function until(check: () => boolean, timeoutMs = 10_000) {
  const end = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() > end) throw new Error("기다리던 변경이 오지 않았어요");
    await sleep(25);
  }
}

export async function dispose(players: Player[]) {
  for (const player of players) {
    player.server.dispose();
    await player.client.removeAllChannels();
  }
}
