import { useEffect, useRef } from 'react';

/**
 * 动态计算轮询间隔：短运行高频轮询，长运行降低频率
 * 前 30 秒 → 3s，30-120 秒 → 5s，超过 120 秒 → 10s
 */
function getPollInterval(elapsedSec: number): number {
  if (elapsedSec < 30) return 3000;
  if (elapsedSec < 120) return 5000;
  return 10_000;
}

export function useRunPolling(runId: string | undefined, runStatus: string | undefined, refetchRun: () => void, refetchDataset?: () => void) {
  const startTimeRef = useRef<number>(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!runId) return;
    const isRunning = runStatus === 'running' || runStatus === 'pending';
    if (!isRunning) { startTimeRef.current = 0; return; }

    // 记录本轮运行开始时间
    if (startTimeRef.current === 0) startTimeRef.current = Date.now();

    function poll() {
      refetchRun();
      refetchDataset?.();
      const elapsed = (Date.now() - startTimeRef.current) / 1000;
      timerRef.current = setTimeout(poll, getPollInterval(elapsed));
    }

    poll();

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [runId, runStatus, refetchRun, refetchDataset]);
}
