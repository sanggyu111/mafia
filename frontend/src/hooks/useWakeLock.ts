import { useEffect } from "react";

// 방에 있는 동안 폰 화면이 저절로 꺼지지 않게 한다.
// 다른 앱에 다녀오면 브라우저가 잠금을 풀어 버려서, 화면으로 돌아올 때마다 다시 건다.
// 지원하지 않는 브라우저(아이폰 iOS 16.4 이전 등)에서는 아무 일도 하지 않는다.
export function useWakeLock() {
  useEffect(() => {
    if (!("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let stopped = false;

    const request = async () => {
      if (stopped || document.visibilityState !== "visible" || (lock && !lock.released)) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (stopped) void next.release();
        else lock = next;
      } catch {
        // 배터리 절약 모드 등으로 거절되면 그냥 둔다
      }
    };

    void request();
    document.addEventListener("visibilitychange", request);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", request);
      void lock?.release();
    };
  }, []);
}
