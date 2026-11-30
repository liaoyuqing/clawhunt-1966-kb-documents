/**
 * 筛选状态 -> 查询参数：纯函数，不依赖 React、不依赖 URL 对象，
 * 这样「空值不产生空参」「切空间重置分页」这类规则可以被单元测试直接钉死。
 */
export type ReviewFilter = "" | "7d" | "overdue";

export interface DocFilterState {
  spaceId: string;
  categoryId: string | null;
  ownerId: string | null;
  status: string | null;
  review: ReviewFilter;
  keyword: string;
  page: number;
  pageSize: number;
}

export const DEFAULT_PAGE_SIZE = 20;

export function createFilters(spaceId: string): DocFilterState {
  return {
    spaceId,
    categoryId: null,
    ownerId: null,
    status: null,
    review: "",
    keyword: "",
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  };
}

function isBlank(value: string | null | undefined): boolean {
  return value === null || value === undefined || value.trim() === "";
}

/**
 * 按固定键序输出字符串参数对象：space_id / category_id / owner_id / status / review / keyword / page / page_size。
 * 空串、纯空白、null 一律不产出键；page/page_size 是唯二始终存在的分页键。
 */
export function buildQueryParams(filters: DocFilterState): Record<string, string> {
  const params: Record<string, string> = {};
  if (!isBlank(filters.spaceId)) params.space_id = filters.spaceId.trim();
  if (!isBlank(filters.categoryId)) params.category_id = String(filters.categoryId).trim();
  if (!isBlank(filters.ownerId)) params.owner_id = String(filters.ownerId).trim();
  if (!isBlank(filters.status)) params.status = String(filters.status).trim();
  if (!isBlank(filters.review)) params.review = filters.review === "7d" ? "7d" : "overdue";
  if (!isBlank(filters.keyword)) params.keyword = filters.keyword.trim();
  params.page = String(filters.page > 0 ? Math.floor(filters.page) : 1);
  params.page_size = String(filters.pageSize > 0 ? Math.floor(filters.pageSize) : DEFAULT_PAGE_SIZE);
  return params;
}

export function buildQueryString(filters: DocFilterState): string {
  const params = buildQueryParams(filters);
  const search = new URLSearchParams();
  Object.keys(params).forEach((key) => search.set(key, params[key] as string));
  const text = search.toString();
  return text === "" ? "" : "?" + text;
}

/** 切换空间：分页回到第 1 页，并清空上一个空间下的类别（类别 id 跨空间无效）。 */
export function changeSpace(filters: DocFilterState, spaceId: string): DocFilterState {
  return { ...filters, spaceId, categoryId: null, page: 1 };
}

/** 其余筛选变更也回到第 1 页，避免第 5 页无数据的空列表。 */
export function patchFilters(filters: DocFilterState, patch: Partial<DocFilterState>): DocFilterState {
  return { ...filters, ...patch, page: 1 };
}

export function clearFilters(filters: DocFilterState): DocFilterState {
  return { ...createFilters(filters.spaceId) };
}
