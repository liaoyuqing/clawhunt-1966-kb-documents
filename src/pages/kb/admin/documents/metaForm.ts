import type { IngestStatus, KbDoc, Visibility } from "../../../../types";

/**
 * 上传文件与 URL 导入共用的一套元数据表单模型（需求原文：两个弹窗都要填空间、类别、
 * 负责人、可见范围、生效与截止日期）。共用的是「字段定义 + 校验」，不是同一个弹窗：
 * 文件弹窗多一个文件必填项，URL 弹窗多一个地址格式校验。
 */
export interface UploadMeta {
  spaceId: string;
  categoryId: string;
  ownerId: string;
  visibility: Visibility | "";
  effectiveFrom: string;
  effectiveTo: string;
  note: string;
}

export type MetaField = "spaceId" | "categoryId" | "ownerId" | "visibility" | "effectiveFrom" | "effectiveTo";

export const REQUIRED_FIELDS: MetaField[] = ["spaceId", "categoryId", "ownerId", "visibility", "effectiveFrom", "effectiveTo"];

export const FIELD_LABEL: Record<MetaField, string> = {
  spaceId: "空间",
  categoryId: "类别",
  ownerId: "负责人",
  visibility: "可见范围",
  effectiveFrom: "生效日期",
  effectiveTo: "截止日期",
};

export const EMPTY_META: UploadMeta = {
  spaceId: "",
  categoryId: "",
  ownerId: "",
  visibility: "",
  effectiveFrom: "",
  effectiveTo: "",
  note: "",
};

export type MetaErrors = Partial<Record<MetaField, string>>;

export function validateMeta(meta: UploadMeta): MetaErrors {
  const errors: MetaErrors = {};
  REQUIRED_FIELDS.forEach((field) => {
    const value = meta[field];
    if (typeof value !== "string" || value.trim() === "") {
      errors[field] = "请选择" + FIELD_LABEL[field];
    }
  });
  if (!errors.effectiveFrom && !errors.effectiveTo && meta.effectiveTo < meta.effectiveFrom) {
    errors.effectiveTo = "截止日期不能早于生效日期";
  }
  return errors;
}

export function isValidUrl(value: string): boolean {
  if (value.trim() === "") return false;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export const MAX_FILE_BYTES = 20 * 1024 * 1024;

export interface FilePayload {
  name: string;
  sizeBytes: number;
  spaceId: string;
  categoryId: string;
  ownerId: string;
  visibility: Visibility;
  effectiveFrom: string;
  effectiveTo: string;
  note: string;
}

export interface UrlPayload extends Omit<FilePayload, "name" | "sizeBytes"> {
  url: string;
}

/** 表单 -> 提交 payload：只做字段映射，不做校验（校验在 validateMeta，便于单测逐字段打点）。 */
export function toFilePayload(meta: UploadMeta, file: { name: string; size: number }): FilePayload {
  return {
    name: file.name,
    sizeBytes: file.size,
    spaceId: meta.spaceId,
    categoryId: meta.categoryId,
    ownerId: meta.ownerId,
    visibility: meta.visibility as Visibility,
    effectiveFrom: meta.effectiveFrom,
    effectiveTo: meta.effectiveTo,
    note: meta.note.trim(),
  };
}

export function toUrlPayload(meta: UploadMeta, url: string): UrlPayload {
  return {
    url: url.trim(),
    spaceId: meta.spaceId,
    categoryId: meta.categoryId,
    ownerId: meta.ownerId,
    visibility: meta.visibility as Visibility,
    effectiveFrom: meta.effectiveFrom,
    effectiveTo: meta.effectiveTo,
    note: meta.note.trim(),
  };
}

/** 新建文档的乐观行：入库状态从 uploaded 开始，交给轮询推进。 */
export function draftDocFromPayload(payload: FilePayload | UrlPayload, index: number): KbDoc {
  const isUrl = "url" in payload;
  const title = isUrl ? (payload.url.split("/").pop() || "URL 导入文档") : (payload as FilePayload).name;
  return {
    id: "doc-new-" + index,
    title,
    categoryId: payload.categoryId,
    categoryName: payload.categoryId,
    ownerId: payload.ownerId,
    ownerName: payload.ownerId,
    visibility: payload.visibility,
    status: "draft",
    currentVersion: "v0.1",
    nextReviewAt: payload.effectiveTo,
    ingestStatus: "uploaded" as IngestStatus,
    updatedAt: payload.effectiveFrom,
    sizeKb: isUrl ? 0 : Math.max(1, Math.round((payload as FilePayload).sizeBytes / 1024)),
  };
}
