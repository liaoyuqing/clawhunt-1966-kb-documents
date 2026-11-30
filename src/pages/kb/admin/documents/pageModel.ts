import type { KbDoc, OwnerRef, SpaceNode } from "../../../../types";
import { ALL_DOCS } from "../../../../services/mockService";
import type { FilePayload, UrlPayload } from "./metaForm";
import type { DemoScenario } from "./index";

/** 演示与截图的固定基准日：四条复审对照行（11-20 逾期 / 11-21 当天 / 11-28 七天内 / 12-30 正常）都以它为参照。 */
export const DEFAULT_TODAY = "2026-11-21";

const INGEST_FAILED_DEMO: KbDoc = {
  id: "doc-113",
  title: "安全生产责任书（扫描件）",
  categoryId: "cat-safety",
  categoryName: "安全与应急",
  ownerId: "u-4",
  ownerName: "陈屿舟",
  visibility: "manager",
  status: "draft",
  currentVersion: "v0.2",
  nextReviewAt: "2026-11-27",
  ingestStatus: "failed",
  errorReason: "解析失败：扫描件 OCR 置信度低于 0.6，第 3 页表格结构无法识别",
  updatedAt: "2026-11-18",
  sizeKb: 2380,
};

/** 场景 -> 数据源。空态返回空数组（但左侧空间树仍然渲染，这是本单的核心区分）。 */
export function scenarioDocs(scenario: DemoScenario): KbDoc[] {
  if (scenario === "empty") return [];
  if (scenario === "ingest-failed") return [INGEST_FAILED_DEMO, ...ALL_DOCS];
  return ALL_DOCS;
}

/** 把弹窗提交的 payload 变成一张乐观行：类别名/负责人名从树与人员表回填，入库状态从 uploaded 开始。 */
export function toPayloadDoc(payload: FilePayload | UrlPayload, index: number, spaces: SpaceNode[], owners: OwnerRef[]): KbDoc {
  const isUrl = "url" in payload;
  const space = spaces.find((item) => item.id === payload.spaceId);
  const category = space?.categories.find((item) => item.id === payload.categoryId);
  const owner = owners.find((item) => item.id === payload.ownerId);
  const fileName = isUrl ? payload.url.split("/").filter(Boolean).pop() ?? "url-import" : (payload as FilePayload).name;
  return {
    id: "doc-new-" + index,
    title: fileName,
    categoryId: payload.categoryId,
    categoryName: category?.name ?? payload.categoryId,
    ownerId: payload.ownerId,
    ownerName: owner?.name ?? payload.ownerId,
    visibility: payload.visibility,
    status: "draft",
    currentVersion: "v0.1",
    nextReviewAt: payload.effectiveTo,
    ingestStatus: "uploaded",
    updatedAt: payload.effectiveFrom,
    sizeKb: isUrl ? 0 : Math.max(1, Math.round((payload as FilePayload).sizeBytes / 1024)),
  };
}
