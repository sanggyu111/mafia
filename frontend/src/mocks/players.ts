export type MockPlayer = {
  id: string;
  name: string;
};

export const mockHost: MockPlayer = { id: "p1", name: "유진" };

export const mockFriends: MockPlayer[] = [
  { id: "p2", name: "지훈" },
  { id: "p3", name: "서연" },
  { id: "p4", name: "민준" },
  { id: "p5", name: "하은" },
  { id: "p6", name: "도윤" },
  { id: "p7", name: "수아" },
  { id: "p8", name: "예준" },
  { id: "p9", name: "지우" },
  { id: "p10", name: "현우" },
];

// 처음 열었을 때 방에 들어와 있는 친구 수 (방장 포함 6명)
export const INITIAL_FRIEND_COUNT = 5;
