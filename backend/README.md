# backend — 기획과 설계

Supabase 위에서 도는 서버 코드입니다. 화면(`frontend/`)과 규칙(`shared/`)은 그대로 두고, 목업이 브라우저 안에서 흉내 내던 "서버"를 진짜로 만듭니다.

## 목표

| 목표 | 어떻게 지키나 |
|---|---|
| 목업에서 되던 것이 서버에서도 똑같이 된다 | 화면·목업·서버가 같은 규칙 함수 `applyAction()`(shared)을 쓴다. 같은 "한 판 끝까지" 테스트를 목업과 서버 양쪽에 돌린다. |
| 직업 같은 비밀은 폰으로 내려가지 않는다 | 전체 상태는 서버만 읽는 표에 두고, 폰은 자기 화면 데이터 한 줄만 읽는다 (RLS). |
| 여러 팀이 동시에 한다 | 모든 데이터가 방(입장 코드)별로 나뉜다. |
| 무료 플랜으로 충분하다 | 버튼 한 번 = 함수 호출 1회. 별도 서버 없음. |

하지 않는 것: 회원가입, 전적 저장, 관전 모드, 봇.

## 구성

```
폰(React) ──invoke("game", {...})──▶ Edge Function game ──▶ save_room() (DB 함수, 한 트랜잭션)
   ▲                                       │                    ├─ rooms.state 저장 (버전 확인)
   │                                       │                    └─ player_views 사람마다 한 줄 저장
   └──── Realtime: 내 player_views 줄이 바뀌면 받음 ◀──────────────┘
```

```
backend/
  package.json            supabase CLI, 서버 통합 테스트
  supabase/
    config.jsonc          로컬 설정 (익명 로그인 켬)
    migrations/           표, 접근 규칙, DB 함수
    functions/
      game/index.ts       요청 하나를 받아 처리하는 서버 함수
      _shared/game/       shared/src를 복사해 둔 것 (sync:shared가 만든다, git에 넣지 않음)
  tests/                  로컬 Supabase에 붙여 돌리는 통합 테스트
```

`shared/`를 복사하는 이유: 서버 함수가 `supabase/` 밖의 파일을 가져오는 기능은 아직 실험 단계라, 배포 전에 복사해 두는 쪽이 로컬 실행과 배포 모두 확실하다.

## 데이터

| 표 | 내용 | 폰에서 |
|---|---|---|
| `rooms` | 입장 코드(기본 키), 비밀번호 해시, 전체 상태 `state`(GameState JSON), `version`, 만든·바뀐 시각 | 읽기·쓰기 불가 |
| `player_views` | (입장 코드, 플레이어 id) → 화면 데이터 `view`(PlayerView JSON), `version` | 본인 줄만 읽기. Realtime 구독 대상 |
| `join_failures` | 비밀번호 틀린 기록 (플레이어, 코드, 시각) | 불가 |

- 플레이어 id = 익명 로그인 사용자 id(`auth.uid()`).
- 내보내졌거나 나간 사람의 `view`는 지우지 않고 `null`로 바꾼다. Realtime은 지운 줄(DELETE)에 접근 규칙을 적용하지 못하기 때문이다. `null`을 받은 폰은 첫 화면으로 돌아간다.
- 아무도 없는 방은 지운다. 화면이 켜진 폰은 1분마다 `touch_room()`으로 신호를 보내고(서버 함수가 아니라 DB 함수라 함수 호출 한도와 무관), 게임 행동도 신호로 친다. 마지막 신호 뒤 **대기실 3분 · 게임 중 30분 · 게임 끝 10분**이 지나면 끝난 방이다(`room_abandoned()`). 게임 중을 길게 둔 이유: 토론하느라 모두 폰 화면을 꺼 두면 신호가 끊기기 때문이다. 1분마다 도는 pg_cron 작업 `delete-abandoned-rooms`가 지우고, 끝난 방의 코드로는 바로 새 방을 만들 수 있다.

## 서버 함수 `game`

요청은 모두 `POST`, 로그인한 익명 사용자만 부를 수 있다.

| `action` | 내용 | 실패 예 |
|---|---|---|
| `createRoom` | 닉네임·입장 코드·비밀번호로 방을 만들고 방장이 된다 | 이미 있는 코드 |
| `joinRoom` | 입장 코드·비밀번호로 들어간다 | 없는 코드, 틀린 비밀번호, 10분에 5번 넘게 틀림, 같은 닉네임, 꽉 참 |
| `play` | 게임 행동 하나(`GameAction`)를 처리한다 | 규칙에 어긋남 (`GameError` 문구 그대로) |

