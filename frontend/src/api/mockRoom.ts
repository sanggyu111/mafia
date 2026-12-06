import { createMockRoom } from "./mockGameApi";

// 앱 전체가 함께 쓰는 목업 방. 새로고침해도 이어지도록 sessionStorage에 저장한다.
export const mockRoom = createMockRoom({
  storage: typeof sessionStorage === "undefined" ? null : sessionStorage,
});
