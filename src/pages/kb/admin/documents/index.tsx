import { useEffect, useMemo, useRef, useState } from "react";
import type { IngestStatus, KbDoc, ListState, OwnerRef, SpaceNode } from "../../../../types";
import { ALL_OWNERS, ALL_SPACES, listDocuments } from "../../../../services/mockService";
import type { DocFilterState } from "../../../../utils/buildQueryParams";
import {
  buildQueryString,
  changeSpace,
  clearFilters,
  createFilters,
  patchFilters,
} from "../../../../utils/buildQueryParams";
import { SpaceTree } from "./SpaceTree";
import { DocTable } from "./DocTable";
import { UploadModal } from "./UploadModal";
import { UrlImportModal } from "./UrlImportModal";
import { ActionButton, SelectField, TextField } from "./controls";
import type { FilePayload, UrlPayload } from "./metaForm";
import { DEFAULT_TODAY, scenarioDocs, toPayloadDoc } from "./pageModel";
import { useIngestPolling } from "../../../../hooks/useIngestPolling";
import { COLOR_CANVAS, COLOR_TEXT_MUTED, COLOR_TEXT_PRIMARY, COLOR_TEXT_SECONDARY } from "../../../../theme";

export type DemoScenario = "ready" | "empty" | "loading" | "error" | "ingest-failed";

export interface DocumentsPageProps {
  spaces?: SpaceNode[];
  owners?: OwnerRef[];
  /** 固定「今天」，让逾期判定可复现；默认取演示基准日 2026-11-21。 */
  today?: string;
  scenario?: DemoScenario;
  /** 测试注入：每次列表请求回调一次，用来数「重新加载」是不是真的多打了一枪。 */
  onRequest?: (url: string) => void;
  /** 测试注入：列表延迟毫秒，便于观察 loading 骨架。 */
  delayMs?: number;
  /** 测试注入：轮询间隔毫秒；默认 3000，只影响节奏，不影响阶段机与终态自停。 */
  pollIntervalMs?: number;
}

const STATUS_OPTIONS = [
  { label: "全部状态", value: "" },
  { label: "草稿", value: "draft" },
  { label: "已发布", value: "published" },
  { label: "已归档", value: "archived" },
];

const REVIEW_OPTIONS = [
  { label: "不限", value: "" },
  { label: "7 天内", value: "7d" },
  { label: "已逾期", value: "overdue" },
];

