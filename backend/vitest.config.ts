import { defineConfig } from "vitest/config";

// 로컬 Supabase(npm run start)가 켜져 있어야 도는 통합 테스트
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    testTimeout: 180_000,
    hookTimeout: 60_000,
    // 같은 서버를 쓰므로 파일을 하나씩 돌린다
    fileParallelism: false,
  },
});
