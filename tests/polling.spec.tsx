import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import DocumentsPage from "../src/pages/kb/admin/documents/index";
import { INGEST_SEQUENCE, nextIngestStatus, useIngestPolling } from "../src/hooks/useIngestPolling";
import { ALL_OWNERS, ALL_SPACES } from "../src/services/mockService";
import { UploadModal } from "../src/pages/kb/admin/documents/UploadModal";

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

  it("fake timers：3s 一跳，推进 12s 走完 4 跳，之后即使再推进 60s 也不再轮询", () => {
    vi.useFakeTimers();
    const ticks: Array<{ status: string; tick: number }> = [];
    const { result } = renderHook(() =>
      useIngestPolling({ intervalMs: 3000, onTick: (_id, status, tick) => ticks.push({ status, tick }) }),
    );
    act(() => {
      result.current.start("doc-new-1", "uploaded");
    });
    expect(result.current.polling).toContain("doc-new-1");

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(ticks.map((t) => t.status)).toEqual(["parsing"]);
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(ticks.map((t) => t.status)).toEqual(["parsing", "chunking", "embedding", "ready"]);
    expect(result.current.tickCount).toBe(4);
    expect(result.current.statuses["doc-new-1"]).toBe("ready");
    expect(result.current.polling).not.toContain("doc-new-1");

    // 关键反例：到终态后继续推进 15 跳，请求次数必须仍是 4
    act(() => {
      vi.advanceTimersByTime(45000);
    });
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
    // 因为 60ms 一跳很快，「刚提交」那一刻读到哪一格取决于调度，这里只要求还不在终态。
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

// 保持 ALL_OWNERS / ALL_SPACES 被引用，避免未使用告警
void ALL_OWNERS;
void ALL_SPACES;
void UploadModal;
