export type Role = "mafia" | "doctor" | "police" | "citizen";
export type Team = "mafia" | "citizen";

export type Phase =
  | "lobby"
  | "roleReveal"
  | "night"
  | "morning"
  | "discussion"
  | "vote"
  | "defense"
  | "judgment"
  | "execution"
  | "gameOver";

export type Settings = {
  // null이면 인원수에 맞춰 자동으로 정한다
  mafiaCount: number | null;
  discussionSeconds: number;
  defenseSeconds: number;
  // 밤에는 누를 수 없는 생각 시간을 두 번 준다. 선택은 모두 누를 때까지 기다린다.
  nightThinkSeconds: number;
  revealRoleOnDeath: boolean;
  judgmentVote: boolean;
  openVote: boolean;
  // 낮 투표에서 기권할 수 있는지
  allowAbstain: boolean;
  startWithDay: boolean;
};

export type Player = {
  id: string;
  name: string;
  isHost: boolean;
  alive: boolean;
  role: Role | null;
};

export type Investigation = {
  day: number;
  policeId: string;
  targetId: string;
  isMafia: boolean;
};

// 밤은 생각(누를 수 없음) → 선택을 두 번 되풀이한다
export type NightStep = "think1" | "pick1" | "think2" | "pick2";

export type NightState = {
  step: NightStep;
  // 플레이어 id → 그 사람 화면에 보이는 버튼 순서. 사람마다 다르게 섞는다.
  layouts: Record<string, string[]>;
  // 플레이어 id → 고른 사람 id
  firstPicks: Record<string, string>;
  secondPicks: Record<string, string>;
  armed: Record<string, string>;
  // 2차에 켜지는 하얀불. 마피아에게는 동료의 1차 선택이고, 나머지에게는 뜻 없는 무작위 버튼이다.
  whiteLights: Record<string, string>;
};

export type NightResult = {
  killedId: string | null;
  saved: boolean;
  // 마피아가 노린 사람. 의사가 살렸어도 남는다.
  targetId: string | null;
  // 플레이어 id → 최종 선택
  picks: Record<string, string>;
};

// ballots: 투표한 사람 id → 지목한 사람 id
export type VoteTally = {
  round: number;
  ballots: Record<string, string>;
};

export type ExecutionResult = {
  // tie: 동점인 사람들에게만 표가 몰려 아무도 죽지 않음
  outcome: "executed" | "spared" | "tie";
  playerId: string | null;
  judgments: Record<string, boolean>;
};

// 투표 기록 한 줄. 일반 투표(재투표 포함)와 찬반 투표를 날짜 순서대로 쌓는다.
export type VoteLogEntry =
  | { kind: "vote"; day: number; round: number; ballots: Record<string, string> }
  | { kind: "judgment"; day: number; accusedId: string; judgments: Record<string, boolean> };

export type GameState = {
  roomCode: string;
  phase: Phase;
  day: number;
  settings: Settings;
  players: Player[];
  // 대기실에서 준비완료를 누른 사람. 방장은 시작 버튼을 누르므로 들어가지 않는다.
  ready: string[];
  roleConfirmed: string[];
  // 대표 마피아를 맡는 순서. 살아 있는 사람 중 맨 앞이 대표다.
  mafiaOrder: string[];
  night: NightState | null;
  investigations: Investigation[];
  lastNight: NightResult | null;
  // 지난 밤들의 결과. 밤마다 하나씩 쌓여 각자의 "내 밤 기록"이 된다.
  nightHistory: (NightResult & { day: number })[];
  // 투표 기록. 투표 내역 공개 설정일 때만 화면에 보여 준다.
  voteLog: VoteLogEntry[];
  dayHistory: (ExecutionResult & { day: number })[];
  voteRound: number;
  voteCandidates: string[];
  votes: Record<string, string>;
  lastTally: VoteTally | null;
  accusedId: string | null;
  judgments: Record<string, boolean>;
  lastExecution: ExecutionResult | null;
  phaseEndsAt: number | null;
  winner: Team | null;
};

// 0 이상 1 미만의 난수를 돌려준다. 테스트에서는 고정된 값을 넣는다.
export type Rng = () => number;
