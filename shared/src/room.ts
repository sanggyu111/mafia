// 방에 들어올 때 쓰는 입장 코드·비밀번호·닉네임의 형식. 화면과 서버가 같은 규칙으로 검사한다.

export const ROOM_CODE_LENGTH = 4;
export const PASSWORD_LENGTH = 4;
// 결과 연출의 이름판·투표 기록 그림에 들어가도록 짧게 둔다
export const NICKNAME_MAX_LENGTH = 5;

export const DEFAULT_ROOM_CODE = "ABCD";
export const DEFAULT_PASSWORD = "1234";

export type EntryField = "nickname" | "roomCode" | "password";

export type EntryInput = {
  nickname: string;
  roomCode: string;
  password: string;
};

// 입장 정보가 잘못되었을 때 던진다. field는 화면에서 어느 칸 아래에 알려 줄지 정한다.
export class EntryError extends Error {
  field: EntryField;

  constructor(field: EntryField, message: string) {
    super(message);
    this.field = field;
  }
}

// 입력하는 대로 형식에 맞게 다듬는다. 소문자는 대문자로 바꾸고 영문자가 아닌 글자는 버린다.
export function normalizeRoomCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z]/g, "").slice(0, ROOM_CODE_LENGTH);
}

export function normalizePassword(input: string): string {
  return input.replace(/[^0-9]/g, "").slice(0, PASSWORD_LENGTH);
}

export function isValidRoomCode(code: string): boolean {
  return new RegExp(`^[A-Z]{${ROOM_CODE_LENGTH}}$`).test(code);
}

export function isValidPassword(password: string): boolean {
  return new RegExp(`^[0-9]{${PASSWORD_LENGTH}}$`).test(password);
}

// 닉네임의 문제를 알려 준다. 문제가 없으면 null.
export function nicknameProblem(nickname: string): string | null {
  const trimmed = nickname.trim();
  if (!trimmed) return "닉네임을 입력해 주세요.";
  if ([...trimmed].length > NICKNAME_MAX_LENGTH) {
    return `닉네임은 ${NICKNAME_MAX_LENGTH}글자까지 쓸 수 있어요.`;
  }
  return null;
}

// 입장 정보에서 처음 찾은 문제를 돌려준다. 문제가 없으면 null.
export function entryProblem(input: EntryInput): EntryError | null {
  const nickname = nicknameProblem(input.nickname);
  if (nickname) return new EntryError("nickname", nickname);
  if (!isValidRoomCode(input.roomCode)) {
    return new EntryError("roomCode", `입장 코드는 영문 ${ROOM_CODE_LENGTH}자리예요.`);
  }
  if (!isValidPassword(input.password)) {
    return new EntryError("password", `비밀번호는 숫자 ${PASSWORD_LENGTH}자리예요.`);
  }
  return null;
}
