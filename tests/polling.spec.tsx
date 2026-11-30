import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import DocumentsPage from "../src/pages/kb/admin/documents/index";
import {
  INGEST_SEQUENCE,
  MAX_CONCURRENT,
  nextDelay,
  nextIngestStatus,
  useIngestPolling,
} from "../src/hooks/useIngestPolling";

afterEach(() => {
  vi.useRealTimers();
});

describe("入库轮询（需求：上传后轮询入库进度并在行内显示所处阶段）", () => {
  it("阶段序列 uploaded -> parsing -> chunking -> embedding -> ready", () => {
    expect(INGEST_SEQUENCE).toEqual(["uploaded", "parsing", "chunking", "embedding", "ready"]);
    let status = "uploaded" as const;
    const seen: string[] = [status];
    for (let i = 0; i < 4; i += 1) {
      status = nextIngestStatus(status) as typeof status;
      seen.push(status);
    }
    expect(seen).toEqual(["uploaded", "parsing", "chunking", "embedding", "ready"]);
    // 终态幂等：ready 之后不再前进
    expect(nextIngestStatus("ready")).toBe("ready");
    expect(nextIngestStatus("failed")).toBe("failed");
  });

  it("退避：第 1/2/3 跳后下一次延迟是 3000/3000/6000（前 3 跳基础间隔，第 4 跳起翻倍）", () => {
    // 纯函数先钉死规则：completedTicks < 3 用基础间隔，否则 ×2
    expect(nextDelay(0, 3000)).toBe(3000);
    expect(nextDelay(1, 3000)).toBe(3000);
    expect(nextDelay(2, 3000)).toBe(3000);
    expect(nextDelay(3, 3000)).toBe(6000);
    expect(nextDelay(4, 3000)).toBe(6000);

    // 再用 fake timers 实测：按 3000/3000/3000/6000 的节奏推进，逐跳核对「下一次」时刻
    vi.useFakeTimers();
    const ticks: Array<{ status: string; at: number }> = [];
    let now = 0;
    const { result } = renderHook(() =>
      useIngestPolling({
        intervalMs: 3000,
        onTick: (_id, status) => ticks.push({ status, at: now }),
      }),
    );
    act(() => {
      result.current.start("doc-new-1", "uploaded");
    });
    expect(result.current.polling).toContain("doc-new-1");

    // 第 1 跳：t=3000（delay = nextDelay(0) = 3000）
    act(() => { now += 3000; vi.advanceTimersByTime(3000); });
    expect(ticks.map((t) => t.status)).toEqual(["parsing"]);
    // 第 2 跳：t=6000（delay = nextDelay(1) = 3000）——若 t=3000 后又推进 2999 不应有第 2 跳
    act(() => { now += 2999; vi.advanceTimersByTime(2999); });
    expect(ticks).toHaveLength(1);
    act(() => { now += 1; vi.advanceTimersByTime(1); });
    expect(ticks.map((t) => t.status)).toEqual(["parsing", "chunking"]);
    // 第 3 跳：t=9000（delay = nextDelay(2) = 3000）
    act(() => { now += 3000; vi.advanceTimersByTime(3000); });
    expect(ticks.map((t) => t.status)).toEqual(["parsing", "chunking", "embedding"]);
    // 第 4 跳：t=9000+6000=15000（delay = nextDelay(3) = 6000）；t=12000 处不应有第 4 跳
    act(() => { now += 3000; vi.advanceTimersByTime(3000); });
    expect(ticks).toHaveLength(3);
    act(() => { now += 3000; vi.advanceTimersByTime(3000); });
    expect(ticks.map((t) => t.status)).toEqual(["parsing", "chunking", "embedding", "ready"]);
    expect(result.current.tickCount).toBe(4);
    expect(result.current.statuses["doc-new-1"]).toBe("ready");
    expect(result.current.polling).not.toContain("doc-new-1");

    // 反例：到终态后继续推进 60s，请求次数必须仍是 4
    act(() => { now += 60000; vi.advanceTimersByTime(60000); });
    expect(ticks).toHaveLength(4);
    expect(result.current.tickCount).toBe(4);
  });

  it("planted failure：第 2 跳返回 failed 则立刻停，序列只有 parsing -> failed", () => {
    vi.useFakeTimers();
    const ticks: string[] = [];
    const { result } = renderHook(() =>
      useIngestPolling({
        intervalMs: 1000,
        plan: (_id, tick) => (tick === 1 ? "parsing" : "failed"),
        onTick: (_id, status) => ticks.push(status),
      }),
    );
    act(() => {
      result.current.start("doc-x", "uploaded");
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(ticks).toEqual(["parsing"]);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(ticks).toEqual(["parsing", "failed"]);
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(ticks).toEqual(["parsing", "failed"]);
    expect(result.current.polling).toHaveLength(0);
  });

  it("并发上限：5 个 doc 同时 start，同时在跑的定时器恒 <= MAX_CONCURRENT(3)，到终态后按 FIFO 补位", () => {
    vi.useFakeTimers();
    const running = new Map<string, number>(); // docId -> 已跑跳数
    const runningAtAnyTime: number[] = [];
    const { result } = renderHook(() =>
      useIngestPolling({
        intervalMs: 1000,
        onTick: (docId, status) => {
          running.set(docId, (running.get(docId) ?? 0) + 1);
          if (status === "ready" || status === "failed") running.delete(docId);
        },
      }),
    );
    const ids = ["d1", "d2", "d3", "d4", "d5"];
    act(() => {
      ids.forEach((id) => result.current.start(id, "uploaded"));
    });
    // 初始只应有 3 个在跑（polling 只统计已排上定时器的，pending 不计）
    expect(result.current.polling).toHaveLength(MAX_CONCURRENT);
    expect(result.current.polling).toEqual(["d1", "d2", "d3"]);

    // 每一跳之后，在跑的 doc 数不超过上限
    for (let step = 0; step < 8; step += 1) {
      act(() => {
        vi.advanceTimersByTime(3000);
      });
      runningAtAnyTime.push(result.current.polling.length);
      expect(result.current.polling.length).toBeLessThanOrEqual(MAX_CONCURRENT);
    }
    // 队列按 FIFO 补位：d1..d3 先跑完，d4、d5 依次补上（最终 5 个 doc 都到达终态）
    act(() => {
      vi.advanceTimersByTime(60000);
    });
    expect(result.current.polling).toHaveLength(0);
    expect([...running.keys()]).toHaveLength(0);
  });

  it("并发补位顺序：先到终态的 doc 腾出额度后，最早进队列的 doc 先被拉起", () => {
    vi.useFakeTimers();
    const started: string[] = [];
    const { result } = renderHook(() =>
      useIngestPolling({
        intervalMs: 1000,
        // d1 第 1 跳就 ready，其余照常推进；用来观察 d4 是否被立刻补位
        plan: (docId, tick) => (docId === "d1" && tick === 1 ? "ready" : "parsing"),
        onTick: (docId, status) => {
          if (status === "ready") started.push(docId);
        },
      }),
    );
    act(() => {
      ["d1", "d2", "d3", "d4", "d5"].forEach((id) => result.current.start(id, "uploaded"));
    });
    expect(result.current.polling).toEqual(["d1", "d2", "d3"]);
    // 第 1 跳后 d1 到 ready，d4（队列里最早的）补位
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(started).toEqual(["d1"]);
    expect(result.current.polling).toEqual(["d2", "d3", "d4"]);
  });

  it("stop 能从 pending 队列里摘除，不会在腾出额度后被拉起", () => {
    vi.useFakeTimers();
    const onTick = vi.fn();
    const { result } = renderHook(() => useIngestPolling({ intervalMs: 1000, onTick }));
    act(() => {
      ["d1", "d2", "d3", "d4"].forEach((id) => result.current.start(id, "uploaded"));
    });
    expect(result.current.polling).toEqual(["d1", "d2", "d3"]);
    // d4 还在 pending，未跑任何一跳；此时摘除
    act(() => {
      result.current.stop("d4");
    });
    act(() => {
      vi.advanceTimersByTime(60000);
    });
    // d4 从未产生 tick
    const docIds = new Set(onTick.mock.calls.map((call) => call[0]));
    expect(docIds.has("d4")).toBe(false);
    expect(docIds.has("d1")).toBe(true);
  });

  it("卸载即清理：unmount 后 fake timers 推进不再产生任何 tick", () => {
    vi.useFakeTimers();
    const onTick = vi.fn();
    const { result, unmount } = renderHook(() => useIngestPolling({ intervalMs: 1000, onTick }));
    act(() => {
      result.current.start("doc-y", "uploaded");
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onTick).toHaveBeenCalledTimes(1);
    unmount();
    act(() => {
      vi.advanceTimersByTime(20000);
    });
    expect(onTick).toHaveBeenCalledTimes(1);
  });

  it("页面集成：上传提交后行内从「已上传」推进到「已就绪」，且轮询标记消失", async () => {
    // 这条用真实计时器 + 60ms 的注入间隔（生产默认 3000ms 由上面的 fake-timer 用例钉住），
    // 断言的是「阶段真的会自己往前走并停在终态」，而不是某个定时器实现细节。
    const user = userEvent.setup();
    render(<DocumentsPage scenario="ready" today="2026-11-21" pollIntervalMs={60} />);
    await waitFor(() => expect(screen.getByTestId("doc-table").getAttribute("data-state")).toBe("ready"));

    await user.click(screen.getByTestId("open-upload"));
    await waitFor(() => expect(screen.getByTestId("upload-modal")).toBeInTheDocument());
    await user.selectOptions(screen.getByTestId("field-space"), "sp-sop");
    await user.selectOptions(screen.getByTestId("field-category"), "cat-onboard");
    await user.selectOptions(screen.getByTestId("field-owner"), "u-1");
    await user.click(screen.getByRole("radio", { name: "内部" }));
    await user.type(screen.getByTestId("field-from"), "2026-11-21");
    await user.type(screen.getByTestId("field-to"), "2026-12-30");
    const file = new File(["a"], "轮询样例.pdf", { type: "application/pdf" });
    act(() => {
      setFiles(screen.getByTestId("file-input"), file);
    });

    await waitFor(() => expect((screen.getByTestId("upload-submit") as HTMLButtonElement).disabled).toBe(false));
    await user.click(screen.getByTestId("upload-submit"));
    await waitFor(() => expect(screen.getByTestId("ingest-doc-new-1")).toBeInTheDocument());
    // 起点必须是非终态（还没走完四跳），随后自行推进到 ready。
    expect(["uploaded", "parsing", "chunking", "embedding"]).toContain(screen.getByTestId("ingest-doc-new-1").getAttribute("data-status"));

    await waitFor(() => expect(screen.getByTestId("ingest-doc-new-1").getAttribute("data-status")).toBe("ready"), { timeout: 8000 });
    expect(screen.getByTestId("ingest-doc-new-1").textContent).toContain("已就绪");
    // 反例：ready 之后不再显示「轮询中」
    expect(screen.getByTestId("ingest-doc-new-1").textContent).not.toContain("轮询中");
  });
});

/** 直接把一个文件落进 input.files 并派发 change（不经过 user.upload 的文件选择器）。 */
function setFiles(input: HTMLElement, file: File) {
  const list = {
    0: file,
    length: 1,
    item: (index: number) => (index === 0 ? file : null),
    [Symbol.iterator]: () => [file][Symbol.iterator](),
  } as unknown as FileList;
  Object.defineProperty(input, "files", { value: list, configurable: true });
  input.dispatchEvent(new Event("change", { bubbles: true }));
}
