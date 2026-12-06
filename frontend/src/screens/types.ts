import type { GameApi } from "../api/gameApi";
import type { PlayerView } from "@mafia/shared/view";

export type GameScreenProps = {
  view: PlayerView;
  api: GameApi;
};
