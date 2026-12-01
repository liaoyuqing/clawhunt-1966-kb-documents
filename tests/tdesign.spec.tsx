import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import DocumentsPage from "../src/pages/kb/admin/documents/index";

/**
 * 【统一技术约定】回归：交互控件必须是 TDesign React 组件，不能是手写原生控件。
 * 判定不看 import 语句（那只是「写了 import」），只看渲染后的真实 DOM：
 *   .t-table / .t-select / button.t-button / .t-tree / .t-date-picker
 * 同一套判定函数还会跑在「故意用原生元素拼的」片子上，必须报红——
 * 否则就证明不了这些断言能拦住退化（反向对照）。
 */
type Kind = "table" | "select" | "button" | "tree" | "datepicker";

const SELECTORS: Record<Kind, string> = {
  table: ".t-table",
  select: ".t-select",
  button: "button.t-button",
  tree: ".t-tree",
  datepicker: ".t-date-picker",
};

/** 每个约定项命中的元素个数。 */
function audit(root: ParentNode): Record<Kind, number> {
  const counts = {} as Record<Kind, number>;
  (Object.keys(SELECTORS) as Kind[]).forEach((kind) => {
    counts[kind] = root.querySelectorAll(SELECTORS[kind]).length;
  });
  return counts;
}

/** 给定范围内「没命中」的约定项；空数组 = 该范围内的约定全部满足。 */
function violations(root: ParentNode, scope: Kind[]): Kind[] {
  const counts = audit(root);
  return scope.filter((kind) => !counts[kind]);
}

/** 等 TDesign 把树节点挂上（首帧只有空态占位）。 */
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 80));
  });
}

describe("统一技术约定：全部交互控件来自 TDesign React", () => {
  it("列表页：表格 / 4 个下拉 / 3 个按钮 / 树都是 TDesign 组件，且没有原生 select、没有手写 ul 树", async () => {
    render(<DocumentsPage scenario="ready" today="2026-11-21" />);
    await waitFor(() => expect(screen.getByTestId("doc-table").getAttribute("data-state")).toBe("ready"));
    await settle();
    const root = screen.getByTestId("kb-documents-page");
    const counts = audit(root);
    // 数量断言：不是「至少一个」，是恰好这些，少一个就红。
    expect(counts.table).toBe(1);
    expect(counts.select).toBe(4);
    expect(counts.button).toBe(3);
    expect(counts.tree).toBe(1);
    expect(violations(root, ["table", "select", "button", "tree"])).toEqual([]);
    // 反例：原生控件必须为 0（改造前这里是 4 个 select + 4 个 button + 一棵 ul 树）
    expect(root.querySelectorAll("select")).toHaveLength(0);
    expect(root.querySelectorAll("ul.kb-tree")).toHaveLength(0);
    expect(root.querySelectorAll("button:not(.t-button)")).toHaveLength(0);
  });

  it("左树：15 个节点全部由 TDesign Tree 渲染（4 个一级空间 + 11 个二级类别）", async () => {
    render(<DocumentsPage scenario="ready" today="2026-11-21" />);
    await waitFor(() => expect(screen.getByTestId("doc-table").getAttribute("data-state")).toBe("ready"));
    await settle();
    const items = document.querySelectorAll(".t-tree__item[data-value]");
    expect(items).toHaveLength(15);
    // TDesign 的层号是 0 起：空间 = 0 层，类别 = 1 层。
    expect(document.querySelectorAll('.t-tree__item[data-level="0"]')).toHaveLength(4);
    expect(document.querySelectorAll('.t-tree__item[data-level="1"]')).toHaveLength(11);
    // 节点上的业务钩子仍在，点击能落到自己的回调上。
    expect(screen.getByTestId("space-node-sp-crm")).toBeInTheDocument();
    expect(screen.getByTestId("category-node-cat-ops")).toBeInTheDocument();
  });

  it("上传弹窗：3 个空间/类别/负责人下拉、2 个日期选择器、2 个真 button 提交键", async () => {
    const user = userEvent.setup();
    render(<DocumentsPage scenario="ready" today="2026-11-21" />);
    await waitFor(() => expect(screen.getByTestId("doc-table").getAttribute("data-state")).toBe("ready"));
    await user.click(screen.getByTestId("open-upload"));
    await waitFor(() => expect(screen.getByTestId("upload-modal")).toBeInTheDocument());
    await settle();
    // 弹窗渲染在 portal 里，整块 .t-dialog 才是完整范围（body 里不含页脚按钮）。
    const dialog = document.querySelector(".t-dialog") as HTMLElement;
    expect(dialog).toBeTruthy();
    const counts = audit(dialog);
    expect(counts.select).toBe(3);
    expect(counts.datepicker).toBe(2);
    expect(counts.button).toBe(2);
    expect(violations(dialog, ["select", "button", "datepicker"])).toEqual([]);
    expect(dialog.querySelectorAll("select")).toHaveLength(0);
    expect(dialog.querySelectorAll("input[type=date]")).toHaveLength(0);
    // 提交键在 disabled 时仍是 <button>（TDesign 的 Button 默认会退化成 div）。
    const submit = screen.getByTestId("upload-submit");
    expect(submit.tagName).toBe("BUTTON");
    expect((submit as HTMLButtonElement).disabled).toBe(true);
  });

  it("反向对照：同一套判定函数跑在纯原生元素片段上必须全部报红（证明断言不是空转）", () => {
    const native = document.createElement("div");
    native.innerHTML = [
      '<table class="kb-table"><thead><tr><th>标题</th></tr></thead></table>',
      '<select data-testid="filter-category"><option>全部</option></select>',
      '<button data-testid="open-upload">上传</button>',
      '<ul class="kb-tree"><li data-category-id="cat-ops">场地运营</li></ul>',
      '<input type="date" data-testid="field-from" />',
    ].join("");
    expect(violations(native, ["table", "select", "button", "tree", "datepicker"])).toEqual([
      "table",
      "select",
      "button",
      "tree",
      "datepicker",
    ]);
  });

  it("反向对照（半改造）：只把表格换成 TDesign、下拉仍是原生，则只放过 table，其余仍红", () => {
    const half = document.createElement("div");
    half.innerHTML = [
      '<div class="t-table"><table><thead><tr><th>标题</th></tr></thead></table></div>',
      '<select data-testid="filter-owner"><option>全部</option></select>',
      '<button data-testid="open-upload">上传</button>',
    ].join("");
    const missing = violations(half, ["table", "select", "button", "tree", "datepicker"]);
    expect(missing).not.toContain("table");
    expect(missing).toEqual(["select", "button", "tree", "datepicker"]);
  });
});
