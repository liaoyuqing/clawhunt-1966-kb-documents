import { describe, expect, it } from "vitest";
import {
  DEFAULT_PAGE_SIZE,
  buildQueryParams,
  buildQueryString,
  changeSpace,
  clearFilters,
  createFilters,
  patchFilters,
} from "../src/utils/buildQueryParams";
import type { DocFilterState } from "../src/utils/buildQueryParams";

const base = (): DocFilterState => createFilters("sp-sop");

describe("AC3 buildQueryParams：筛选条件 -> 查询参数", () => {
  it("空筛选：只保留 space_id 与分页键，不产生任何空值键", () => {
    const params = buildQueryParams(base());
    expect(params).toEqual({ space_id: "sp-sop", page: "1", page_size: String(DEFAULT_PAGE_SIZE) });
    expect(Object.keys(params)).toHaveLength(3);
    // 反例守卫：不允许出现空串键
    Object.values(params).forEach((value) => expect(value).not.toBe(""));
  });

  it("单类别：只多出 category_id 一个键", () => {
    const params = buildQueryParams(patchFilters(base(), { categoryId: "cat-3" }));
    expect(params).toEqual({ space_id: "sp-sop", category_id: "cat-3", page: "1", page_size: "20" });
  });

  it("单负责人：owner_id 出现且取值原样", () => {
    const params = buildQueryParams(patchFilters(base(), { ownerId: "u-7" }));
    expect(params.owner_id).toBe("u-7");
    expect(Object.keys(params).sort()).toEqual(["owner_id", "page", "page_size", "space_id"]);
  });

  it("单状态：status=published", () => {
    const params = buildQueryParams(patchFilters(base(), { status: "published" }));
    expect(params.status).toBe("published");
  });

  it("复审到期 7d / overdue：review 只取这两个枚举值", () => {
    expect(buildQueryParams(patchFilters(base(), { review: "7d" })).review).toBe("7d");
    expect(buildQueryParams(patchFilters(base(), { review: "overdue" })).review).toBe("overdue");
  });

  it("组合筛选（类别 + 负责人 + 逾期）：四个键同时出现且互不覆盖", () => {
    const params = buildQueryParams(patchFilters(base(), { categoryId: "cat-3", ownerId: "u-7", review: "overdue" }));
    expect(params).toEqual({
      space_id: "sp-sop",
      category_id: "cat-3",
      owner_id: "u-7",
      review: "overdue",
      page: "1",
      page_size: "20",
    });
  });

  it("空值不产生 key= 空参：null / 空串 / 纯空白都不得落进 query string", () => {
    const dirty: DocFilterState = {
      ...base(),
      categoryId: "",
      ownerId: "   ",
      status: null,
      review: "",
      keyword: "  ",
    };
    const query = buildQueryString(dirty);
    expect(query).toBe("?space_id=sp-sop&page=1&page_size=20");
    expect(query).not.toContain("category_id");
    expect(query).not.toContain("owner_id");
    expect(query).not.toContain("status");
    expect(query).not.toContain("review");
    expect(query).not.toContain("keyword");
    expect(query).not.toMatch(/=[&?]|=$/);
  });

  it("切换到别的空间：page 重置为 1 且清空上一个空间的 category_id", () => {
    const onPage5 = { ...patchFilters(base(), { categoryId: "cat-3", ownerId: "u-1" }), page: 5 };
    const next = changeSpace(onPage5, "sp-crm");
    expect(next.spaceId).toBe("sp-crm");
    expect(next.page).toBe(1);
    expect(next.categoryId).toBeNull();
    // 负责人是跨空间稳定维度，保留
    expect(next.ownerId).toBe("u-1");
    expect(buildQueryString(next)).toBe("?space_id=sp-crm&owner_id=u-1&page=1&page_size=20");
  });

  it("清空筛选：回到只剩 space_id 与分页键，page 回到 1", () => {
    const messy = { ...patchFilters(base(), { categoryId: "cat-3", ownerId: "u-2", status: "draft", review: "7d" as const }), page: 3 };
    const cleared = clearFilters(messy);
    expect(buildQueryString(cleared)).toBe("?space_id=sp-sop&page=1&page_size=20");
  });

  it("非法 page（0 / 负数）被夹到 1，page_size 缺省回落默认值", () => {
    const bad = { ...base(), page: 0, pageSize: 0 };
    expect(buildQueryParams(bad).page).toBe("1");
    expect(buildQueryParams(bad).page_size).toBe(String(DEFAULT_PAGE_SIZE));
  });
});
