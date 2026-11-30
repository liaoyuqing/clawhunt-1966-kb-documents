import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import DocumentsPage from "../src/pages/kb/admin/documents/index";
import { ALL_DOCS } from "../src/services/mockService";

const TODAY = "2026-11-21";

describe("AC1 四态：列表级空 / 加载 / 报错 与 行级入库失败", () => {
  it("空态：表格显示「暂无文档」，而左侧空间树仍然完整渲染（树节点数 > 0）", async () => {
    render(<DocumentsPage scenario="empty" today={TODAY} />);
    await waitFor(() => expect(screen.getByTestId("list-empty")).toBeInTheDocument());
    expect(screen.getByText("暂无文档")).toBeInTheDocument();
    const spaceNodes = screen.getAllByTestId(/^space-node-/);
    expect(spaceNodes.length).toBeGreaterThan(0);
    expect(spaceNodes).toHaveLength(4);
    expect(screen.getAllByTestId(/^category-node-/)).toHaveLength(11);
    expect(screen.getByTestId("space-tree")).toBeInTheDocument();
  });

  it("加载态：骨架 5 行，且不出现空态文案（骨架与空态必须能分辨）", async () => {
    render(<DocumentsPage scenario="loading" today={TODAY} />);
    await waitFor(() => expect(screen.getByTestId("table-skeleton")).toBeInTheDocument());
    const skeleton = screen.getByTestId("table-skeleton");
    expect(skeleton.getAttribute("data-rows")).toBe("5");
    expect(screen.getAllByTestId(/^skeleton-row-/)).toHaveLength(5);
    expect(screen.queryByTestId("list-empty")).not.toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("报错态：显示 502 文案与「重新加载」按钮，点击后列表请求次数 +1", async () => {
    const onRequest = vi.fn();
    render(<DocumentsPage scenario="error" today={TODAY} onRequest={onRequest} />);
    await waitFor(() => expect(screen.getByTestId("list-error")).toBeInTheDocument());
    expect(screen.getByTestId("error-message").textContent).toContain("502");
    const retry = screen.getByTestId("retry-button");
    expect(retry.textContent).toContain("重新加载");
    const before = onRequest.mock.calls.length;
    expect(before).toBe(1);
    await userEvent.click(retry);
    await waitFor(() => expect(onRequest.mock.calls.length).toBe(before + 1));
    // 反向对照：点击前是报错态，点击后仍应是报错态（桩仍返回 502），不是被清成空态
    await waitFor(() => expect(screen.getByTestId("list-error")).toBeInTheDocument());
    expect(screen.queryByTestId("list-empty")).not.toBeInTheDocument();
  });

  it("入库失败是行级状态：整表正常可用，只有失败行的状态列为 failed，其他行仍 ready", async () => {
    render(<DocumentsPage scenario="ingest-failed" today={TODAY} />);
    await waitFor(() => expect(screen.getByTestId("doc-table").getAttribute("data-state")).toBe("ready"));
    const failed = screen.getByTestId("ingest-doc-113");
    expect(failed.getAttribute("data-status")).toBe("failed");
    expect(failed.textContent).toContain("入库失败");
    // 表格仍然 13 行级别：失败行 + 12 条正常行，且其余行状态不是 failed
    const readyRows = screen.getAllByTestId(/^ingest-/).filter((node) => node.getAttribute("data-status") === "ready");
    expect(readyRows.length).toBe(ALL_DOCS.length);
    expect(screen.queryByTestId("list-error")).not.toBeInTheDocument();
    expect(screen.queryByTestId("list-empty")).not.toBeInTheDocument();
    // 失败行必须在列表里（而不是整表被错误态吞掉）
    expect(screen.getByTestId("row-title-doc-113")).toBeInTheDocument();
  });

  it("反向对照：正常态既不是空态也不是报错态，四态互斥", async () => {
    render(<DocumentsPage scenario="ready" today={TODAY} />);
    await waitFor(() => expect(screen.getByTestId("doc-table").getAttribute("data-state")).toBe("ready"));
    expect(screen.queryByTestId("list-empty")).not.toBeInTheDocument();
    expect(screen.queryByTestId("list-error")).not.toBeInTheDocument();
    expect(screen.queryByTestId("table-skeleton")).not.toBeInTheDocument();
  });
});
