import { afterEach, describe, expect, it } from "vitest";
import { EntryError } from "@mafia/shared/room";
import { playUntilGameOver } from "../../frontend/src/api/playthrough";
import { adminClient, dispose, newPlayer, randomCode, sleep, until } from "./helpers";
import type { Player } from "./helpers";

const opened: Player[] = [];

async function player(): Promise<Player> {
  const created = await newPlayer();
  opened.push(created);
  return created;
}

afterEach(async () => {
  await dispose(opened.splice(0));
});

// 방장 한 명이 방을 만들고 친구들이 들어온 대기실
async function lobby(friendCount: number, password = "1234") {
  const roomCode = randomCode();
  const host = await player();
  await host.server.api.createRoom({ nickname: "방장", roomCode, password });
  const friends: Player[] = [];
  for (let index = 1; index <= friendCount; index++) {
    const friend = await player();
    await friend.server.api.joinRoom({ nickname: `친구${index}`, roomCode, password });
    friends.push(friend);
  }
  return { roomCode, host, friends, everyone: [host, ...friends] };
}

// 첫 화면이 미리 해 두는 익명 로그인이 끝났는지 (테스트 폰은 로그인 저장소가 메모리라 바로 읽힌다)
const signedInIds = new WeakMap<Player, string>();
function signedIn(target: Player): boolean {
  void target.client.auth.getSession().then(({ data }) => {
    if (data.session) signedInIds.set(target, data.session.user.id);
  });
  return signedInIds.has(target);
}

async function entryErrorOf(request: Promise<void>) {
  try {
    await request;
  } catch (error) {
    if (error instanceof EntryError) return { field: error.field, message: error.message };
    throw error;
  }
  throw new Error("실패해야 하는 요청이 성공했어요");
}

describe("방 만들기와 입장", () => {
  it("방장이 만들고 친구가 들어오면, 방장 화면에도 실시간으로 인원이 늘어난다", async () => {
    const { host, friends } = await lobby(2);
    await until(() => host.entry().game.getView().players.length === 3);
    expect(host.entry().game.getView().me.isHost).toBe(true);
    expect(friends[1].entry().game.getView().players.map((p) => p.name)).toEqual(["방장", "친구1", "친구2"]);
  });

  it("이미 있는 코드로는 만들 수 없고, 없는 코드·틀린 비밀번호·같은 닉네임은 그 칸의 문제로 알려 준다", async () => {
    const { roomCode } = await lobby(0, "4321");
    const other = await player();
    expect((await entryErrorOf(other.server.api.createRoom({ nickname: "나", roomCode, password: "1111" }))).field).toBe("roomCode");
    expect((await entryErrorOf(other.server.api.joinRoom({ nickname: "나", roomCode: randomCode(), password: "1111" }))).field).toBe("roomCode");
    expect((await entryErrorOf(other.server.api.joinRoom({ nickname: "나", roomCode, password: "1111" }))).field).toBe("password");
    expect((await entryErrorOf(other.server.api.joinRoom({ nickname: "방장", roomCode, password: "4321" }))).field).toBe("nickname");
  });

  it("비밀번호를 5번 틀리면 맞는 비밀번호도 잠시 받지 않는다", async () => {
    const { roomCode } = await lobby(0, "4321");
    const guesser = await player();
    for (let index = 0; index < 5; index++) {
      await entryErrorOf(guesser.server.api.joinRoom({ nickname: "나", roomCode, password: `000${index}` }));
    }
    const locked = await entryErrorOf(guesser.server.api.joinRoom({ nickname: "나", roomCode, password: "4321" }));
    expect(locked.message).toContain("여러 번 틀렸어요");
  });
});

