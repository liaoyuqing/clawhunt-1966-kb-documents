import { Table, Tag, Tooltip } from "tdesign-react";
import type { PrimaryTableCol } from "tdesign-react";
import type { IngestStatus, KbDoc, ListState } from "../../../../types";
import { INGEST_LABEL, STATUS_LABEL, VISIBILITY_LABEL, VISIBILITY_TONE } from "../../../../types";
import {
  COLOR_DUE_SOON_ROW,
  COLOR_DUE_SOON_TEXT,
  COLOR_INGEST_FAILED,
  COLOR_OVERDUE_ROW,
  COLOR_OVERDUE_TEXT,
  COLOR_TEXT_MUTED,
  COLOR_TEXT_PRIMARY,
  COLOR_TEXT_SECONDARY,
} from "../../../../theme";
import { reviewBadge } from "../../../../utils/date";
import { IngestProgress } from "./IngestProgress";
import { ActionButton } from "./controls";

export interface DocTableProps {
  docs: KbDoc[];
  listState: ListState;
  today: string;
  ingestStatuses: Record<string, IngestStatus>;
  pollingIds: string[];
  skeletonRows?: number;
  onReload: () => void;
}

const SKELETON_ROWS = 5;

/**
 * 骨架态/报错态只有表头，没有数据行。TDesign 的 Table 在没有 data 时会自己插一行「暂无数据」，
 * 那一行在骨架/报错态是错的（会同时出现「暂无数据」和「加载失败」两个互相矛盾的提示），
 * 所以这两种状态显式把空态内容换成空节点。
 */
const emptyNone = <span className="kb-table-empty-none" aria-hidden="true" />;

const STATUS_TONE: Record<string, "default" | "success" | "warning"> = {
  draft: "warning",
  published: "success",
  archived: "default",
};

/** 行级入库失败与列表级报错是两回事：表格仍然可用，只有「最近入库状态」这一格变红。 */
function ingestCell(doc: KbDoc, status: IngestStatus, polling: boolean) {
  if (status === "failed") {
    return (
      <div className="kb-ingest kb-ingest-failed" data-testid={"ingest-" + doc.id} data-status="failed">
        <Tooltip content={doc.errorReason ?? "入库失败"} theme="danger" placement="top">
          <span className="kb-ingest-failed-text" style={{ color: COLOR_INGEST_FAILED, fontWeight: 600 }}>
            {INGEST_LABEL.failed}
          </span>
        </Tooltip>
      </div>
    );
  }
  return (
    <div className="kb-ingest" data-testid={"ingest-" + doc.id} data-status={status}>
      <IngestProgress status={status} polling={polling} />
    </div>
  );
}

/** 逾期行 / 即将到期行的单元格底色：写成 td 的内联样式，jsdom 的 getComputedStyle 能读到真实值。 */
function cellBackground(row: KbDoc, today: string): { backgroundColor: string } | undefined {
  const badge = reviewBadge(row.nextReviewAt, today);
  if (badge === "overdue") return { backgroundColor: COLOR_OVERDUE_ROW };
  if (badge === "soon") return { backgroundColor: COLOR_DUE_SOON_ROW };
  return undefined;
}

