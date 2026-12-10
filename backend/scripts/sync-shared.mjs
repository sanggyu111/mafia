// shared/src의 게임 규칙을 서버 함수 폴더(supabase/functions/_shared/game)로 복사한다.
// 서버 함수가 supabase/ 밖의 파일을 가져오는 기능은 아직 실험 단계라, 복사해 두는 쪽이 로컬 실행과 배포 모두 확실하다.
// 복사본은 git에 넣지 않는다. 고칠 때는 shared/src를 고치고 이 스크립트를 다시 돌린다.
import { copyFileSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const from = join(here, "../../shared/src");
const to = join(here, "../supabase/functions/_shared/game");

rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });

const files = readdirSync(from).filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"));
for (const name of files) copyFileSync(join(from, name), join(to, name));
writeFileSync(join(to, "README.md"), "shared/src에서 복사한 파일입니다. 여기서 고치지 말고 shared/src를 고친 뒤 `npm run sync:shared`를 실행하세요.\n");

console.log(`shared → functions/_shared/game: ${files.join(", ")}`);
