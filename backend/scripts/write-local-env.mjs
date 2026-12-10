// 로컬 Supabase의 주소와 공개 키를 frontend/.env.local에 써서, npm run dev가 로컬 서버에 붙게 한다.
// 다시 목업으로 보려면 frontend/.env.local을 지우면 된다. 이 파일은 git에 들어가지 않는다.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const output = execFileSync("npx", ["supabase", "status", "-o", "env"], {
  cwd: join(here, ".."),
  encoding: "utf8",
});
const env = Object.fromEntries(
  output
    .split("\n")
    .map((line) => line.match(/^([A-Z_]+)="?([^"]*)"?$/))
    .filter(Boolean)
    .map((match) => [match[1], match[2]]),
);

const target = join(here, "../../frontend/.env.local");
writeFileSync(
  target,
  `VITE_SUPABASE_URL=${env.API_URL}\nVITE_SUPABASE_ANON_KEY=${env.ANON_KEY ?? env.PUBLISHABLE_KEY}\n`,
);
console.log(`로컬 Supabase 주소를 ${target}에 썼어요. npm run dev를 다시 켜면 로컬 서버에 붙어요.`);
