import { Suspense, lazy, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { ComponentType, ReactNode } from "react";
import type { GameApi } from "./api/gameApi";
import { isMock, server } from "./api/backend";
import type { MockEntry } from "./api/mockServer";
import PhaseBanner from "./components/PhaseBanner";
import Screen from "./components/Screen";
import StepHint from "./components/StepHint";
import { useWakeLock } from "./hooks/useWakeLock";
import type { Phase } from "@mafia/shared/types";
import DefenseScreen from "./screens/DefenseScreen";
import DiscussionScreen from "./screens/DiscussionScreen";
import EntryScreen from "./screens/EntryScreen";
import ExecutionScreen from "./screens/ExecutionScreen";
import GameOverScreen from "./screens/GameOverScreen";
import JudgmentScreen from "./screens/JudgmentScreen";
import LobbyScreen from "./screens/LobbyScreen";
import MorningScreen from "./screens/MorningScreen";
import NightScreen from "./screens/NightScreen";
import RoleRevealScreen from "./screens/RoleRevealScreen";
import VoteScreen from "./screens/VoteScreen";
import type { GameScreenProps, Invite } from "./screens/types";
import "./App.css";
import "./backdrop.css";
import "./effects.css";

const SCREENS: Record<Phase, ComponentType<GameScreenProps>> = {
  lobby: LobbyScreen,
  roleReveal: RoleRevealScreen,
  night: NightScreen,
  morning: MorningScreen,
  discussion: DiscussionScreen,
  vote: VoteScreen,
  defense: DefenseScreen,
  judgment: JudgmentScreen,
  execution: ExecutionScreen,
  gameOver: GameOverScreen,
};

const NIGHT_PHASES: Phase[] = ["roleReveal", "night"];

// 목업 막대는 목업일 때만 쓰므로, 진짜 서버에 붙는 배포판에서는 내려받지 않는다
const LazyMockBar = lazy(() => import("./components/MockBar"));

function MockBar(props: Parameters<typeof LazyMockBar>[0]) {
  return (
    <Suspense fallback={null}>
      <LazyMockBar {...props} />
    </Suspense>
  );
}

// 초대 링크(?room=ABCD)로 들어오면 입장 코드를 미리 채운다
const linkedRoomCode = new URLSearchParams(window.location.search).get("room");

// 요청이 실패하면 화면 아래에 이유를 잠깐 띄우도록 API를 감싼다
function withErrorMessage(api: GameApi, onError: (message: string) => void): GameApi {
  const guard =
    <Args extends unknown[]>(request: (...args: Args) => Promise<void>) =>
    (...args: Args) =>
      request(...args).catch((error: unknown) => {
        onError(error instanceof Error ? error.message : "문제가 생겼어요.");
      });
  return {
    ...api,
    updateSettings: guard(api.updateSettings),
    kickPlayer: guard(api.kickPlayer),
    setReady: guard(api.setReady),
    leaveRoom: guard(api.leaveRoom),
    startGame: guard(api.startGame),
    confirmRole: guard(api.confirmRole),
    submitNightAction: guard(api.submitNightAction),
    armNightAction: (targetId) => api.armNightAction(targetId).catch(() => {}),
    advancePhase: guard(api.advancePhase),
    submitVote: guard(api.submitVote),
    submitJudgment: guard(api.submitJudgment),
    playAgain: guard(api.playAgain),
    // 넘기기를 두 번 누르는 사이에 모두 눌러 이미 넘어갔으면, 넘길 게 없다는 거절은 알릴 필요가 없다
    hostSkip: () => api.hostSkip().catch(() => {}),
  };
}

function App() {
  const entry = useSyncExternalStore(server.subscribe, server.getEntry);
  const restoring = useSyncExternalStore(server.subscribe, server.isRestoring);

  if (restoring) {
    return (
      <div className="app" data-time="day">
        <Screen title="마피아 게임" subtitle="들어가 있던 방을 확인하는 중…" />
      </div>
    );
  }
  if (!entry) {
    return (
      <div className="app" data-time="day">
        {isMock && <MockBar room={null} />}
        <EntryScreen api={server.api} linkedRoomCode={linkedRoomCode} />
      </div>
    );
  }
  const invite = { roomCode: entry.session.roomCode, password: entry.session.password };
  if ("room" in entry) return <MockGameRoom key={entry.session.playerId} entry={entry} />;
  return <GameRoom key={`${entry.session.roomCode}:${entry.session.playerId}`} api={entry.game} invite={invite} />;
}

// 목업: 고른 시점의 사람으로 조종하고, 목업 막대를 붙인다
function MockGameRoom({ entry }: { entry: MockEntry }) {
  const { room, session } = entry;
  const { humanId } = useSyncExternalStore(room.subscribe, room.getSnapshot);
  const invite = useMemo(
    () => ({ roomCode: session.roomCode, password: session.password }),
    [session],
  );
  return <GameRoom api={room.apiFor(humanId)} invite={invite} mockBar={<MockBar room={room} />} />;
}

type GameRoomProps = {
  api: GameApi;
  invite: Invite;
  mockBar?: ReactNode;
};

function GameRoom({ api: rawApi, invite, mockBar }: GameRoomProps) {
  const view = useSyncExternalStore(rawApi.subscribe, rawApi.getView);
  const [error, setError] = useState<string | null>(null);
  const api = useMemo(() => withErrorMessage(rawApi, setError), [rawApi]);
  useWakeLock();

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), 2500);
    return () => clearTimeout(timer);
  }, [error]);

  const CurrentScreen = SCREENS[view.phase];

  return (
    <div className="app" data-time={NIGHT_PHASES.includes(view.phase) ? "night" : "day"}>
      {mockBar}
      {/* 단계나 시점이 바뀌면 고르던 선택을 비우도록 화면을 새로 만든다 */}
      <CurrentScreen
        key={`${view.me.id}:${view.phase}:${view.day}:${view.vote.round}`}
        view={view}
        api={api}
        invite={invite}
      />
      <StepHint view={view} />
      <PhaseBanner view={view} />
      {error && (
        <p className="toast" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export default App;
