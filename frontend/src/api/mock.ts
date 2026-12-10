import { isSceneName } from "../mocks/scenes";
import { createMockServer } from "./mockServer";

// 앱 전체가 함께 쓰는 목업 서버. 새로고침해도 이어지도록 sessionStorage에 저장한다.
export const mockServer = createMockServer({
  storage: typeof sessionStorage === "undefined" ? null : sessionStorage,
});

// 주소에 ?scene=shot 처럼 장면 이름이 있으면 그 연출 화면으로 바로 연다
if (typeof window !== "undefined") {
  const scene = new URLSearchParams(window.location.search).get("scene");
  if (isSceneName(scene)) mockServer.openScene(scene);
}
