import { describe, expect, it } from "vitest";
import {
  DEFAULT_PASSWORD,
  DEFAULT_ROOM_CODE,
  entryProblem,
  isValidPassword,
  isValidRoomCode,
  normalizePassword,
  normalizeRoomCode,
} from "./room.ts";

describe("입장 정보", () => {
  it("입장 코드는 입력하는 대로 영문 대문자 4자리로 다듬는다", () => {
    expect(normalizeRoomCode("ab")).toBe("AB");
    expect(normalizeRoomCode("a1b-c 한d e")).toBe("ABCD");
    expect(normalizeRoomCode("abcdef")).toBe("ABCD");
  });

  it("비밀번호는 입력하는 대로 숫자 4자리로 다듬는다", () => {
    expect(normalizePassword("12a3")).toBe("123");
    expect(normalizePassword("1 2-3 4 5")).toBe("1234");
  });

  it("기본값은 형식에 맞는다", () => {
    expect(isValidRoomCode(DEFAULT_ROOM_CODE)).toBe(true);
    expect(isValidPassword(DEFAULT_PASSWORD)).toBe(true);
  });

  it("4자리가 아니거나 다른 글자가 섞이면 받지 않는다", () => {
    expect(isValidRoomCode("ABC")).toBe(false);
    expect(isValidRoomCode("abcd")).toBe(false);
    expect(isValidRoomCode("AB1D")).toBe(false);
    expect(isValidPassword("123")).toBe(false);
    expect(isValidPassword("12345")).toBe(false);
  });

  it("처음 찾은 문제를 어느 칸의 문제인지와 함께 알려 준다", () => {
    const ok = { nickname: "유진", roomCode: "ABCD", password: "1234" };
    expect(entryProblem(ok)).toBeNull();
    expect(entryProblem({ ...ok, nickname: " " })?.field).toBe("nickname");
    expect(entryProblem({ ...ok, roomCode: "AB" })?.field).toBe("roomCode");
    expect(entryProblem({ ...ok, password: "12" })?.field).toBe("password");
  });
});
