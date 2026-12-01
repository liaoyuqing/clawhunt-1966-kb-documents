import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import DocumentsPage from "../src/pages/kb/admin/documents/index";
import { ALL_SPACES } from "../src/services/mockService";
import { changeSpace, createFilters } from "../src/utils/buildQueryParams";
import { chooseOption } from "./tdcontrol";

const TODAY = "2026-11-21";

describe("页面结构：左树两级 + 右表 8 列 + 筛选联动查询串", () => {
  it("左树是 space > category 两级：4 个空间、11 个类别，类别挂在对应空间下", async () => {
    render(<DocumentsPage scenario="ready" today={TODAY} />);
    await waitFor(() => expect(screen.getByTestId("doc-table").getAttribute("data-state")).toBe("ready"));
    const spaceNodes = screen.getAllByTestId(/^space-node-/);
    expect(spaceNodes.map((node) => node.getAttribute("data-space-id"))).toEqual(["sp-sop", "sp-policy", "sp-crm", "sp-product"]);
    const categoryNodes = screen.getAllByTestId(/^category-node-/);
    expect(categoryNodes).toHaveLength(11);
    const expected = ALL_SPACES.flatMap((space) => space.categories.map((category) => space.id + "/" + category.id));
    const actual = categoryNodes.map((node) => node.getAttribute("data-parent-space") + "/" + node.getAttribute("data-category-id"));
    expect(actual).toEqual(expected);
    expect(screen.getByTestId("tree-meta").textContent).toContain("4 个空间");
  });

  it("右表正好 8 列，列名与需求逐字一致（含可见范围与最近入库状态）", async () => {
    render(<DocumentsPage scenario="ready" today={TODAY} />);
    await waitFor(() => expect(screen.getByTestId("doc-table").getAttribute("data-state")).toBe("ready"));
    const headers = Array.from(document.querySelectorAll("thead th")).map((th) => (th.textContent ?? "").trim());
    expect(headers).toEqual(["标题", "类别", "负责人", "可见范围", "状态", "当前版本", "下次复审日期", "最近入库状态"]);
    expect(headers).toHaveLength(8);
  });

  it("可见范围三种徽标都在画面上，且取值与 mock 一致", async () => {
    render(<DocumentsPage scenario="ready" today={TODAY} />);
    await waitFor(() => expect(screen.getByTestId("visibility-doc-101")).toBeInTheDocument());
    const values = screen.getAllByTestId(/^visibility-/).map((node) => node.getAttribute("data-visibility"));
    expect(new Set(values)).toEqual(new Set(["internal", "member", "manager"]));
    expect(screen.getByTestId("visibility-doc-104").textContent).toContain("主管以上");
  });

  it("点类别节点：查询串带上 category_id 且分页回到第 1 页", async () => {
    const user = userEvent.setup();
    render(<DocumentsPage scenario="ready" today={TODAY} />);
    await waitFor(() => expect(screen.getByTestId("category-node-cat-ops")).toBeInTheDocument());
    await user.click(screen.getByTestId("category-node-cat-ops"));
    await waitFor(() => expect(screen.getByTestId("query-string").textContent).toContain("category_id=cat-ops"));
    expect(screen.getByTestId("query-preview").getAttribute("data-query")).toContain("page=1");
    // 只剩场地运营的 2 条
    await waitFor(() => expect(screen.getByTestId("result-count").textContent).toContain("共 2 条"));
  });

  it("切空间：清空 category_id、分页回 1（纯函数与界面行为一致）", async () => {
    const user = userEvent.setup();
    render(<DocumentsPage scenario="ready" today={TODAY} />);
    await waitFor(() => expect(screen.getByTestId("category-node-cat-ops")).toBeInTheDocument());
    await user.click(screen.getByTestId("category-node-cat-ops"));
    await waitFor(() => expect(screen.getByTestId("query-string").textContent).toContain("category_id=cat-ops"));
    await user.click(screen.getByTestId("space-node-sp-crm"));
    await waitFor(() => expect(screen.getByTestId("query-string").textContent).toContain("space_id=sp-crm"));
    expect(screen.getByTestId("query-string").textContent).not.toContain("category_id");

    const pure = changeSpace({ ...createFilters("sp-sop"), categoryId: "cat-ops", page: 4 }, "sp-crm");
    expect(pure).toMatchObject({ spaceId: "sp-crm", categoryId: null, page: 1 });
  });

  it("复审到期=已逾期 的筛选只留下逾期行，正常行必须消失（反例守卫）", async () => {
    const user = userEvent.setup();
    render(<DocumentsPage scenario="ready" today={TODAY} />);
    await waitFor(() => expect(screen.getByTestId("doc-table").getAttribute("data-state")).toBe("ready"));
    await chooseOption(user, "filter-review", "已逾期");
    await waitFor(() => expect(screen.getByTestId("query-string").textContent).toContain("review=overdue"));
    await waitFor(() => {
      const rows = Array.from(document.querySelectorAll("tr[data-row-id]")) as HTMLElement[];
      expect(rows).toHaveLength(3);
      rows.forEach((row) => expect(row.getAttribute("data-overdue")).toBe("true"));
    });
    expect(screen.queryByTestId("row-title-doc-104")).not.toBeInTheDocument();
  });
});