export default function DocumentsPage(props: DocumentsPageProps) {
  const spaces = props.spaces ?? ALL_SPACES;
  const owners = props.owners ?? ALL_OWNERS;
  const query = useMemo(() => new URLSearchParams(typeof window === "undefined" ? "" : window.location.search), []);
  const today = props.today ?? query.get("today") ?? DEFAULT_TODAY;
  const scenario: DemoScenario = props.scenario ?? ((query.get("state") as DemoScenario | null) ?? "ready");

  const [filters, setFilters] = useState<DocFilterState>(() => createFilters(spaces[0]?.id ?? "sp-sop"));
  const [listState, setListState] = useState<ListState>("loading");
  const [docs, setDocs] = useState<KbDoc[]>([]);
  const [requestCount, setRequestCount] = useState(0);
  const [requestUrl, setRequestUrl] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [urlOpen, setUrlOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [reloadNonce, setReloadNonce] = useState(0);
  const requestSeq = useRef(0);
  const submitSeq = useRef(0);
  const onRequestRef = useRef(props.onRequest);
  onRequestRef.current = props.onRequest;

  const { statuses, polling, start } = useIngestPolling({ intervalMs: props.pollIntervalMs ?? 3000 });

  const queryString = useMemo(() => buildQueryString(filters), [filters]);
  const resultCount = docs.length;
  const pageCount = Math.max(1, Math.ceil(resultCount / filters.pageSize));

  const categoryOptions = useMemo(() => {
    const active = spaces.find((space) => space.id === filters.spaceId);
    return [
      { label: "全部类别", value: "" },
      ...(active?.categories ?? []).map((category) => ({ label: category.name, value: category.id })),
    ];
  }, [spaces, filters.spaceId]);

  const ownerOptions = useMemo(
    () => [{ label: "全部负责人", value: "" }, ...owners.map((owner) => ({ label: owner.name, value: owner.id }))],
    [owners],
  );

  useEffect(() => {
    // 加载态是「等待中」的稳定演示：不发请求也不落到空/错，骨架一直挂着，
    // 否则 mock 立刻返回就会把加载态冲成 ready，截图便拍不到骨架。
    if (scenario === "loading") return undefined;
    const token = ++requestSeq.current;
    setRequestCount(token);
    onRequestRef.current?.(buildQueryString(filters));
    setListState("loading");
    let cancelled = false;
    listDocuments({
      filters,
      today,
      fault: scenario === "error" ? "error" : "none",
      delayMs: props.delayMs ?? 0,
      docs: scenarioDocs(scenario),
    })
      .then((response) => {
        if (cancelled || token !== requestSeq.current) return;
        setDocs(response.items);
        setRequestUrl(response.requestUrl);
        setListState(response.items.length === 0 ? "empty" : "ready");
      })
      .catch(() => {
        if (cancelled || token !== requestSeq.current) return;
        setDocs([]);
        setListState("error");
      });
    return () => {
      cancelled = true;
    };
    // 只在筛选/场景/重载计数变化时拉取；props.delayMs 属测试开关，一并纳入。
  }, [filters, today, scenario, props.delayMs, reloadNonce]);

  function handleUpload(payload: FilePayload) {
    submitSeq.current += 1;
    const doc = toPayloadDoc(payload, submitSeq.current, spaces, owners);
    setDocs((prev) => [doc, ...prev]);
    setListState((prev) => (prev === "empty" ? "ready" : prev));
    start(doc.id, doc.ingestStatus);
    setUploadOpen(false);
    setToast("已提交「" + doc.title + "」，入库进度在行内轮询");
  }

  function handleUrlImport(payload: UrlPayload) {
    submitSeq.current += 1;
    const doc = toPayloadDoc(payload, submitSeq.current, spaces, owners);
    setDocs((prev) => [doc, ...prev]);
    setListState((prev) => (prev === "empty" ? "ready" : prev));
    start(doc.id, doc.ingestStatus);
    setUrlOpen(false);
    setToast("已抓取并提交「" + doc.title + "」");
  }

  return (
    <div
      className="kb-page"
      style={{ background: COLOR_CANVAS, color: COLOR_TEXT_PRIMARY }}
      data-testid="kb-documents-page"
      data-today={today}
      data-scenario={scenario}
    >
      <header className="kb-topbar">
        <div className="kb-brand">
          <span className="kb-brand-mark" aria-hidden="true">
            KB
          </span>
          <div>
            <div className="kb-brand-title">知识库管理</div>
            <div className="kb-brand-sub" style={{ color: COLOR_TEXT_MUTED }}>
              /kb/admin/documents · 空间树与文档列表
            </div>
          </div>
        </div>
        <div className="kb-topbar-meta" style={{ color: COLOR_TEXT_SECONDARY }}>
          <span data-testid="today-label">今天 {today}</span>
          <span className="kb-sep">·</span>
          <span data-testid="request-count">请求 {requestCount} 次</span>
        </div>
      </header>

      <div className="kb-shell">
        <aside className="kb-aside">
          <SpaceTree
            spaces={spaces}
            activeSpaceId={filters.spaceId}
            activeCategoryId={filters.categoryId}
            onSelectSpace={(spaceId) => setFilters((prev) => changeSpace(prev, spaceId))}
            onSelectCategory={(spaceId, categoryId) => setFilters((prev) => ({ ...changeSpace(prev, spaceId), categoryId }))}
          />
        </aside>

        <main className="kb-main">
          <section className="kb-toolbar" aria-label="筛选与操作">
            <div className="kb-toolbar-row">
              <div className="kb-filters">
                <div className="kb-filter">
                  <span className="kb-filter-label">类别</span>
                  <SelectField
                    testId="filter-category"
                    width={116}
                    value={filters.categoryId ?? ""}
                    options={categoryOptions}
                    onChange={(value) => setFilters((prev) => patchFilters(prev, { categoryId: value || null }))}
                  />
                </div>
                <div className="kb-filter">
                  <span className="kb-filter-label">负责人</span>
                  <SelectField
                    testId="filter-owner"
                    width={116}
                    value={filters.ownerId ?? ""}
                    options={ownerOptions}
                    onChange={(value) => setFilters((prev) => patchFilters(prev, { ownerId: value || null }))}
                  />
                </div>
                <div className="kb-filter">
                  <span className="kb-filter-label">状态</span>
                  <SelectField
                    testId="filter-status"
                    width={116}
                    value={filters.status ?? ""}
                    options={STATUS_OPTIONS}
                    onChange={(value) => setFilters((prev) => patchFilters(prev, { status: value || null }))}
                  />
                </div>
                <div className="kb-filter">
                  <span className="kb-filter-label">复审到期</span>
                  <SelectField
                    testId="filter-review"
                    width={116}
                    value={filters.review}
                    options={REVIEW_OPTIONS}
                    onChange={(value) => setFilters((prev) => patchFilters(prev, { review: value as DocFilterState["review"] }))}
                  />
                </div>
                <div className="kb-filter kb-filter-wide">
                  <span className="kb-filter-label">关键字</span>
                  <TextField
                    testId="filter-keyword"
                    placeholder="标题或类别"
                    value={filters.keyword}
                    onChange={(value) => setFilters((prev) => patchFilters(prev, { keyword: value }))}
                  />
                </div>
                <ActionButton
                  className="kb-btn-reset"
                  data-testid="filter-reset"
                  theme="default"
                  variant="text"
                  onClick={() => setFilters((prev) => clearFilters(prev))}
                >
                  清空筛选
                </ActionButton>
              </div>
              <div className="kb-actions">
                <ActionButton data-testid="open-url-import" theme="default" onClick={() => setUrlOpen(true)}>
                  从 URL 导入
                </ActionButton>
                <ActionButton data-testid="open-upload" theme="primary" onClick={() => setUploadOpen(true)}>
                  上传文档
                </ActionButton>
              </div>
            </div>
            <div className="kb-query-line" data-testid="query-preview" data-query={queryString}>
              <span className="kb-query-label" style={{ color: COLOR_TEXT_SECONDARY }}>
                当前查询
              </span>
              <code className="kb-query-code" data-testid="query-string">
                /api/v1/kb/documents{queryString || "（无筛选参数）"}
              </code>
              <span className="kb-query-count" data-testid="result-count" style={{ color: COLOR_TEXT_MUTED }}>
                共 {resultCount} 条 · 第 {filters.page} 页 / 共 {pageCount} 页
              </span>
            </div>
          </section>

          <section className="kb-content" aria-label="文档列表">
            {toast ? (
              <div className="kb-toast" data-testid="kb-toast" role="status">
                {toast}
                <ActionButton
                  className="kb-toast-close"
                  data-testid="toast-close"
                  theme="success"
                  variant="text"
                  shape="circle"
                  size="small"
                  aria-label="关闭提示"
                  onClick={() => setToast("")}
                >
                  ×
                </ActionButton>
              </div>
            ) : null}
            <DocTable
              docs={docs}
              listState={listState}
              today={today}
              ingestStatuses={statuses}
              pollingIds={polling}
              onReload={() => setReloadNonce((value) => value + 1)}
            />
            <div className="kb-footnote" style={{ color: COLOR_TEXT_MUTED }}>
              数据来自 mock 接口桩（GET /api/v1/kb/documents）；真实后端由 S2-WB 提供，本页只消费查询参数与响应结构。
              本次请求：<code data-testid="last-request-url">{requestUrl || "（未发起）"}</code>
            </div>
          </section>
        </main>
      </div>

      <UploadModal
        visible={uploadOpen}
        spaces={spaces}
        owners={owners}
        defaultSpaceId={filters.spaceId}
        onClose={() => setUploadOpen(false)}
        onSubmit={handleUpload}
      />
      <UrlImportModal
        visible={urlOpen}
        spaces={spaces}
        owners={owners}
        defaultSpaceId={filters.spaceId}
        onClose={() => setUrlOpen(false)}
        onSubmit={handleUrlImport}
      />
    </div>
  );
}

export type { IngestStatus };
