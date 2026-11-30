import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import DocumentsPage from "../src/pages/kb/admin/documents/index";
import { isDueSoon, isOverdue, reviewBadge, diffDays } from "../src/utils/date";
import { COLOR_OVERDUE_ROW, COLOR_OVERDUE_TEXT } from "../src/theme";

/**
 * AC2 断言的是「颜色值本身」，不是类名：
 * getComputedStyle 取实际 color / backgroundColor，与设计的 rgb 值逐位比对。
 * 反例：明天到期（含当天到期）的行必须不是红的。
 */
const TODAY = "2026-11-21";
const OVERDUE_RGB = "rgb(227, 77, 89)";
const OVERDUE_ROW_RGB = "rgb(253, 236, 236)";
const SOON_RGB = "rgb(227, 115, 24)";
const SOON_ROW_RGB = "rgb(255, 244, 232)";

describe("AC2 逾期复审标红（颜色值硬断言 + 反例不红）", () => {
  it("纯函数口径：11-20 逾期 / 11-21 当天不算逾期 / 11-28 属 7 天内", () => {
    expect(isOverdue("2026-11-20", TODAY)).toBe(true);
    expect(isOverdue("2026-11-21", TODAY)).toBe(false); // 当天不算逾期
    expect(isOverdue("2026-11-22", TODAY)).toBe(false);
    expect(isOverdue(null, TODAY)).toBe(false);
    expect(diffDays(TODAY, "2026-11-28")).toBe(7);
    expect(isDueSoon("2026-11-28", TODAY)).toBe(true);
    expect(isDueSoon("2026-11-29", TODAY)).toBe(false);
    expect(reviewBadge("2026-11-20", TODAY)).toBe("overdue");
    expect(reviewBadge("2026-11-21", TODAY)).toBe("soon");
    expect(reviewBadge("2026-12-30", TODAY)).toBe("normal");
    expect(reviewBadge(null, TODAY)).toBe("none");
  });

  it("逾期行的日期单元格计算色 = rgb(227,77,89)，整行底色 = rgb(253,236,236)", async () => {
    render(<DocumentsPage scenario="ready" today={TODAY} />);
    await waitFor(() => expect(screen.getByTestId("review-doc-101")).toBeInTheDocument());
    const cell = screen.getByTestId("review-doc-101");
    expect(cell.getAttribute("data-badge")).toBe("overdue");
    const dateNode = cell.querySelector(".kb-review-date") as HTMLElement;
    expect(getComputedStyle(dateNode).color).toBe(OVERDUE_RGB);
    expect(COLOR_OVERDUE_TEXT.toLowerCase()).toBe("#e34d59");

    const row = screen.getByTestId("row-title-doc-101").closest("tr") as HTMLElement;
    expect(row.getAttribute("data-overdue")).toBe("true");
    // 整行标红：每一个 td 的计算底色都必须是设计的行底色（不是只挂一个 class 名）
    const cells = Array.from(row.querySelectorAll("td")) as HTMLElement[];
    expect(cells).toHaveLength(8);
    cells.forEach((cell) => expect(getComputedStyle(cell).backgroundColor).toBe(OVERDUE_ROW_RGB));
    expect(COLOR_OVERDUE_ROW.toLowerCase()).toBe("#fdecec");
  });

  it("反例：当天到期（11-21）与明天到期（11-22）都不得标红，也不得带 data-overdue", async () => {
    render(<DocumentsPage scenario="ready" today={TODAY} />);
    await waitFor(() => expect(screen.getByTestId("review-doc-102")).toBeInTheDocument());
    const sameDay = screen.getByTestId("review-doc-102");
    expect(sameDay.getAttribute("data-badge")).toBe("soon");
    const sameRow = screen.getByTestId("row-title-doc-102").closest("tr") as HTMLElement;
    expect(sameRow.getAttribute("data-overdue")).toBe("false");
    const sameDate = sameDay.querySelector(".kb-review-date") as HTMLElement;
    expect(getComputedStyle(sameDate).color).not.toBe(OVERDUE_RGB);
    expect(getComputedStyle(sameDate).color).toBe(SOON_RGB);
    // 即将到期只是浅橙底，绝不是逾期红底
    const soonCells = Array.from(sameRow.querySelectorAll("td")) as HTMLElement[];
    soonCells.forEach((cell) => expect(getComputedStyle(cell).backgroundColor).not.toBe(OVERDUE_ROW_RGB));
  });

  it("反例：7 天外的正常行（12-30）既不红也不带即将到期标记", async () => {
    render(<DocumentsPage scenario="ready" today={TODAY} />);
    await waitFor(() => expect(screen.getByTestId("review-doc-104")).toBeInTheDocument());
    const normal = screen.getByTestId("review-doc-104");
    expect(normal.getAttribute("data-badge")).toBe("normal");
    const node = normal.querySelector(".kb-review-date") as HTMLElement;
    expect(getComputedStyle(node).color).toBe("rgb(100, 116, 139)"); // #64748B 次要色
    expect(normal.textContent).not.toContain("已逾期");
    const row = screen.getByTestId("row-title-doc-104").closest("tr") as HTMLElement;
    expect(row.getAttribute("data-overdue")).toBe("false");
    // 反例：正常行的单元格不得被染色
    const cells = Array.from(row.querySelectorAll("td")) as HTMLElement[];
    cells.forEach((cell) => expect(getComputedStyle(cell).backgroundColor).not.toBe(OVERDUE_ROW_RGB));
    cells.forEach((cell) => expect(getComputedStyle(cell).backgroundColor).not.toBe(SOON_ROW_RGB));
  });

  it("全表只有逾期行带 data-overdue=true，且逾期行排在最前（默认排序）", async () => {
    render(<DocumentsPage scenario="ready" today={TODAY} />);
    await waitFor(() => expect(screen.getByTestId("doc-table").getAttribute("data-state")).toBe("ready"));
    const rows = Array.from(document.querySelectorAll("tr[data-row-id]")) as HTMLElement[];
    const overdue = rows.filter((row) => row.getAttribute("data-overdue") === "true");
    // 11-16 / 11-19 / 11-20 三条逾期，按复审日期升序排在最前
    expect(overdue.map((row) => row.getAttribute("data-row-id"))).toEqual(["doc-110", "doc-105", "doc-101"]);
    expect(rows[0].getAttribute("data-overdue")).toBe("true");
    expect(rows[rows.length - 1].getAttribute("data-overdue")).toBe("false");
  });
});
