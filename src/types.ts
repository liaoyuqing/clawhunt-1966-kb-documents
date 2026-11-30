export type IngestStatus = "uploaded" | "parsing" | "chunking" | "embedding" | "ready" | "failed";

export type Visibility = "internal" | "member" | "manager";

export type DocStatus = "draft" | "published" | "archived";

export interface SpaceNode {
  id: string;
  name: string;
  docCount: number;
  categories: CategoryNode[];
}

export interface CategoryNode {
  id: string;
  name: string;
  docCount: number;
}

export interface OwnerRef {
  id: string;
  name: string;
}

export interface KbDoc {
  id: string;
  title: string;
  categoryId: string;
  categoryName: string;
  ownerId: string;
  ownerName: string;
  visibility: Visibility;
  status: DocStatus;
  currentVersion: string;
  nextReviewAt: string | null;
  ingestStatus: IngestStatus;
  errorReason?: string;
  updatedAt: string;
  sizeKb: number;
}

export type ListState = "empty" | "loading" | "error" | "ready";

export const VISIBILITY_LABEL: Record<Visibility, string> = {
  internal: "内部",
  member: "会员可见",
  manager: "主管以上",
};

export const VISIBILITY_TONE: Record<Visibility, string> = {
  internal: "default",
  member: "primary",
  manager: "warning",
};

export const STATUS_LABEL: Record<DocStatus, string> = {
  draft: "草稿",
  published: "已发布",
  archived: "已归档",
};

export const INGEST_LABEL: Record<IngestStatus, string> = {
  uploaded: "已上传",
  parsing: "解析中",
  chunking: "分块中",
  embedding: "向量化中",
  ready: "已就绪",
  failed: "入库失败",
};
