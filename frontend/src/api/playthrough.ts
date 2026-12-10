import { MIN_PLAYERS, isPickStep } from "@mafia/shared/rules";
import type { PlayerView } from "@mafia/shared/view";
import type { GameApi } from "./gameApi";

// 테스트용: 주어진 사람들이 GameApi만으로 한 판을 끝까지 진행한다.
// 목업(나 한 명 + 봇)과 서버(사람 여럿)에 같은 코드를 돌려, 두 쪽이 똑같이 동작하는지 본다.

type PlaythroughOptions = {
  rng: () => number;
  // 할 일이 없을 때 기다린다 (가짜 타이머를 넘기거나 실제로 잠깐 쉰다)
  idle: () => Promise<void>;
  maxSteps?: number;
};

const HOST_PHASES = ["morning", "discussion", "defense", "execution"];

// 지금 이 사람이 해야 할 행동. 없으면 null.
function nextMove(api: GameApi, view: PlayerView, rng: () => number): (() => Promise<void>) | null {
  const { me } = view;
  const pick = (ids: string[]) => ids[Math.floor(rng() * ids.length)];
  const myTurn = view.requiredIds.includes(me.id) && !view.submittedIds.includes(me.id);

  switch (view.phase) {
    case "lobby": {
      if (!me.isHost) return me.ready ? null : () => api.setReady(true);
      const everyoneReady = view.players.every((player) => player.isHost || player.ready);
      return everyoneReady && view.players.length >= MIN_PLAYERS ? () => api.startGame() : null;
    }
    case "roleReveal":
      return myTurn ? () => api.confirmRole() : null;
    case "night":
      return myTurn && view.night.step && isPickStep(view.night.step)
        ? () => api.submitNightAction(pick(view.night.targetIds))
        : null;
    case "vote":
      return myTurn
        ? () => api.submitVote(pick(view.vote.candidateIds.filter((id) => id !== me.id)))
        : null;
    case "judgment":
      return myTurn ? () => api.submitJudgment(rng() < 0.5) : null;
    default:
      return HOST_PHASES.includes(view.phase) && me.isHost ? () => api.advancePhase() : null;
  }
}

export async function playUntilGameOver(
  apis: GameApi[],
  { rng, idle, maxSteps = 20000 }: PlaythroughOptions,
): Promise<PlayerView> {
  // 거절만 있고 진전이 없는 회차가 이만큼 이어지면 멈춘 것으로 본다
  let stalled = 0;
  for (let step = 0; step < maxSteps; step++) {
    const first = apis[0].getView();
    if (first.phase === "gameOver") return first;

    let acted = false;
    let lastError: unknown = null;
    for (const api of apis) {
      // 앞사람의 행동으로 상태가 바뀌었을 수 있어 매번 새로 읽는다
      const move = nextMove(api, api.getView(), rng);
      if (!move) continue;
      try {
        await move();
        acted = true;
      } catch (error) {
        // 서버에서는 다른 사람의 변경이 아직 안 도착한 화면으로 행동해 거절될 수 있다
        lastError = error;
      }
    }
    if (acted) stalled = 0;
    else if (lastError && ++stalled > 200) throw lastError;
    if (!acted) await idle();
  }
  throw new Error("게임이 끝나지 않았어요");
}