describe("미리 준비하기", () => {
  it("첫 화면이 뜨면 입장 버튼을 누르기 전에 익명 로그인을 해 둔다", async () => {
    const early = await player();
    await until(() => signedIn(early));
    const before = (await early.client.auth.getSession()).data.session?.user.id;
    await early.server.api.createRoom({ nickname: "방장", roomCode: randomCode(), password: "1234" });
    // 미리 한 로그인을 그대로 써서, 입장할 때 계정이 새로 생기지 않는다
    expect(early.entry().session.playerId).toBe(before);
  });

  it("서버 함수를 깨우는 ping은 아무것도 바꾸지 않고 답한다", async () => {
    const early = await player();
    await until(() => signedIn(early));
    const { data } = await early.client.functions.invoke("game", { body: { action: "ping" } });
    expect(data).toMatchObject({ ok: true, view: null });
  });
});

describe("로그인이 풀렸을 때", () => {
  it("저장된 로그인의 사용자가 지워졌으면, 첫 화면에서 새로 로그인해 그대로 방을 만든다", async () => {
    const someone = await player();
    await someone.client.auth.signInAnonymously();
    const { data } = await someone.client.auth.getSession();
    await adminClient().auth.admin.deleteUser(data.session!.user.id);
    await someone.server.api.createRoom({ nickname: "다시 온 사람", roomCode: randomCode(), password: "1234" });
    expect(someone.entry().session.playerId).not.toBe(data.session!.user.id);
  });

  it("방 안에서 로그인이 풀리면 첫 화면으로 돌아간다", async () => {
    const { friends } = await lobby(1);
    await adminClient().auth.admin.deleteUser(friends[0].entry().session.playerId);
    await expect(friends[0].entry().game.setReady(true)).rejects.toThrow("로그인이 풀렸어요");
    expect(friends[0].server.getEntry()).toBeNull();
  });
});

describe("비밀번호 맞히기 막기", () => {
  it("틀린 비밀번호를 한꺼번에 몰아 보내도 5번까지만 확인한다", async () => {
    const { roomCode } = await lobby(0, "4321");
    const guesser = await player();
    // 한 번 먼저 틀려서 로그인해 둔다 (처음 요청들이 동시에 가면 각자 다른 익명 계정이 된다)
    const first = await entryErrorOf(guesser.server.api.joinRoom({ nickname: "나", roomCode, password: "0999" }));
    const guesses = Array.from({ length: 11 }, (_, index) =>
      entryErrorOf(guesser.server.api.joinRoom({ nickname: "나", roomCode, password: String(1000 + index) })),
    );
    const results = [first, ...(await Promise.all(guesses))];
    expect(results.filter((result) => result.message === "비밀번호가 맞지 않아요.")).toHaveLength(5);
  });

  it("계정을 바꿔 가며 틀려도 방 하나에 30번이 넘으면 모두 막힌다", async () => {
    const { roomCode } = await lobby(0, "4321");
    for (let account = 0; account < 6; account++) {
      const guesser = await player();
      for (let index = 0; index < 5; index++) {
        await entryErrorOf(guesser.server.api.joinRoom({ nickname: "나", roomCode, password: `00${account}${index}` }));
      }
    }
    const honest = await player();
    const blocked = await entryErrorOf(honest.server.api.joinRoom({ nickname: "새 친구", roomCode, password: "4321" }));
    expect(blocked.message).toContain("여러 번 틀렸어요");
  });
});

describe("이미 들어와 있던 사람", () => {
  it("누가 방을 잠가도, 이미 방에 있던 사람은 다시 들어올 수 있다", async () => {
    const { roomCode, friends } = await lobby(1, "4321");
    const member = friends[0];
    for (let account = 0; account < 6; account++) {
      const guesser = await player();
      for (let index = 0; index < 5; index++) {
        await entryErrorOf(guesser.server.api.joinRoom({ nickname: "나", roomCode, password: `00${account}${index}` }));
      }
    }
    // 저장소가 지워져 첫 화면으로 돌아간 상황: 같은 로그인으로 다시 들어온다
    member.server.getEntry()?.game.dispose();
    await member.server.api.joinRoom({ nickname: "친구1", roomCode, password: "4321" });
    expect(member.entry().game.getView().players).toHaveLength(2);
  });
});

