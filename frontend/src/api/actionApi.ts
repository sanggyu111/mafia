import type { GameAction } from "@mafia/shared/actions";
import type { PlayerView } from "@mafia/shared/view";
import type { GameApi } from "./gameApi";

type ActionApiBase = {
  subscribe: GameApi["subscribe"];
  getView: () => PlayerView;
  // 행동 하나를 서버(또는 목업)로 보낸다. 규칙에 어긋나면 실패로 돌려준다.
  send: (action: GameAction) => Promise<void>;
};

// 행동을 보내는 함수 하나로 화면이 쓰는 GameApi를 만든다. 목업과 Supabase가 같이 쓴다.
export function gameApiFrom({ subscribe, getView, send }: ActionApiBase): GameApi {
  return {
    subscribe,
    getView,
    updateSettings: (patch) => send({ type: "updateSettings", patch }),
    kickPlayer: (playerId) => send({ type: "kickPlayer", playerId }),
    setReady: (ready) => send({ type: "setReady", ready }),
    leaveRoom: () => send({ type: "leaveRoom" }),
    startGame: () => send({ type: "startGame" }),
    confirmRole: () => send({ type: "confirmRole" }),
    submitNightAction: (targetId) => send({ type: "submitNightAction", targetId }),
    armNightAction: (targetId) => send({ type: "armNightAction", targetId }),
    advancePhase: () => send({ type: "advancePhase" }),
    submitVote: (targetId) => send({ type: "submitVote", targetId }),
    submitJudgment: (execute) => send({ type: "submitJudgment", execute }),
    playAgain: () => send({ type: "playAgain" }),
    hostSkip: () => send({ type: "hostSkip" }),
  };
}