응답: `{ ok: true, view, serverNow }` 또는 `{ ok: false, message, field? }`. 부른 사람의 새 화면 데이터를 바로 돌려주므로 Realtime을 기다리지 않아도 화면이 바뀐다.

처리 순서 (`play`):

1. 로그인 확인 → `rooms`에서 `state`, `version` 읽기
2. `applyAction(state, 내 id, action, 서버 시각, 난수)` (shared)
3. `save_room(코드, 읽은 version, 새 state, 모두의 view)` — 버전이 그새 바뀌었으면 거절되고, 1번부터 다시 (최대 5번)

`save_room`·`create_room`·`begin_join_attempt`는 DB 함수라서 상태 저장과 화면 데이터 저장이 한 번에 일어난다. 두 사람이 동시에 눌러도 한쪽이 덮어쓰지 않고, 화면 데이터가 뒤섞이지 않는다.

## 시간

- **밤 생각 시간**: 서버 함수는 스스로 시간을 재지 못한다. 폰이 `phaseEndsAt`이 지나면 `play { type: "tick" }`을 보내고, 서버가 `tickNight()`로 넘긴다. 여러 폰이 보내도 한 번만 넘어간다 (버전 확인 + tick은 끝난 단계만 넘김). 폰마다 0–300ms씩 늦게 보내 몰리지 않게 한다.
- **폰 시계 차이**: 응답의 `serverNow`로 폰 시계와의 차이를 재고, 화면 데이터의 `phaseEndsAt`을 폰 시계 기준으로 바꿔 둔다. 화면 코드는 그대로 둔다.
- **선택 단계**: 마지막 사람의 `play`가 넘기므로 시간을 잴 필요가 없다.

## 보안

| 위협 | 막는 법 |
|---|---|
| 개발자 도구로 남의 직업 보기 | `rooms`는 접근 규칙상 아무도 못 읽음. `player_views`는 본인 줄만. |
| 비밀번호 1만 가지 맞히기 | 시도를 먼저 기록하고(방 단위 잠금) 센다. 한 사람이 10분에 5번, 또는 그 방에 누구든 10분에 30번 틀리면 막음. 계정을 새로 만들어도 방 단위 한도는 못 피한다. 비밀번호는 PBKDF2 해시로만 저장. |
| 남인 척 행동하기 | 플레이어 id를 요청에서 받지 않고 로그인 토큰에서 꺼낸다. |
| 엉뚱한 요청 | `parseAction()`(shared)이 모양을 검사하고, 규칙은 `applyAction()`이 검사한다. |

## 화면 쪽

- `frontend/src/api/supabase/` — `RoomApi`, `GameApi`를 Supabase로 구현. 목업 서버와 같은 모양이라 `App`은 어느 쪽인지 모른다.
- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`가 있으면 Supabase, 없으면 목업으로 뜬다. 목업 막대는 목업일 때만 보인다.
- 들어가 있는 방(입장 코드·비밀번호)은 `localStorage`에 기억해, 폰이 잠겼다 돌아오거나 새로고침해도 다시 들어간다. 화면이 다시 보이면 내 화면 데이터를 한 번 더 읽어 Realtime이 놓친 변경을 메운다.
- 개발용: 주소에 `?as=2`를 붙이면 다른 로그인 저장 칸을 써서, 한 브라우저의 탭 여러 개를 서로 다른 사람으로 쓸 수 있다.

## 테스트

| 층 | 무엇을 | 언제 |
|---|---|---|
| shared | `applyAction`, `parseAction` 단위 테스트 | `npm test` |
| frontend | 목업으로 한 판 끝까지 (기존) | `npm test` |
| backend | 로컬 Supabase에 6명이 붙어 한 판 끝까지 · 접근 규칙 · 동시 투표 · 비밀번호 잠금 | `npm run test:backend` (로컬 Supabase 필요) |

"한 판 끝까지" 테스트는 `GameApi`만 쓰므로 목업과 서버에 같은 코드를 돌린다.

## 단계

| 단계 | 내용 | 끝난 기준 |
|---|---|---|
| 1 | shared: `applyAction`·`parseAction`, Deno용 `.ts` 확장자, 목업이 `applyAction`을 쓰게 | 기존 테스트 + 새 테스트 통과 |
| 2 | 로컬 Supabase, 표·접근 규칙·`save_room` | 접근 규칙 테스트 통과 |
| 3 | 서버 함수 `game` | 서버 통합 테스트(한 판 끝까지) 통과 |
| 4 | 화면의 Supabase 연결 | 브라우저 탭 여러 개로 한 판 진행 |
| 5 | 배포 준비 (GitHub Actions, 명령) | 빌드 통과, 배포 문서 |

단계마다 코드 리뷰를 하고, 나온 문제를 고친 뒤 다음 단계로 간다.