describe("비밀 지키기", () => {
  it("폰은 방 전체 상태를 읽을 수 없고, 화면 데이터도 자기 줄만 읽는다", async () => {
    const { host, friends } = await lobby(1);
    const rooms = await friends[0].client.from("rooms").select("*");
    expect(rooms.data ?? []).toEqual([]);
    const views = await friends[0].client.from("player_views").select("player_id");
    const friendId = friends[0].entry().session.playerId;
    expect(views.data?.map((row) => row.player_id)).toEqual([friendId]);
    // 방장의 줄은 friend에게 보이지 않지만 실제로는 있다
    const all = await adminClient().from("player_views").select("player_id").eq("room_code", host.entry().session.roomCode);
    expect(all.data).toHaveLength(2);
  });

  it("직업은 본인 화면 데이터에만 들어 있다", async () => {
    const { host, friends, everyone } = await lobby(3);
    for (const friend of friends) await friend.entry().game.setReady(true);
    await until(() => host.entry().game.getView().players.every((p) => p.isHost || p.ready));
    await host.entry().game.startGame();
    await until(() => everyone.every((p) => p.entry().game.getView().phase === "roleReveal"));
    for (const someone of everyone) {
      const view = someone.entry().game.getView();
      expect(view.me.role).not.toBeNull();
      expect(view.players.filter((p) => !p.isMe).every((p) => p.role === null)).toBe(true);
    }
  });
});

describe("동시 요청", () => {
  it("여러 명이 동시에 준비완료를 눌러도 하나도 빠지지 않는다", async () => {
    const { host, friends } = await lobby(5);
    await Promise.all(friends.map((friend) => friend.entry().game.setReady(true)));
    await until(() => host.entry().game.getView().players.filter((p) => p.ready).length === 5);
  });
});

describe("나가기와 내보내기", () => {
  it("내보내진 사람은 첫 화면으로 돌아간다", async () => {
    const { host, friends } = await lobby(2);
    const kicked = friends[1];
    await host.entry().game.kickPlayer(kicked.entry().session.playerId);
    await until(() => kicked.server.getEntry() === null);
    await until(() => host.entry().game.getView().players.length === 2);
  });

  it("방장이 나가면 다음 사람이 방장이 되고, 마지막 사람이 나가면 방이 지워져 코드를 다시 쓸 수 있다", async () => {
    const { roomCode, host, friends } = await lobby(1);
    await host.entry().game.leaveRoom();
    expect(host.server.getEntry()).toBeNull();
    await until(() => friends[0].entry().game.getView().me.isHost);
    await friends[0].entry().game.leaveRoom();
    const again = await player();
    await again.server.api.createRoom({ nickname: "새 방장", roomCode, password: "1234" });
    expect(again.entry().game.getView().players).toHaveLength(1);
  });
});

describe("방이 사라졌을 때와 다시 들어올 때", () => {
  it("방이 없어지면 다음 행동에서 첫 화면으로 돌아간다", async () => {
    const { roomCode, friends } = await lobby(1);
    await adminClient().from("rooms").delete().eq("code", roomCode);
    await friends[0].entry().game.setReady(true);
    expect(friends[0].server.getEntry()).toBeNull();
  });

  it("내보내진 뒤 같은 방에 다시 들어와도 실시간 알림을 받는다", async () => {
    const { roomCode, host, friends } = await lobby(2);
    const kicked = friends[0];
    await host.entry().game.kickPlayer(kicked.entry().session.playerId);
    await until(() => kicked.server.getEntry() === null);
    await kicked.server.api.joinRoom({ nickname: "돌아온 친구", roomCode, password: "1234" });
    await friends[1].entry().game.setReady(true);
    await until(() => kicked.entry().game.getView().players.some((p) => p.name === "친구2" && p.ready));
  });
});

