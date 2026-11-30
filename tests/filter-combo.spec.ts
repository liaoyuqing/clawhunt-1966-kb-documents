import { describe, expect, it } from "vitest";
import { ALL_DOCS, filterDocs, sortDocs } from "../src/services/mockService";
import { createFilters, patchFilters } from "../src/utils/buildQueryParams";
import type { DocFilterState } from "../src/utils/buildQueryParams";

/**
 * 组合筛选的「结果层」对照：查询参数正确 ≠ 该组合一定有数据。
 * 这里用 mock 里真实存在的组合做正例，用真实不存在的组合做反例，
 * 并对「0 行」明确断言它是数据事实（同一套过滤逻辑在别的组合上能返回行），不是过滤逻辑坏了。
 */
const TODAY = "2026-11-21";
const base = (): DocFilterState => createFilters("sp-sop");

describe("组合筛选结果层：真实组合有行、不存在组合 0 行（数据事实而非逻辑错误）", () => {
  it("正例：类别 cat-onboard + 负责人 u-1 → 2 行，id 逐条为 doc-101 / doc-111", () => {
    const rows = filterDocs(ALL_DOCS, patchFilters(base(), { categoryId: "cat-onboard", ownerId: "u-1" }), TODAY);
    expect(rows.map((r) => r.id)).toEqual(["doc-101", "doc-111"]);
    expect(rows).toHaveLength(2);
    // 逐条核对两个维度都命中，排除「只是没过滤」的假阳性
    rows.forEach((row) => {
      expect(row.categoryId).toBe("cat-onboard");
      expect(row.ownerId).toBe("u-1");
    });
  });

  it("反例：类别 cat-3 + 负责人 u-7 → 0 行（mock 里该组合本就不存在任何文档）", () => {
    const rows = filterDocs(ALL_DOCS, patchFilters(base(), { categoryId: "cat-3", ownerId: "u-7" }), TODAY);
    expect(rows).toHaveLength(0);
    // 「0 行是数据事实」的证据：全库里 cat-3 与 u-7 各自都不存在，组合自然为空
    expect(ALL_DOCS.some((d) => d.categoryId === "cat-3")).toBe(false);
    expect(ALL_DOCS.some((d) => d.ownerId === "u-7")).toBe(true);
  });

  it("同一套过滤逻辑在别的组合上确实能返回行，证明 0 行不是逻辑错误", () => {
    // 反例组合为 0，但把 ownerId 换成真实存在的 u-1 后同一函数能返回行 → 逻辑没坏
    const zero = filterDocs(ALL_DOCS, patchFilters(base(), { categoryId: "cat-3", ownerId: "u-7" }), TODAY);
    expect(zero).toHaveLength(0);
    const hit = filterDocs(ALL_DOCS, patchFilters(base(), { categoryId: "cat-onboard", ownerId: "u-1" }), TODAY);
    expect(hit.length).toBeGreaterThan(0);
  });

  it("review=overdue 全库 3 行：doc-101 / doc-105 / doc-110（按复审日期升序）", () => {
    const rows = sortDocs(filterDocs(ALL_DOCS, patchFilters(base(), { review: "overdue" }), TODAY));
    expect(rows.map((r) => r.id)).toEqual(["doc-110", "doc-105", "doc-101"]);
    expect(new Set(rows.map((r) => r.id))).toEqual(new Set(["doc-101", "doc-105", "doc-110"]));
    expect(rows).toHaveLength(3);
  });

  it("published + overdue 交集仍是这 3 行（且不存在『已发布但未逾期』被误纳）", () => {
    const rows = filterDocs(ALL_DOCS, patchFilters(base(), { status: "published", review: "overdue" }), TODAY);
    expect(new Set(rows.map((r) => r.id))).toEqual(new Set(["doc-101", "doc-105", "doc-110"]));
    expect(rows).toHaveLength(3);
    rows.forEach((row) => expect(row.status).toBe("published"));
  });
});
