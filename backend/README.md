# backend

Supabase 쪽 코드를 둘 곳입니다. 아직 만든 것은 없습니다.

들어갈 것 (이름은 임시):

| 위치 | 내용 |
|---|---|
| `supabase/functions/game-action/` | Edge Function. 요청 하나를 받아 `shared/`의 규칙을 실행하고 `room_states`, `player_views`에 저장합니다. |
| `supabase/migrations/` | 테이블 3개(`rooms`, `room_states`, `player_views`)와 접근 규칙(RLS) |

전체 계획은 저장소 맨 위 README의 "Supabase 연결 계획"에 있습니다.
