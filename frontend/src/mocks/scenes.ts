import * as engine from "@mafia/shared/engine";
import type { GameState, Role, VoteLogEntry } from "@mafia/shared/types";
import { mockFriends } from "./players";

// 연출만 따로 보는 장면. 주소 끝에 ?scene=shot 처럼 붙이거나 목업 막대에서 고른다.
export const SCENES = {
  shot: "아침 · 총에 맞음",
  saved: "아침 · 의사가 막음",
  burn: "처형 · 불에 탐",
  spared: "처형 · 살아남음",
  tie: "처형 · 동점",
  citizen: "게임 끝 · 시민 승리",
  mafia: "게임 끝 · 마피아 승리",
} as const;

export type SceneName = keyof typeof SCENES;

export function isSceneName(name: string | null): name is SceneName {
  return name !== null && name in SCENES;
}

const ROLES: Role[] = ["citizen", "mafia", "doctor", "police", "mafia", "citizen"];

// 나와 친구 5명이 둘째 날을 맞은 게임에서, 고른 장면의 결과만 채워 넣는다
export function sceneState(name: SceneName, me: { id: string; name: string }): GameState {
  let state = engine.createGame("DEMO", me);
  for (const friend of mockFriends.slice(0, 5)) state = engine.addPlayer(state, friend);
  const ids = state.players.map((player) => player.id);
  const [, mafiaId, , , , victimId] = ids;
  // 첫날 밤은 의사가 막았고, 첫날 낮에는 표가 갈렸다는 기록을 깔아 둔다 (투표 내역 공개 켬)
  const firstNight = {
    day: 1,
    killedId: null,
    saved: true,
    targetId: ids[3],
    picks: { [ids[0]]: ids[3], [mafiaId]: ids[3], [ids[2]]: ids[3], [ids[3]]: mafiaId, [ids[4]]: ids[3], [victimId]: ids[2] },
  };
  const firstVote: VoteLogEntry = {
    kind: "vote",
    day: 1,
    round: 1,
    ballots: { [ids[0]]: ids[4], [mafiaId]: ids[0], [ids[2]]: ids[4], [ids[3]]: ids[1], [ids[4]]: ids[0], [victimId]: ids[4] },
  };
  state = {
    ...state,
    day: 2,
    settings: { ...state.settings, openVote: true },
    players: state.players.map((player, index) => ({ ...player, role: ROLES[index] })),
    nightHistory: [firstNight],
    voteLog: [firstVote],
  };
  const kill = (id: string) => ({
    ...state,
    players: state.players.map((player) => (player.id === id ? { ...player, alive: false } : player)),
  });
  const tally = (counts: Record<string, string[]>) => ({
    round: 1,
    ballots: Object.fromEntries(
      Object.entries(counts).flatMap(([target, voters]) => voters.map((voter) => [voter, target])),
    ),
  });

  switch (name) {
    case "shot": {
      const lastNight = { killedId: victimId, saved: false, targetId: victimId, picks: { [ids[0]]: victimId, [mafiaId]: victimId } };
      return {
        ...kill(victimId),
        phase: "morning",
        lastNight,
        nightHistory: [firstNight, { ...lastNight, day: 2 }],
      };
    }
    case "saved":
      return {
        ...state,
        phase: "morning",
        lastNight: { killedId: null, saved: true, targetId: victimId, picks: {} },
      };
    case "burn":
      return {
        ...kill(mafiaId),
        phase: "execution",
        lastTally: tally({ [mafiaId]: [ids[0], ids[2], ids[3], ids[5]], [ids[0]]: [ids[1]] }),
        lastExecution: { outcome: "executed", playerId: mafiaId, judgments: {} },
      };
    case "spared":
      return {
        ...state,
        phase: "execution",
        lastTally: tally({ [ids[3]]: [ids[0], ids[1], ids[4]], [ids[1]]: [ids[2]] }),
        lastExecution: {
          outcome: "spared",
          playerId: ids[3],
          judgments: { [ids[0]]: true, [ids[1]]: false, [ids[2]]: false, [ids[4]]: true, [ids[5]]: false },
        },
      };
    case "tie":
      return {
        ...state,
        phase: "execution",
        lastTally: tally({ [ids[2]]: [ids[0], ids[1], ids[4]], [ids[4]]: [ids[2], ids[3], ids[5]] }),
        lastExecution: { outcome: "tie", playerId: null, judgments: {} },
      };
    // 시민 승리는 낮 처형으로, 마피아 승리는 밤에 죽어서 끝난 모습이다 (끝나기 직전 결과 → 암전 → 승리 알림)
    case "citizen":
      return {
        ...kill(mafiaId),
        phase: "gameOver",
        winner: "citizen",
        lastTally: tally({ [mafiaId]: [ids[0], ids[2], ids[3], ids[5]], [ids[0]]: [ids[1]] }),
        lastExecution: { outcome: "executed", playerId: mafiaId, judgments: {} },
      };
    case "mafia": {
      const lastNight = { killedId: victimId, saved: false, targetId: victimId, picks: { [mafiaId]: victimId } };
      return {
        ...kill(victimId),
        phase: "gameOver",
        winner: "mafia",
        lastNight,
        nightHistory: [firstNight, { ...lastNight, day: 2 }],
      };
    }
  }
}
