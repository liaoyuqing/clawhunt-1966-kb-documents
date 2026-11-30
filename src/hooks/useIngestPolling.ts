import { useCallback, useEffect, useRef, useState } from "react";
import type { IngestStatus } from "../types";

/** 入库阶段序列：每轮推进一格；ready / failed 是终态，推进到终态后立即停止。 */
export const INGEST_SEQUENCE: IngestStatus[] = ["uploaded", "parsing", "chunking", "embedding", "ready"];

export const DEFAULT_POLL_INTERVAL_MS = 3000;

export const TERMINAL_STATUSES: IngestStatus[] = ["ready", "failed"];

/** 同时进行中的轮询上限：超出进 pending 队列，有 doc 到终态后按 FIFO 补位。 */
export const MAX_CONCURRENT = 3;

/** 退避：前 3 跳用基础间隔，第 4 跳起翻倍，避免对后端持续施压。 */
export function nextDelay(completedTicks: number, baseMs: number): number {
  return completedTicks < 3 ? baseMs : baseMs * 2;
}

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
 * 行内入库进度轮询：递归 setTimeout（而非 setInterval），因此每跳之后可以按已完成跳数
 * 计算下一跳的延迟（前 3 跳基础间隔、之后翻倍退避）；同时最多 MAX_CONCURRENT 个 doc 在跑，
 * 其余进 FIFO 队列，任一 doc 到终态（ready / failed）后自动补位；卸载时统一清理全部定时器。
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

  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const ticks = useRef<Map<string, number>>(new Map());
  const statusRef = useRef<Record<string, IngestStatus>>({});
  /** 正在跑（已排上定时器、占并发额度）的 doc，顺序即补位后的展示顺序。 */
  const running = useRef<string[]>([]);
  /** 等待并发额度的 doc，FIFO。 */
  const pending = useRef<Array<{ docId: string; initial: IngestStatus }>>([]);

  function removeTimer(docId: string) {
    const handle = timers.current.get(docId);
    if (handle !== undefined) {
      clearTimeout(handle);
      timers.current.delete(docId);
    }
    ticks.current.delete(docId);
    running.current = running.current.filter((id) => id !== docId);
  }

  function finish(docId: string) {
    removeTimer(docId);
    setPolling((list) => list.filter((id) => id !== docId));
  }

  function scheduleTick(docId: string, delay: number) {
    const handle = setTimeout(() => {
      const tick = (ticks.current.get(docId) ?? 0) + 1;
      ticks.current.set(docId, tick);
      const current = statusRef.current[docId] ?? "uploaded";
      const status = planRef.current ? planRef.current(docId, tick, current) : nextIngestStatus(current);
      statusRef.current[docId] = status;
      setStatuses((prev) => ({ ...prev, [docId]: status }));
      setTickCount((count) => count + 1);
      onTickRef.current?.(docId, status, tick);
      if (isTerminal(status)) {
        finish(docId);
        pump();
        return;
      }
      scheduleTick(docId, nextDelay(tick, intervalMs));
    }, delay);
    timers.current.set(docId, handle);
  }

  function begin(docId: string) {
    ticks.current.set(docId, 0);
    running.current = running.current.includes(docId) ? running.current : [...running.current, docId];
    setPolling((list) => (list.includes(docId) ? list : [...list, docId]));
    scheduleTick(docId, intervalMs);
  }

  function pump() {
    while (running.current.length < MAX_CONCURRENT && pending.current.length > 0) {
      const next = pending.current.shift() as { docId: string; initial: IngestStatus };
      begin(next.docId);
    }
  }

  const start = useCallback(
    (docId: string, initial: IngestStatus) => {
      statusRef.current[docId] = initial;
      setStatuses((prev) => ({ ...prev, [docId]: initial }));
      if (isTerminal(initial)) {
        finish(docId);
        pump();
        return;
      }
      if (timers.current.has(docId)) return;
      if (pending.current.some((entry) => entry.docId === docId)) return;
      pending.current.push({ docId, initial });
      pump();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const stop = useCallback((docId: string) => {
    pending.current = pending.current.filter((entry) => entry.docId !== docId);
    removeTimer(docId);
    setPolling((list) => list.filter((id) => id !== docId));
    pump();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopAll = useCallback(() => {
    timers.current.forEach((handle) => clearTimeout(handle));
    timers.current.clear();
    ticks.current.clear();
    running.current = [];
    pending.current = [];
    setPolling([]);
  }, []);

  useEffect(() => {
    const map = timers.current;
    return () => {
      map.forEach((handle) => clearTimeout(handle));
      map.clear();
      running.current = [];
      pending.current = [];
    };
  }, []);

  return { statuses, polling, tickCount, start, stop, stopAll };
}
