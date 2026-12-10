// 빌드한 뒤 첫 화면이 받는 파일(index.html이 부르는 JS·CSS)의 압축 크기를 재고, 한도를 넘으면 실패한다.
// 느린 망에서 첫 화면이 늦게 뜨는 일을 배포 전에 막는다. 나중에 받는 파일(서버 연결 코드 등)은 목록만 보여 준다.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

// 첫 화면 파일의 압축 크기 한도. 지금은 React 약 60KB + 게임 화면 약 35KB.
const LIMIT_KB = 110;

const dist = new URL("../dist/", import.meta.url).pathname;
const html = readFileSync(join(dist, "index.html"), "utf8");
const firstLoad = new Set(
  [...html.matchAll(/(?:src|href)="\/?(?:[^"]*\/)?(assets\/[^"]+\.(?:js|css))"/g)].map((match) => match[1]),
);

const kb = (bytes) => Math.round((bytes / 1024) * 10) / 10;
let firstTotal = 0;
for (const name of readdirSync(join(dist, "assets")).sort()) {
  if (!/\.(js|css)$/.test(name)) continue;
  const path = `assets/${name}`;
  const size = gzipSync(readFileSync(join(dist, path))).length;
  const first = firstLoad.has(path);
  if (first) firstTotal += size;
  console.log(`${first ? "첫 화면" : "나중에"}  ${String(kb(size)).padStart(6)}KB  ${name}`);
}

console.log(`첫 화면 합계 ${kb(firstTotal)}KB (한도 ${LIMIT_KB}KB, 압축 기준)`);
if (firstLoad.size === 0 || firstTotal > LIMIT_KB * 1024) {
  console.error(
    firstLoad.size === 0
      ? "index.html에서 첫 화면 파일을 찾지 못했어요."
      : "첫 화면 파일이 한도를 넘었어요. 새로 넣은 라이브러리나 큰 코드를 import()로 나눠 받게 해 주세요.",
  );
  process.exit(1);
}