describe("아무도 없는 방 지우기", () => {
  // 마지막 신호가 minutes분 전이었던 것으로 만든다
  async function lastSeen(roomCode: string, minutes: number) {
    const at = new Date(Date.now() - minutes * 60_000).toISOString();
    await adminClient().from("rooms").update({ last_seen_at: at }).eq("code", roomCode);
  }
  async function roomExists(roomCode: string) {
    const { data } = await adminClient().from("rooms").select("code").eq("code", roomCode);
    return (data ?? []).length > 0;
  }

  it("신호가 3분 넘게 없는 대기실은 지워지고, 남아 있던 폰은 첫 화면으로 돌아간다", async () => {
    const { roomCode, friends } = await lobby(1);
    await lastSeen(roomCode, 4);
    await adminClient().rpc("delete_abandoned_rooms");
    expect(await roomExists(roomCode)).toBe(false);
    // 10초마다 하는 안전 확인이 방이 없어진 것을 알아챈다
    await until(() => friends[0].server.getEntry() === null, 15_000);
  });

  it("게임 중에는 폰 화면이 꺼져 5분 동안 신호가 없어도 지우지 않는다", async () => {
    const { roomCode, host, friends } = await lobby(3);
    for (const friend of friends) await friend.entry().game.setReady(true);
    await until(() => host.entry().game.getView().players.every((p) => p.isHost || p.ready));
    await host.entry().game.startGame();
    await lastSeen(roomCode, 5);
    await adminClient().rpc("delete_abandoned_rooms");
    expect(await roomExists(roomCode)).toBe(true);
  });

  it("방에 있는 사람만 '아직 있어요' 신호를 보낼 수 있다", async () => {
    const { roomCode, host } = await lobby(0);
    const stranger = await player();
    await stranger.client.auth.signInAnonymously();
    expect((await stranger.client.rpc("touch_room", { p_code: roomCode })).data).toBe(false);
    await lastSeen(roomCode, 4);
    expect((await host.client.rpc("touch_room", { p_code: roomCode })).data).toBe(true);
    await adminClient().rpc("delete_abandoned_rooms");
    expect(await roomExists(roomCode)).toBe(true);
  });

  it("끝난 대기실의 코드로는 바로 새 방을 만들 수 있다", async () => {
    const { roomCode } = await lobby(0);
    await lastSeen(roomCode, 4);
    const next = await player();
    await next.server.api.createRoom({ nickname: "새 방장", roomCode, password: "1234" });
    expect(next.entry().game.getView().players).toHaveLength(1);
  });
});

describe("방장 넘기기", () => {
  it("직업을 확인하지 않은 사람이 있어도 방장이 넘기면 모두 밤이 된다", async () => {
    const { host, friends, everyone } = await lobby(3);
    for (const friend of friends) await friend.entry().game.setReady(true);
    await until(() => host.entry().game.getView().players.every((p) => p.isHost || p.ready));
    await host.entry().game.startGame();
    await expect(friends[0].entry().game.hostSkip()).rejects.toThrow("방장만");
    await host.entry().game.hostSkip();
    await until(() => everyone.every((p) => p.entry().game.getView().phase === "night"));
  });
});

describe("밤 골라 두기", () => {
  it("골라 두기만 한 사람은 방장이 넘기면 서버가 골라 둔 사람으로 정한다", async () => {
    const { host, friends, everyone } = await lobby(3);
    await host.entry().game.updateSettings({ nightThinkSeconds: 3 });
    for (const friend of friends) await friend.entry().game.setReady(true);
    await until(() => host.entry().game.getView().players.every((p) => p.isHost || p.ready));
    await host.entry().game.startGame();
    await host.entry().game.hostSkip();
    const game = friends[0].entry().game;
    await until(() => game.getView().night.step === "pick1", 15_000);
    const target = game.getView().night.targetIds.at(-1)!;
    await game.armNightAction(target);
    await until(() => game.getView().night.myArmedId === target);
    expect(game.getView().submittedIds).not.toContain(game.getView().me.id);
    await host.entry().game.hostSkip();
    await until(() => everyone.every((p) => p.entry().game.getView().night.step === "think2"));
    expect(game.getView().night.myFirstPickId).toBe(target);
  });
});

