import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { ComponentType } from "react";
import type { GameApi } from "./api/gameApi";
import { mockRoom } from "./api/mockRoom";
import MockBar from "./components/MockBar";
import type { Phase } from "@mafia/shared/types";
import DefenseScreen from "./screens/DefenseScreen";
import DiscussionScreen from "./screens/DiscussionScreen";
import ExecutionScreen from "./screens/ExecutionScreen";
import GameOverScreen from "./screens/GameOverScreen";
import JudgmentScreen from "./screens/JudgmentScreen";
import LobbyScreen from "./screens/LobbyScreen";
import MorningScreen from "./screens/MorningScreen";
import NightScreen from "./screens/NightScreen";
import RoleRevealScreen from "./screens/RoleRevealScreen";
import VoteScreen from "./screens/VoteScreen";
import type { GameScreenProps } from "./screens/types";
import "./App.css";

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
    startGame: guard(api.startGame),
    confirmRole: guard(api.confirmRole),
    submitNightAction: guard(api.submitNightAction),
    advancePhase: guard(api.advancePhase),
    submitVote: guard(api.submitVote),
    submitJudgment: guard(api.submitJudgment),
    playAgain: guard(api.playAgain),
  };
}

function App() {
  const { humanId } = useSyncExternalStore(mockRoom.subscribe, mockRoom.getSnapshot);
  const mockApi = mockRoom.apiFor(humanId);
  const view = useSyncExternalStore(mockApi.subscribe, mockApi.getView);
  const [error, setError] = useState<string | null>(null);
  const api = useMemo(() => withErrorMessage(mockApi, setError), [mockApi]);

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), 2500);
    return () => clearTimeout(timer);
  }, [error]);

  const CurrentScreen = SCREENS[view.phase];

  return (
    <div className="app" data-time={NIGHT_PHASES.includes(view.phase) ? "night" : "day"}>
      <MockBar />
      {/* 단계나 시점이 바뀌면 고르던 선택을 비우도록 화면을 새로 만든다 */}
      <CurrentScreen
        key={`${view.me.id}:${view.phase}:${view.day}:${view.vote.round}`}
        view={view}
        api={api}
      />
      {error && (
        <p className="toast" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export default App;
