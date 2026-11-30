import { useCallback, useEffect, useRef, useState } from "react";
import type { IngestStatus } from "../types";

/** 入库阶段序列：每轮推进一格；ready / failed 是终态，推进到终态后立即停止。 */
export const INGEST_SEQUENCE: IngestStatus[] = ["uploaded", "parsing", "chunking", "embedding", "ready"];

export const DEFAULT_POLL_INTERVAL_MS = 3000;

export const TERMINAL_STATUSES: IngestStatus[] = ["ready", "failed"];

export function isTerminal(status: IngestStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

export function nextIngestStatus(current: IngestStatus): IngestStatus {
  if (isTerminal(current)) return current;
  const index = INGEST_SEQUENCE.indexOf(current);
  return INGEST_SEQUENCE[Math.min(index + 1, INGEST_SEQUENCE.length - 1)] as IngestStatus;
}

export interface IngestPollingOptions {
  intervalMs?: number;
  /** 每次轮询算下一阶段；默认按 INGEST_SEQUENCE 前进。测试可注入「第 2 跳失败」。 */
  plan?: (docId: string, tick: number, current: IngestStatus) => IngestStatus;
  onTick?: (docId: string, status: IngestStatus, tick: number) => void;
}

export interface IngestPollingState {
  statuses: Record<string, IngestStatus>;
  polling: string[];
  /** 累计轮询次数（全部 doc 求和），用来断言「到终态后不再请求」。 */
  tickCount: number;
  start: (docId: string, initial: IngestStatus) => void;
  stop: (docId: string) => void;
  stopAll: () => void;
}

/**
 * 行内入库进度轮询：一个 doc 一个 setInterval，到终态（ready / failed）自停，卸载时统一 clearInterval。
 * 用 setInterval 而不是递归 setTimeout，fake timers 可以直接 advanceTimersByTime 推进并数请求次数。
 */
export function useIngestPolling(options: IngestPollingOptions = {}): IngestPollingState {
  const intervalMs = options.intervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const planRef = useRef(options.plan);
  const onTickRef = useRef(options.onTick);
  planRef.current = options.plan;
  onTickRef.current = options.onTick;

  const [statuses, setStatuses] = useState<Record<string, IngestStatus>>({});
  const [polling, setPolling] = useState<string[]>([]);
  const [tickCount, setTickCount] = useState(0);
  const timers = useRef<Map<string, ReturnType<typeof setInterval>>>(new Map());
  const ticks = useRef<Map<string, number>>(new Map());
  const statusRef = useRef<Record<string, IngestStatus>>({});

  const stop = useCallback((docId: string) => {
    const timer = timers.current.get(docId);
    if (timer !== undefined) {
      clearInterval(timer);
      timers.current.delete(docId);
    }
    ticks.current.delete(docId);
    setPolling((list) => list.filter((id) => id !== docId));
  }, []);

  const stopAll = useCallback(() => {
    timers.current.forEach((timer) => clearInterval(timer));
    timers.current.clear();
    ticks.current.clear();
    setPolling([]);
  }, []);

  const start = useCallback(
    (docId: string, initial: IngestStatus) => {
      statusRef.current[docId] = initial;
      setStatuses((prev) => ({ ...prev, [docId]: initial }));
      if (isTerminal(initial)) {
        stop(docId);
        return;
      }
      if (timers.current.has(docId)) return;
      ticks.current.set(docId, 0);
      const timer = setInterval(() => {
        const tick = (ticks.current.get(docId) ?? 0) + 1;
        ticks.current.set(docId, tick);
        const current = statusRef.current[docId] ?? initial;
        const status = planRef.current ? planRef.current(docId, tick, current) : nextIngestStatus(current);
        statusRef.current[docId] = status;
        setStatuses((prev) => ({ ...prev, [docId]: status }));
        setTickCount((count) => count + 1);
        onTickRef.current?.(docId, status, tick);
        if (isTerminal(status)) {
          const created = timers.current.get(docId);
          if (created !== undefined) clearInterval(created);
          timers.current.delete(docId);
          ticks.current.delete(docId);
          setPolling((list) => list.filter((id) => id !== docId));
        }
      }, intervalMs);
      timers.current.set(docId, timer);
      setPolling((list) => (list.includes(docId) ? list : [...list, docId]));
    },
    [intervalMs, stop],
  );

  useEffect(() => {
    const map = timers.current;
    return () => {
      map.forEach((timer) => clearInterval(timer));
      map.clear();
    };
  }, []);

  return { statuses, polling, tickCount, start, stop, stopAll };
}
