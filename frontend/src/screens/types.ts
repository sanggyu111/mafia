import type { GameApi } from "../api/gameApi";
import type { PlayerView } from "@mafia/shared/view";

// 친구를 부를 때 알려 줄 정보. 비밀번호는 서버가 내려 주지 않고, 내가 입장할 때 입력한 값을 쓴다.
export type Invite = {
  roomCode: string;
  password: string;
};

export type GameScreenProps = {
  view: PlayerView;
  api: GameApi;
  invite: Invite;
};