describe("한 판", () => {
  it("6명이 서버에 붙어 목업과 같은 진행 도우미로 한 판을 끝까지 한다", async () => {
    const { roomCode, host, everyone } = await lobby(5);
    await host.entry().game.updateSettings({ nightThinkSeconds: 3, openVote: true });
    let seed = 42;
    const rng = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const view = await playUntilGameOver(
      everyone.map((p) => p.entry().game),
      { rng, idle: () => sleep(40), maxSteps: 5000 },
    );
    expect(view.phase).toBe("gameOver");
    const alive = view.players.filter((p) => p.alive);
    const mafia = alive.filter((p) => p.role === "mafia").length;
    if (view.winner === "citizen") expect(mafia).toBe(0);
    else expect(mafia).toBeGreaterThanOrEqual(alive.length - mafia);
    // 모두의 화면이 같은 결과에 도착한다
    await until(() => everyone.every((p) => p.entry().game.getView().phase === "gameOver"));
    expect(view.nightLog.length).toBeGreaterThan(0);
    expect(view.voteLog?.length).toBeGreaterThan(0);
    expect(view.record?.nights.length).toBeGreaterThan(0);

    const games = await everyone[3].server.api.recentGames("친구3");
    const saved = games.find((game) => game.record.roomCode === roomCode);
    expect(saved?.record).toEqual(view.record);
    expect(JSON.stringify(saved)).not.toContain(host.entry().session.playerId);
  });
});

describe("게임 기록", () => {
  const record = (roomCode: string, names: string[]) => ({
    roomCode,
    winner: "citizen",
    players: names.map((name, index) => ({ id: String(index), name, role: "citizen" })),
    nights: [],
    days: [],
  });

  it("닉네임마다 최근 5게임만 남기고, 다른 사람에게 아직 최근인 게임은 지우지 않는다", async () => {
    const admin = adminClient();
    const solo = `기록${randomCode()}`;
    const friend = `친구${randomCode()}`;
    await admin.rpc("save_game_record", { p_room_code: "OLDA", p_record: record("OLDA", [solo, friend]) });
    for (const code of ["AAAA", "BBBB", "CCCC", "DDDD", "EEEE"]) {
      const { error } = await admin.rpc("save_game_record", { p_room_code: code, p_record: record(code, [solo]) });
      expect(error).toBeNull();
    }
    const viewer = await player();
    const mine = await viewer.server.api.recentGames(solo);
    expect(mine.map((game) => game.record.roomCode)).toEqual(["EEEE", "DDDD", "CCCC", "BBBB", "AAAA"]);
    const theirs = await viewer.server.api.recentGames(friend);
    expect(theirs.map((game) => game.record.roomCode)).toEqual(["OLDA"]);

    await admin.rpc("save_game_record", { p_room_code: "FFFF", p_record: record("FFFF", [friend]) });
    for (const code of ["GGGG", "HHHH", "IIII", "JJJJ"]) {
      await admin.rpc("save_game_record", { p_room_code: code, p_record: record(code, [friend]) });
    }
    const { count } = await admin
      .from("game_records")
      .select("id", { count: "exact", head: true })
      .eq("room_code", "OLDA")
      .contains("nicknames", [solo]);
    expect(count).toBe(0);
  });

  it("폰은 기록 표를 직접 읽거나 쓸 수 없고, 닉네임으로 찾기만 할 수 있다", async () => {
    const viewer = await player();
    await viewer.server.api.recentGames("아무개");
    const { data } = await viewer.client.from("game_records").select("*");
    expect(data ?? []).toEqual([]);
    const { error } = await viewer.client.rpc("save_game_record", {
      p_room_code: "HACK",
      p_record: record("HACK", ["아무개"]),
    });
    expect(error).not.toBeNull();
  });
});
