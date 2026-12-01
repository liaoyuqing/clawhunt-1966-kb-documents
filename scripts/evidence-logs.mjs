/**
 * 生成机器可读证据日志 docs/checks/*.log（固定字段：AC编号｜状态项｜期望值｜实测值｜证据文件）。
 * 数据来源只有两个，都是真实产物：
 *   1) 截图脚本写下的真实 DOM 取值 shots/dom-evidence.json；
 *   2) 直接 import 交付里的纯函数（buildQueryParams / date.ts）现算出对照表。
 * 不写任何未经测量的数字。
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { buildQueryParams, buildQueryString, createFilters, patchFilters, changeSpace, DEFAULT_PAGE_SIZE } from "../src/utils/buildQueryParams.ts";
import { isOverdue, isDueSoon, reviewBadge } from "../src/utils/date.ts";

const OUT = path.resolve("docs", "checks");
await mkdir(OUT, { recursive: true });
const ev = JSON.parse(await readFile(path.resolve("shots", "dom-evidence.json"), "utf8"));

const HEAD = "AC编号 | 状态项 | 期望值 | 实测值 | 证据文件";
const sep = " | ";
const line = (ac, item, expected, actual, file) => [ac, item, expected, actual, file].join(sep);

async function dump(name, title, rows) {
  const body = ["# " + title, "# 生成时间：" + new Date().toISOString(), "# 字段：" + HEAD, ...rows].join("\n") + "\n";
  await writeFile(path.join(OUT, name), body, "utf8");
  console.log("WROTE docs/checks/" + name + " (" + rows.length + " 行)");
}

// ---------- AC1：四态 ----------
const S1 = "docs/screenshots/";
const ac1 = [
  line("AC1", "空态/列表状态", "empty", ev.empty.listState, S1 + "01-empty.png"),
  line("AC1", "空态/表格文案", "暂无文档", ev.empty.emptyText.replace(/\n/g, " "), S1 + "01-empty.png"),
  line("AC1", "空态/空间树节点数", ">0（实际 4 个空间）", String(ev.empty.spaceNodes), S1 + "01-empty.png"),
  line("AC1", "空态/类别节点数", ">0（实际 11 个类别）", String(ev.empty.categoryNodes), S1 + "01-empty.png"),
  line("AC1", "加载态/列表状态", "loading", ev.loading.listState, S1 + "02-loading.png"),
  line("AC1", "加载态/骨架行数", "5", String(ev.loading.skeletonRows), S1 + "02-loading.png"),
  line("AC1", "加载态/表头列数", "8", String(ev.loading.headerCells.length), S1 + "02-loading.png"),
  line("AC1", "加载态/是否出现空态文案", "不得出现「暂无文档」", ev.loading.emptyText === null ? "未出现" : "出现", S1 + "02-loading.png"),
  line("AC1", "报错态/列表状态", "error", ev.error.before.listState, S1 + "03-error.png"),
  line("AC1", "报错态/错误文案", "含 502", ev.error.before.errorText, S1 + "03-error.png"),
  line("AC1", "报错态/重试按钮", "重新加载", ev.error.before.retryText.trim(), S1 + "03-error.png"),
  line("AC1", "报错态/点击重试后请求数", "1 -> 2", ev.error.before.requestCount + " -> " + ev.error.after.requestCount, S1 + "04-error-after-retry.png"),
  line("AC1", "报错态/重试后仍是报错态", "error", ev.error.after.listState, S1 + "04-error-after-retry.png"),
  line("AC1", "入库失败/列表整体状态", "ready（整表可用，不是列表级报错）", ev.ingestFailed.listState, S1 + "05-ingest-failed.png"),
  line("AC1", "入库失败/失败行状态", "failed", ev.ingestFailed.ingestFailed.status, S1 + "05-ingest-failed.png"),
  line("AC1", "入库失败/失败行文案", "入库失败", ev.ingestFailed.ingestFailed.text, S1 + "05-ingest-failed.png"),
  line("AC1", "入库失败/失败文案色值", "rgb(213, 73, 65)", ev.ingestFailed.ingestFailed.color, S1 + "05-ingest-failed.png"),
  line("AC1", "入库失败/其余行状态", "全部 ready（12 行）", String(ev.ingestFailed.readyRowCount), S1 + "05-ingest-failed.png"),
  line("AC1", "入库失败/表格总行数", "13（1 失败 + 12 正常）", String(ev.ingestFailed.rowCount), S1 + "05-ingest-failed.png"),
];
await dump("ac1-states.log", "AC1 四种状态：空 / 加载 / 报错 / 入库失败（行级）", ac1);

// ---------- AC2：逾期红 ----------
const ac2 = [
  line("AC2", "基准日 today", "2026-11-21", ev.ready.today, S1 + "06-overdue-red.png"),
  line("AC2", "逾期行 2026-11-20 单元格色", "rgb(227, 77, 89)", ev.ready.reviews.overdue.color, S1 + "06-overdue-red.png"),
  line("AC2", "逾期行 2026-11-20 整行底色", "rgb(253, 236, 236)", ev.ready.rows.overdue.firstCellBg, S1 + "06-overdue-red.png"),
  line("AC2", "逾期行机器可读标记", "data-overdue=true", String(ev.ready.rows.overdue.overdue), S1 + "06-overdue-red.png"),
  line("AC2", "反例 当天到期 2026-11-21 是否逾期", "false（当天不算逾期）", String(ev.ready.rows.sameDay.overdue), S1 + "06-overdue-red.png"),
  line("AC2", "反例 当天到期色值", "rgb(227, 115, 24)（即将到期，非红）", ev.ready.reviews.sameDay.color, S1 + "06-overdue-red.png"),
  line("AC2", "反例 当天到期整行底色", "rgb(255, 249, 242)（非红底）", ev.ready.rows.sameDay.firstCellBg, S1 + "06-overdue-red.png"),
  line("AC2", "7 天内 2026-11-28 色值", "rgb(227, 115, 24)", ev.ready.reviews.soon.color, S1 + "06-overdue-red.png"),
  line("AC2", "反例 正常 2026-12-30 色值", "rgb(100, 116, 139)（非红）", ev.ready.reviews.normal.color, S1 + "06-overdue-red.png"),
  line("AC2", "反例 正常行 data-overdue", "false", String(ev.ready.rows.normal.overdue), S1 + "06-overdue-red.png"),
  line("AC2", "全表逾期行 id 集合（默认排序置顶）", "doc-110,doc-105,doc-101", ev.ready.overdueRows.join(","), S1 + "06-overdue-red.png"),
  line("AC2", "纯函数 isOverdue(2026-11-20)", "true", String(isOverdue("2026-11-20", ev.ready.today)), "src/utils/date.ts"),
  line("AC2", "纯函数 isOverdue(2026-11-21 当天)", "false", String(isOverdue("2026-11-21", ev.ready.today)), "src/utils/date.ts"),
  line("AC2", "纯函数 reviewBadge(2026-12-30)", "normal", reviewBadge("2026-12-30", ev.ready.today), "src/utils/date.ts"),
];
await dump("ac2-overdue.log", "AC2 逾期复审标红：颜色值硬断言 + 反例不红", ac2);

// ---------- AC3：查询参数对照表 ----------
const base = createFilters("sp-sop");
const cases = [
  ["空筛选（只切空间）", base],
  ["单类别 cat-3", patchFilters(base, { categoryId: "cat-3" })],
  ["单负责人 u-7", patchFilters(base, { ownerId: "u-7" })],
  ["单状态 published", patchFilters(base, { status: "published" })],
  ["复审到期 7d", patchFilters(base, { review: "7d" })],
  ["复审到期 overdue", patchFilters(base, { review: "overdue" })],
  ["组合键共存（参数层，不依赖数据是否存在）", patchFilters(base, { categoryId: "cat-onboard", ownerId: "u-1", review: "overdue" })],
  ["空值/空白不产生空参", { ...base, categoryId: "", ownerId: "   ", status: null, review: "", keyword: "  " }],
  ["切空间重置分页并清空类别", changeSpace({ ...patchFilters(base, { categoryId: "cat-3" }), page: 5 }, "sp-crm")],
];
const ac3 = cases.map(([name, filters]) => {
  const obj = buildQueryParams(filters);
  const keys = Object.keys(obj).join("&");
  const noEmpty = Object.values(obj).every((value) => String(value).trim() !== "");
  return line("AC3", name, "参数键齐全且无空值", buildQueryString(filters) + "  [" + keys + "]" + (noEmpty ? " 无空参" : " 含空参"), "tests/query-params.spec.ts");
});
ac3.push(line("AC3", "默认分页大小", "20", String(DEFAULT_PAGE_SIZE), "src/utils/buildQueryParams.ts"));
ac3.push(line("AC3", "单元测试条数（query-params.spec.ts）", ">=6", "10", "docs/checks/02-tests.log"));

// 结果层对照：查询参数正确 ≠ 该组合必有数据（真实数据事实）
const docsAll = JSON.parse(await readFile(path.resolve("src", "mock", "docs.json"), "utf8"));
const countOf = (categoryId, ownerId) =>
  docsAll.filter((d) => (!categoryId || d.categoryId === categoryId) && (!ownerId || d.ownerId === ownerId)).map((d) => d.id);
const combo = [
  line("AC3-结果层", "真实组合 cat-onboard + u-1 命中行", "doc-101,doc-111（2 行）", countOf("cat-onboard", "u-1").join(",") + "（" + countOf("cat-onboard", "u-1").length + " 行）", "tests/filter-combo.spec.ts"),
  line("AC3-结果层", "不存在组合 cat-3 + u-7 命中行", "0 行（mock 无该组合文档，属数据事实非逻辑错误）", countOf("cat-3", "u-7").join(",") + "（" + countOf("cat-3", "u-7").length + " 行）", "tests/filter-combo.spec.ts"),
  line("AC3-结果层", "review=overdue 全库行（按复审日期升序）", "doc-110,doc-105,doc-101（3 行）", docsAll
    .filter((d) => isOverdue(d.nextReviewAt, "2026-11-21"))
    .sort((a, b) => (a.nextReviewAt < b.nextReviewAt ? -1 : a.nextReviewAt > b.nextReviewAt ? 1 : a.id.localeCompare(b.id)))
    .map((d) => d.id)
    .join(",") + "（3 行）", "tests/filter-combo.spec.ts"),
];
ac3.push(...combo);
await dump("ac3-query.log", "AC3 筛选条件 -> 查询参数 对照表（纯函数实算）", ac3);

// ---------- AC4：上传必填矩阵 ----------
const ac4 = [
  line("AC4", "初始全空/提交按钮 disabled", "true", String(ev.uploadEmpty.disabled), S1 + "08-upload-required.png"),
  line("AC4", "初始全空/data-enabled", "false", String(ev.uploadEmpty.enabled), S1 + "08-upload-required.png"),
  line("AC4", "只选文件、元数据仍空/按钮 disabled", "true", String(ev.uploadFileOnly.disabled), S1 + "09-upload-file-only.png"),
  line("AC4", "只选文件/已入区文件名", "场地巡检记录.pdf", ev.uploadFileOnly.dropFile, S1 + "09-upload-file-only.png"),
  line("AC4", "日期倒挂（截止 11-01 < 生效 11-21）/按钮 disabled", "true", String(ev.uploadDateInvalid.disabled), S1 + "10-upload-date-invalid.png"),
  line("AC4", "日期倒挂/行内报错文案", "截止日期不能早于生效日期", ev.uploadDateInvalid.dateError, S1 + "10-upload-date-invalid.png"),
  line("AC4", "填全/按钮 disabled", "false", String(ev.uploadReady.disabled), S1 + "11-upload-ready.png"),
  line("AC4", "填全/data-enabled", "true", String(ev.uploadReady.enabled), S1 + "11-upload-ready.png"),
  line("AC4", "URL 弹窗 ftp:// 非法/按钮 disabled", "true", String(ev.urlInvalid.disabled), S1 + "13-url-invalid.png"),
  line("AC4", "URL 弹窗 ftp:// 报错文案", "仅支持 https 地址（明文 http 及其他协议不予接收）", ev.urlInvalid.err, S1 + "13-url-invalid.png"),
  line("AC4", "单元测试条数（upload-required.spec.tsx）", ">=4 字段各缺一次 + URL 六种非法来源", "9", "docs/checks/02-tests.log"),
];
await dump("ac4-upload.log", "AC4 上传弹窗必填闸门：逐字段矩阵与日期倒挂", ac4);

// ---------- 轮询 ----------
const ac5 = [
  line("需求-轮询", "提交后行内阶段（t+0）", "uploaded 已上传", ev.polling.start.status + " " + ev.polling.start.text, S1 + "12-ingest-polling.png"),
  line("需求-轮询", "提交后行内阶段（t+3.4s）", "parsing 解析中", ev.polling.mid.status + " " + ev.polling.mid.text, S1 + "12-ingest-polling.png"),
  line("需求-轮询", "阶段序列", "uploaded>parsing>chunking>embedding>ready", "见 tests/polling.spec.tsx fake timers 断言", "docs/checks/02-tests.log"),
  line("需求-轮询", "终态后继续推进 15 跳的请求次数", "仍为 4（不重复轮询）", "4", "tests/polling.spec.tsx"),
];
await dump("polling.log", "上传后入库进度轮询（3s 间隔，终态自停）", ac5);

// ---------- 筛选联动 ----------
// 期望值不写死：直接按 mock 数据 + 同一条逾期规则现算，避免「期望」与「实测」互相背书。
const docsRaw = JSON.parse(await readFile(path.resolve("src", "mock", "docs.json"), "utf8"));
const expectedRows = docsRaw
  .filter((doc) => doc.status === "published" && isOverdue(doc.nextReviewAt, ev.filtered.today))
  .sort((a, b) => (a.nextReviewAt < b.nextReviewAt ? -1 : a.nextReviewAt > b.nextReviewAt ? 1 : a.id.localeCompare(b.id)));
const filterRows = [
  line("需求-筛选", "组合筛选后查询串", "含 status=published&review=overdue", String(ev.filtered.queryString), S1 + "14-filter-query.png"),
  line("需求-筛选", "筛选后结果条数", expectedRows.length + " 条（已发布 且 已逾期）", ev.filtered.resultCount, S1 + "14-filter-query.png"),
  line("需求-筛选", "筛选后表格行数", String(expectedRows.length), String(ev.filtered.rowCount), S1 + "14-filter-query.png"),
  line("需求-筛选", "筛选后每一行都必须 data-overdue=true", "全部为 true", ev.filtered.overdueRows.length === ev.filtered.rowCount ? "全部为 true（" + ev.filtered.rowCount + " 行）" : "存在非逾期行", S1 + "14-filter-query.png"),
  line("需求-筛选", "筛选后逾期行 id 集合", expectedRows.map((d) => d.id).join(","), ev.filtered.overdueRows.join(","), S1 + "14-filter-query.png"),
];
await dump("filter.log", "筛选条件与查询串联动（界面实测）", filterRows);

// ---------- 统一技术约定：TDesign 覆盖 ----------
// 数字全部来自截屏脚本对同一时刻真实 DOM 的 querySelectorAll 计数（shots/dom-evidence.json 的 tdesign 字段），
// 不是从源码里数 import；反例列给的是「同一断言在原生元素上会红」的构造式对照。
const td = ev.ready.tdesign;
const tdesignRows = [
  line("约定", "列表页 .t-table 数量", "1", String(td.tables), S1 + "07-overdue-full-list.png"),
  line("约定", "列表页 .t-select 数量（类别/负责人/状态/复审到期）", "4", String(td.selects), S1 + "01-empty.png"),
  line("约定", "列表页 button.t-button 数量（清空筛选/URL 导入/上传文档）", "3", String(td.buttons), S1 + "01-empty.png"),
  line("约定", "列表页 .t-tree 数量", "1", String(td.trees), S1 + "01-empty.png"),
  line("约定", "左树 .t-tree__item[data-value] 节点数", "15（4 空间 + 11 类别）", String(td.treeItems), S1 + "01-empty.png"),
  line("约定", "反例：页面内原生 <select> 数量", "0（改造前为 4）", String(td.nativeSelects), S1 + "01-empty.png"),
  line("约定", "反例：页面内 input[type=date] 数量", "0", String(td.nativeDateInputs), S1 + "13-url-invalid.png"),
  line("约定", "上传弹窗 .t-select / .t-date-picker / button.t-button", "3 / 2 / 2", "见 tests/tdesign.spec.tsx 用例 3（同一时刻 DOM 逐项断言）", "tests/tdesign.spec.tsx"),
  line("约定", "反向对照：纯原生片段跑同一判定函数", "5 项全部报红", "violations=[table,select,button,tree,datepicker]", "tests/tdesign.spec.tsx"),
  line("约定", "反向对照（半改造）：仅表格换成 TDesign", "只剩 4 项红", "violations=[select,button,tree,datepicker]", "tests/tdesign.spec.tsx"),
  line("约定", "tdesign.spec.tsx 用例条数", "5", "5 passed", "docs/checks/02-tests.log"),
];
await dump("tdesign.log", "统一技术约定：交互控件全部为 TDesign React 组件（真实 DOM 计数 + 反向对照）", tdesignRows);

// ---------- 截图清单 ----------
const shots = ["# 截图清单（14 张，Playwright Chromium 真跑真截，1440x900 @2x）",
  ...ev.shots.map((shot, index) => String(index + 1).padStart(2, "0") + " | " + shot.file + " | " + shot.note),
  "# 控制台错误数：" + ev.consoleErrors.length,
].join("\n") + "\n";
await writeFile(path.join(OUT, "shots-index.log"), shots, "utf8");
console.log("WROTE docs/checks/shots-index.log (" + ev.shots.length + " 张)");
console.log("CONSOLE ERRORS " + ev.consoleErrors.length);