export function DocTable(props: DocTableProps) {
  const { docs, listState, today, ingestStatuses, pollingIds, onReload } = props;

  const columns: PrimaryTableCol<KbDoc>[] = [
    {
      colKey: "title",
      title: "标题",
      width: 260,
      ellipsis: true,
      cell: ({ row }) => (
        <span className="kb-title" style={{ color: COLOR_TEXT_PRIMARY }} data-testid={"row-title-" + row.id}>
          {row.title}
        </span>
      ),
    },
    { colKey: "categoryName", title: "类别", width: 116 },
    { colKey: "ownerName", title: "负责人", width: 96 },
    {
      colKey: "visibility",
      title: "可见范围",
      width: 108,
      cell: ({ row }) => (
        <Tag
          variant="light-outline"
          theme={VISIBILITY_TONE[row.visibility] as "default" | "primary" | "warning"}
          data-testid={"visibility-" + row.id}
          data-visibility={row.visibility}
        >
          {VISIBILITY_LABEL[row.visibility]}
        </Tag>
      ),
    },
    {
      colKey: "status",
      title: "状态",
      width: 88,
      cell: ({ row }) => (
        <Tag variant="light" theme={STATUS_TONE[row.status]} data-testid={"status-" + row.id} data-status={row.status}>
          {STATUS_LABEL[row.status]}
        </Tag>
      ),
    },
    {
      colKey: "currentVersion",
      title: "当前版本",
      width: 96,
      cell: ({ row }) => (
        <span className="kb-version" data-testid={"version-" + row.id}>
          {row.currentVersion}
        </span>
      ),
    },
    {
      colKey: "nextReviewAt",
      title: "下次复审日期",
      width: 178,
      cell: ({ row }) => {
        const badge = reviewBadge(row.nextReviewAt, today);
        if (!row.nextReviewAt) {
          return (
            <span className="kb-review-none" data-testid={"review-" + row.id} data-badge="none" style={{ color: COLOR_TEXT_MUTED }}>
              未排期
            </span>
          );
        }
        return (
          <span className="kb-review" data-testid={"review-" + row.id} data-badge={badge}>
            <span
              className={"kb-review-date" + (badge === "overdue" ? " is-overdue" : "") + (badge === "soon" ? " is-soon" : "")}
              style={{
                color: badge === "overdue" ? COLOR_OVERDUE_TEXT : badge === "soon" ? COLOR_DUE_SOON_TEXT : COLOR_TEXT_SECONDARY,
                fontWeight: badge === "overdue" ? 600 : 400,
              }}
            >
              {row.nextReviewAt}
            </span>
            {badge === "overdue" && <em className="kb-review-flag">已逾期</em>}
            {badge === "soon" && <em className="kb-review-flag kb-review-flag-soon">即将到期</em>}
          </span>
        );
      },
    },
    {
      colKey: "ingestStatus",
      title: "最近入库状态",
      width: 150,
      cell: ({ row }) => ingestCell(row, ingestStatuses[row.id] ?? row.ingestStatus, pollingIds.includes(row.id)),
    },
  ];

  /** 骨架态/报错态只需要表头：把带 cell 渲染器的列降成纯文本列，避免无数据时仍执行行渲染。 */
  const headerOnlyColumns = columns.map((col) => ({ colKey: col.colKey, title: col.title, width: col.width })) as PrimaryTableCol<KbDoc>[];

  if (listState === "loading") {
    // 骨架用原生 table 画，表头与真实表格逐列对齐：这样加载态在画面上不是「空表 + 暂无数据」，
    // 而是一个结构完整、内容待填充的表格，和空态一眼可分。
    return (
      <div className="kb-table-wrap" data-testid="doc-table" data-state="loading">
        <Table rowKey="id" data={[]} columns={headerOnlyColumns} showHeader empty={emptyNone} aria-label="文档列表加载中" />
        <div className="kb-skeleton" data-testid="table-skeleton" data-rows={SKELETON_ROWS}>
          {Array.from({ length: SKELETON_ROWS }).map((_, index) => (
            <div
              className="kb-skeleton-row"
              key={index}
              data-testid={"skeleton-row-" + index}
              style={{ gridTemplateColumns: "2.2fr 1fr 0.8fr 1fr 0.7fr 0.8fr 1.35fr 1.2fr" }}
            >
              {Array.from({ length: 8 }).map((__, cell) => (
                <span className="kb-skeleton-cell" key={cell} />
              ))}
            </div>
          ))}
          <div className="kb-skeleton-note">正在读取文档列表…</div>
        </div>
      </div>
    );
  }

  if (listState === "error") {
    return (
      <div className="kb-table-wrap" data-testid="doc-table" data-state="error">
        <Table rowKey="id" data={[]} columns={headerOnlyColumns} showHeader empty={emptyNone} />
        <div className="kb-error" data-testid="list-error" role="alert">
          <div className="kb-error-title">列表加载失败</div>
          <div className="kb-error-desc" data-testid="error-message">
            502 Bad Gateway：文档服务暂时不可用（mock）
          </div>
          <ActionButton className="kb-error-retry" data-testid="retry-button" theme="primary" variant="outline" onClick={onReload}>
            重新加载
          </ActionButton>
        </div>
      </div>
    );
  }

  const emptyNode = (
    <div className="kb-empty" data-testid="list-empty">
      <div className="kb-empty-title">暂无文档</div>
      <div className="kb-empty-desc">当前空间还没有文档，可以上传文件或从 URL 导入。</div>
    </div>
  );

  return (
    <div className="kb-table-wrap" data-testid="doc-table" data-state={listState}>
      <Table
        rowKey="id"
        data={docs as unknown as Array<Record<string, any>>}
        columns={
          columns.map((col) => ({
            ...col,
            attrs: ({ row }: { row: unknown }) => {
              const doc = row as unknown as KbDoc;
              const background = cellBackground(doc, today);
              return background ? { style: background } : {};
            },
          })) as unknown as PrimaryTableCol<Record<string, any>>[]
        }
        empty={emptyNode}
        hover
        stripe={false}
        rowClassName={({ row }) => {
          const doc = row as unknown as KbDoc;
          const badge = reviewBadge(doc.nextReviewAt, today);
          return badge === "overdue" ? "kb-row-overdue" : badge === "soon" ? "kb-row-soon" : "";
        }}
        rowAttributes={({ row, type }) => {
          if (type !== "body") return {} as Record<string, string>;
          const doc = row as unknown as KbDoc;
          const badge = reviewBadge(doc.nextReviewAt, today);
          return {
            "data-row-id": doc.id,
            "data-overdue": badge === "overdue" ? "true" : "false",
            "data-badge": badge,
          };
        }}
      />
    </div>
  );
}