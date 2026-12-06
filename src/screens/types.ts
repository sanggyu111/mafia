import type { GameApi } from "../api/gameApi";
import type { PlayerView } from "../game/view";

export type GameScreenProps = {
  view: PlayerView;
  api: GameApi;
};
