import type { RoomApi } from "./gameApi";
import type { MockEntry } from "./mockServer";
import type { RemoteEntry } from "./supabase/supabaseServer";

// 화면이 보는 서버의 모양. 목업 서버와 Supabase 서버가 둘 다 이 모양이다.
export type Backend = {
  api: RoomApi;
  subscribe: (listener: () => void) => () => void;
  // 들어가 있는 방. 목업이면 봇이 도는 방(room), 서버면 GameApi(game)가 들어 있다.
  getEntry: () => MockEntry | RemoteEntry | null;
  isRestoring: () => boolean;
};

// Supabase 주소와 공개 키가 있으면 진짜 서버에, 없으면 브라우저 안의 목업에 붙는다
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isMock = !url || !anonKey;

// 개발용: 주소에 ?as=2 처럼 붙이면 같은 브라우저의 탭마다 다른 사람으로 들어간다
const as = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("as");
const suffix = as ? `-${as}` : "";

function storageOrNull(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

// 서버 연결 코드(Supabase 라이브러리)와 목업 코드는 첫 화면 파일과 따로 받는다.
// 첫 화면이 먼저 그려지고, 그동안 쓸 쪽 하나만 내려받는다.
async function load(): Promise<Backend> {
  if (!url || !anonKey) return (await import("./mock")).mockServer;
  const [{ createClient }, { createSupabaseServer }] = await Promise.all([
    import("@supabase/supabase-js"),
    import("./supabase/supabaseServer"),
  ]);
  return createSupabaseServer({
    client: createClient(url, anonKey, {
      auth: { storageKey: `mafia-auth${suffix}`, persistSession: true },
    }),
    storage: storageOrNull(),
    storageSuffix: suffix,
  });
}

const loading = load();
let loaded: Backend | null = null;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

void loading.then((backend) => {
  loaded = backend;
  backend.subscribe(notify);
  notify();
});

// 들어가 있던 방이 있으면 서버 코드를 받을 때까지 "방을 확인하는 중" 화면을 보여 준다.
// 없으면 입장 화면을 바로 보여 주고, 입장 버튼을 누를 때 서버 코드를 기다린다.
function mayRestore(): boolean {
  if (isMock) return true;
  try {
    return storageOrNull()?.getItem(`mafia-session${suffix}`) != null;
  } catch {
    return false;
  }
}

const restoringAtStart = mayRestore();

export const server: Backend = {
  api: {
    createRoom: async (input) => (await loading).api.createRoom(input),
    joinRoom: async (input) => (await loading).api.joinRoom(input),
    recentGames: async (nickname) => (await loading).api.recentGames(nickname),
  },
  subscribe(listener) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  getEntry: () => loaded?.getEntry() ?? null,
  isRestoring: () => (loaded ? loaded.isRestoring() : restoringAtStart),
};
