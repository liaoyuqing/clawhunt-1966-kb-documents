import spacesJson from "../mock/spaces.json";
import ownersJson from "../mock/owners.json";
import docsJson from "../mock/docs.json";
import type { KbDoc, OwnerRef, SpaceNode } from "../types";
import type { DocFilterState } from "../utils/buildQueryParams";
import { buildQueryParams } from "../utils/buildQueryParams";
import { isDueSoon, isOverdue } from "../utils/date";

/**
 * 接口桩：真实后端由 S2-WB（工作台前端框架）与本单之外的检索服务提供，这里只按
 * GET /api/v1/kb/documents 的契约返回同一形状的数据，并把 query string 原样记录下来，
 * 便于界面上把「筛选条件真的变成了参数」显示给验收者看。
 */
export interface DocListResponse {
  items: KbDoc[];
  total: number;
  requestUrl: string;
  spaceNodeCount: number;
}

export interface ListDocumentsOptions {
  filters: DocFilterState;
  today: string;
  /** 0 = 直接返回；>0 = 延迟（毫秒）；-1 = 抛错（模拟 500）。 */
  fault?: "none" | "error" | "delay";
  delayMs?: number;
  docs?: KbDoc[];
}

export const ALL_DOCS = docsJson as KbDoc[];
export const ALL_SPACES = spacesJson as SpaceNode[];
export const ALL_OWNERS = ownersJson as OwnerRef[];

export function filterDocs(docs: KbDoc[], filters: DocFilterState, today: string): KbDoc[] {
  return docs.filter((doc) => {
    if (filters.categoryId && doc.categoryId !== filters.categoryId) return false;
    if (filters.ownerId && doc.ownerId !== filters.ownerId) return false;
    if (filters.status && doc.status !== filters.status) return false;
    if (filters.keyword.trim() !== "") {
      const kw = filters.keyword.trim();
      if (!doc.title.includes(kw) && !doc.categoryName.includes(kw)) return false;
    }
    if (filters.review === "overdue" && !isOverdue(doc.nextReviewAt, today)) return false;
    if (filters.review === "7d" && !isDueSoon(doc.nextReviewAt, today)) return false;
    return true;
  });
}

/** 默认排序：逾期在前，其次按下次复审日期升序（无日期排最后）。 */
export function sortDocs(docs: KbDoc[]): KbDoc[] {
  return [...docs].sort((a, b) => {
    if (a.nextReviewAt === null && b.nextReviewAt === null) return a.id.localeCompare(b.id);
    if (a.nextReviewAt === null) return 1;
    if (b.nextReviewAt === null) return -1;
    if (a.nextReviewAt === b.nextReviewAt) return a.id.localeCompare(b.id);
    return a.nextReviewAt < b.nextReviewAt ? -1 : 1;
  });
}

export async function listDocuments(options: ListDocumentsOptions): Promise<DocListResponse> {
  const requestUrl = "/api/v1/kb/documents" + toQueryString(buildQueryParams(options.filters));
  if (options.fault === "error") {
    await Promise.resolve();
    throw new Error("502 Bad Gateway：文档服务暂时不可用（mock）");
  }
  if (options.fault === "delay") {
    await new Promise((resolve) => setTimeout(resolve, options.delayMs ?? 600));
  }
  const docs = options.docs ?? ALL_DOCS;
  const filtered = sortDocs(filterDocs(docs, options.filters, options.today));
  return {
    items: filtered,
    total: filtered.length,
    requestUrl,
    spaceNodeCount: ALL_SPACES.length,
  };
}

function toQueryString(params: Record<string, string>): string {
  const search = new URLSearchParams();
  Object.keys(params).forEach((key) => search.set(key, params[key] as string));
  const text = search.toString();
  return text === "" ? "" : "?" + text;
}

export function spaceDocCount(spaces: SpaceNode[]): number {
  return spaces.reduce((sum, space) => sum + space.docCount, 0);
}
