// 화면이 보내는 게임 행동의 모양과, 그 행동을 규칙대로 처리하는 함수.
// 목업과 서버가 같은 applyAction()을 써서, 목업에서 되던 일이 서버에서도 똑같이 일어나게 한다.

import * as engine from "./engine.ts";
import { GameError } from "./engine.ts";
import type { GameState, Rng, Settings } from "./types.ts";

export type GameAction =
  | { type: "updateSettings"; patch: Partial<Settings> }
  | { type: "kickPlayer"; playerId: string }
  | { type: "setReady"; ready: boolean }
  | { type: "leaveRoom" }
  | { type: "startGame" }
  | { type: "confirmRole" }
  | { type: "submitNightAction"; targetId: string }
  | { type: "armNightAction"; targetId: string }
  | { type: "advancePhase" }
  | { type: "submitVote"; targetId: string }
  | { type: "submitJudgment"; execute: boolean }
  | { type: "playAgain" }
  // 방장이 안 누른 사람을 기다리지 않고 넘긴다
  | { type: "hostSkip" }
  // 밤 생각 시간이 끝났는지 확인해 달라는 요청. 누가 보내도 되고 여러 번 보내도 결과가 같다.
  | { type: "tick" };

export function applyAction(
  state: GameState,
  playerId: string,
  action: GameAction,
  now: number,
  rng: Rng,
): GameState {
  switch (action.type) {
    case "updateSettings":
      return engine.updateSettings(state, playerId, action.patch);
    case "kickPlayer":
      return engine.removePlayer(state, playerId, action.playerId);
    case "setReady":
      return engine.setReady(state, playerId, action.ready);
    case "leaveRoom":
      return engine.leaveRoom(state, playerId);
    case "startGame":
      return engine.startGame(state, playerId, rng);
    case "confirmRole":
      return engine.confirmRole(state, playerId, now, rng);
    case "submitNightAction":
      return engine.submitNightAction(state, playerId, action.targetId, now);
    case "armNightAction":
      return engine.armNightAction(state, playerId, action.targetId);
    case "advancePhase":
      return engine.advance(state, playerId, now, rng);
    case "submitVote":
      return engine.submitVote(state, playerId, action.targetId, now);
    case "submitJudgment":
      return engine.submitJudgment(state, playerId, action.execute);
    case "playAgain":
      return engine.resetToLobby(state, playerId);
    case "hostSkip":
      return engine.hostSkip(state, playerId, now, rng);
    case "tick":
      return engine.tickNight(state, now, rng);
  }
}

// 설정마다 받을 수 있는 값의 종류
const SETTING_TYPES: Record<keyof Settings, "number" | "boolean" | "count"> = {
  mafiaCount: "count",
  discussionSeconds: "number",
  defenseSeconds: "number",
  nightThinkSeconds: "number",
  revealRoleOnDeath: "boolean",
  judgmentVote: "boolean",
  openVote: "boolean",
  allowAbstain: "boolean",
  startWithDay: "boolean",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 64;
}

function parsePatch(value: unknown): Partial<Settings> {
  if (!isRecord(value)) throw new GameError("잘못된 요청이에요.");
  const patch: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    // 객체에 직접 있는 이름만 본다 (__proto__, constructor 같은 이름을 막는다)
    const kind = Object.hasOwn(SETTING_TYPES, key) ? SETTING_TYPES[key as keyof Settings] : null;
    const ok =
      kind === "boolean"
        ? typeof item === "boolean"
        : kind === "number"
          ? Number.isInteger(item)
          : kind === "count"
            ? item === null || Number.isInteger(item)
            : false;
    if (!ok) throw new GameError("잘못된 요청이에요.");
    patch[key] = item;
  }
  return patch as Partial<Settings>;
}

// 서버가 받은 요청을 GameAction으로 바꾼다. 모양이 틀리면 GameError를 던진다.
export function parseAction(input: unknown): GameAction {
  if (!isRecord(input) || typeof input.type !== "string") throw new GameError("잘못된 요청이에요.");
  switch (input.type) {
    case "updateSettings":
      return { type: "updateSettings", patch: parsePatch(input.patch) };
    case "kickPlayer":
      if (isId(input.playerId)) return { type: "kickPlayer", playerId: input.playerId };
      break;
    case "setReady":
      if (typeof input.ready === "boolean") return { type: "setReady", ready: input.ready };
      break;
    case "submitNightAction":
    case "armNightAction":
    case "submitVote":
      if (isId(input.targetId)) return { type: input.type, targetId: input.targetId };
      break;
    case "submitJudgment":
      if (typeof input.execute === "boolean") return { type: "submitJudgment", execute: input.execute };
      break;
    case "leaveRoom":
    case "startGame":
    case "confirmRole":
    case "advancePhase":
    case "playAgain":
    case "hostSkip":
    case "tick":
      return { type: input.type };
  }
  throw new GameError("잘못된 요청이에요.");
}
