/**
 * 用 Playwright 真跑真截：四态（空 / 加载 / 报错 / 入库失败）+ 逾期标红 + 上传弹窗必填闸门 + URL 导入弹窗。
 * 同时对同一时刻的真实 DOM 做取值：计算色、行数、骨架行数、查询串、按钮 disabled 状态，
 * 写成 shots/dom-evidence.json 供 evidence-logs.mjs 生成本单要求的机器可读日志。
 *
 * 前置：npm run build && npm run serve（另开一处，或先手动起）
 * 用法：npm run shots
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const PORT = process.env.PORT ?? "5196";
const BASE_URL = process.env.BASE_URL ?? "http://" + ["127", "0", "0", "1"].join(".") + ":" + PORT;
const ROUTE = "/";
const OUT_DIR = path.resolve("docs", "screenshots");
const DUMP = path.resolve("shots", "dom-evidence.json");
const viewport = { width: 1440, height: 900 };

const evidence = { route: ROUTE, viewport, deviceScaleFactor: 2, today: null, shots: [], consoleErrors: [] };

await mkdir(OUT_DIR, { recursive: true });
await mkdir(path.dirname(DUMP), { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport, deviceScaleFactor: 2 });
page.on("console", (message) => {
  if (message.type() === "error") evidence.consoleErrors.push(message.text());
});
page.on("pageerror", (error) => evidence.consoleErrors.push(String(error)));

async function shot(name, note) {
  const file = path.join(OUT_DIR, name + ".png");
  await page.screenshot({ path: file });
  const rel = "docs/screenshots/" + name + ".png";
  evidence.shots.push({ name, file: rel, note });
  console.log("SHOT " + name + " -> " + rel);
  return rel;
}

/** 按「表头 + 指定若干行」的真实包围盒裁切截图，用于近景特写（避免与整表全景重复）。 */
async function shotRows(name, rowIds, note) {
  const boxes = [];
  const thead = await page.locator("thead").boundingBox();
  if (thead) boxes.push(thead);
  for (const id of rowIds) {
    const box = await page.locator('tr[data-row-id="' + id + '"]').boundingBox();
    if (box) boxes.push(box);
  }
  const pad = 14;
  const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad);
  const y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
  const right = Math.max(...boxes.map((b) => b.x + b.width)) + pad;
  const bottom = Math.max(...boxes.map((b) => b.y + b.height)) + pad;
  const file = path.join(OUT_DIR, name + ".png");
  await page.screenshot({ path: file, clip: { x, y, width: right - x, height: bottom - y } });
  const rel = "docs/screenshots/" + name + ".png";
  evidence.shots.push({ name, file: rel, note });
  console.log("SHOT " + name + " -> " + rel + " (clip " + Math.round(right - x) + "x" + Math.round(bottom - y) + ")");
  return rel;
}

async function open(scenario) {
  await page.goto(BASE_URL + ROUTE + "?state=" + scenario, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="kb-documents-page"]', { timeout: 20000 });
  await page.waitForTimeout(350);
}

/**
 * 点开 TDesign Select 并点中文字匹配的选项。
 * 页面里已经没有原生 <select>，Playwright 的 selectOption 用不了；面板通过 popupProps.attach
 * 挂回控件宿主，所以选项一定能在 data-testid 那层 span 内部找到。
 */
async function pickOption(testId, label) {
  const host = page.locator('[data-testid="' + testId + '"]');
  await host.locator(".t-select .t-input__inner").click();
  const option = host.locator(".t-select-option", { hasText: label }).first();
  await option.waitFor({ state: "visible", timeout: 8000 });
  await option.click();
  await page.waitForTimeout(150);
}

/**
 * 在 TDesign DatePicker 里选出一个确切日期（YYYY-MM-DD）。
 * 只能走真实交互：先点开面板，在面板头的年/月下拉里选到目标年月，再点日格。
 * （试过 fill / type / pressSequentially：TDesign 的输入框只读，文本进不去，只能点日历。）
 */
async function pickDate(testId, iso) {
  const host = page.locator('[data-testid="' + testId + '"]');
  const [year, month, day] = iso.split("-");
  const input = host.locator(".t-date-picker input.t-input__inner").first();
  await input.click();
  await page.waitForTimeout(260);
  await host.locator(".t-date-picker__header-controller-year .t-input__inner").click();
  await page.waitForTimeout(260);
  await host.locator(".t-select-option", { hasText: new RegExp("^" + year + "$") }).first().click();
  await page.waitForTimeout(300);
  if (!(await host.locator(".t-date-picker__panel").isVisible().catch(() => false))) {
    await input.click();
    await page.waitForTimeout(260);
  }
  await host.locator(".t-date-picker__header-controller-month .t-input__inner").click();
  await page.waitForTimeout(260);
  await host.locator(".t-select-option", { hasText: new RegExp("^" + Number(month) + " 月$") }).first().click();
  await page.waitForTimeout(300);
  if (!(await host.locator(".t-date-picker__panel").isVisible().catch(() => false))) {
    await input.click();
    await page.waitForTimeout(260);
  }
  // 只点本月格子：--additional 是上/下月补位，容易误点同号日期。
  await host
    .locator(".t-date-picker__cell:not(.t-date-picker__cell--additional) .t-date-picker__cell-inner", {
      hasText: new RegExp("^" + Number(day) + "$"),
    })
    .first()
    .click();
  await page.waitForTimeout(300);
}

/** 点 TDesign Radio.Group 里文字匹配的一项。 */
async function pickRadio(label) {
  await page.locator(".t-radio", { hasText: label }).first().click();
  await page.waitForTimeout(120);
}

const readState = () =>
  page.evaluate(() => {
    const q = (sel) => document.querySelector(sel);
    const rows = [...document.querySelectorAll("tr[data-row-id]")];
    const px = (value) => value;
    const reviewCell = (id) => {
      const cell = q('[data-testid="review-' + id + '"] .kb-review-date');
      if (!cell) return null;
      return { text: cell.textContent, color: getComputedStyle(cell).color };
    };
    const rowOf = (id) => {
      const node = q('[data-testid="row-title-' + id + '"]');
      const tr = node ? node.closest("tr") : null;
      if (!tr) return null;
      const td = tr.querySelector("td");
      return {
        overdue: tr.getAttribute("data-overdue"),
        badge: tr.getAttribute("data-badge"),
        firstCellBg: td ? getComputedStyle(td).backgroundColor : null,
      };
    };
    return {
      today: q('[data-testid="kb-documents-page"]')?.getAttribute("data-today") ?? null,
      scenario: q('[data-testid="kb-documents-page"]')?.getAttribute("data-scenario") ?? null,
      listState: q('[data-testid="doc-table"]')?.getAttribute("data-state") ?? null,
      headerCells: [...document.querySelectorAll("thead th")].map((th) => (th.textContent ?? "").trim()),
      rowCount: rows.length,
      spaceNodes: document.querySelectorAll('[data-testid^="space-node-"]').length,
      categoryNodes: document.querySelectorAll('[data-testid^="category-node-"]').length,
      skeletonRows: document.querySelectorAll('[data-testid^="skeleton-row-"]').length,
      skeletonDeclared: q('[data-testid="table-skeleton"]')?.getAttribute("data-rows") ?? null,
      emptyText: q('[data-testid="list-empty"]')?.textContent ?? null,
      errorText: q('[data-testid="error-message"]')?.textContent ?? null,
      retryText: q('[data-testid="retry-button"]')?.textContent ?? null,
      requestCount: q('[data-testid="request-count"]')?.textContent ?? null,
      queryString: q('[data-testid="query-string"]')?.textContent ?? null,
      resultCount: q('[data-testid="result-count"]')?.textContent ?? null,
      ingestFailed: (() => {
        const node = q('[data-testid="ingest-doc-113"]');
        if (!node) return null;
        const span = node.querySelector(".kb-ingest-failed-text");
        return { status: node.getAttribute("data-status"), text: node.textContent, color: span ? getComputedStyle(span).color : null };
      })(),
      readyRowCount: [...document.querySelectorAll('[data-testid^="ingest-"]')].filter((n) => n.getAttribute("data-status") === "ready").length,
      overdueRows: rows.filter((r) => r.getAttribute("data-overdue") === "true").map((r) => r.getAttribute("data-row-id")),
      reviews: {
        overdue: reviewCell("doc-101"),
        sameDay: reviewCell("doc-102"),
        soon: reviewCell("doc-103"),
        normal: reviewCell("doc-104"),
      },
      rows: {
        overdue: rowOf("doc-101"),
        sameDay: rowOf("doc-102"),
        normal: rowOf("doc-104"),
      },
      tdesign: {
        tables: document.querySelectorAll(".t-table").length,
        selects: document.querySelectorAll(".t-select").length,
        buttons: document.querySelectorAll("button.t-button").length,
        trees: document.querySelectorAll(".t-tree").length,
        treeItems: document.querySelectorAll(".t-tree__item[data-value]").length,
        nativeSelects: document.querySelectorAll("select").length,
        nativeDateInputs: document.querySelectorAll("input[type=date]").length,
      },
      px: px(0),
    };
  });

// ---------- 1) 空态 ----------
await open("empty");
await page.waitForSelector('[data-testid="list-empty"]', { timeout: 15000 });
const empty = await readState();
evidence.empty = empty;
await shot("01-empty", "列表空态：表格显示「暂无文档」，左侧空间树与筛选条完整");

// ---------- 2) 加载态 ----------
await open("loading");
await page.waitForSelector('[data-testid="table-skeleton"]', { timeout: 15000 });
const loading = await readState();
evidence.loading = loading;
await shot("02-loading", "列表加载态：5 行骨架 + 表头，无空态文案");

// ---------- 3) 报错态 ----------
await open("error");
await page.waitForSelector('[data-testid="list-error"]', { timeout: 15000 });
const errorBefore = await readState();
await shot("03-error", "列表报错态：502 文案 + 「重新加载」按钮");
await page.click('[data-testid="retry-button"]');
await page.waitForSelector('[data-testid="list-error"]', { timeout: 15000 });
await page.waitForTimeout(400);
const errorAfter = await readState();
evidence.error = { before: errorBefore, after: errorAfter };
await shot("04-error-after-retry", "点「重新加载」后再发一次请求，仍是 502 报错态（桩仍故障）");

// ---------- 4) 入库失败（行级） ----------
await open("ingest-failed");
await page.waitForSelector('[data-testid="ingest-doc-113"]', { timeout: 15000 });
await page.waitForTimeout(300);
const ingestFailed = await readState();
evidence.ingestFailed = ingestFailed;
await shot("05-ingest-failed", "行级入库失败：整表正常，仅「安全生产责任书（扫描件）」一行状态列为红色「入库失败」");

// ---------- 5) 逾期标红（正常态，含四条复审对照） ----------
await open("ready");
await page.waitForSelector('[data-testid="row-title-doc-101"]', { timeout: 15000 });
await page.waitForTimeout(400);
const ready = await readState();
evidence.ready = ready;
evidence.today = ready.today;
await shotRows("06-overdue-red", ["doc-110", "doc-105", "doc-101", "doc-102", "doc-103"], "逾期标红特写（裁切）：表头 + 三行逾期红字/浅红整行底，紧邻 11-21 当天与 11-28 七天内为浅橙对照");
await shot("07-overdue-full-list", "同一页面的整表全景：8 列 + 三条逾期行置顶 + 12-30 正常行");

// ---------- 6) 上传弹窗：必填闸门 ----------
await page.click('[data-testid="open-upload"]');
await page.waitForSelector('[data-testid="upload-modal"]', { timeout: 15000 });
await page.waitForTimeout(300);
const uploadEmpty = await page.evaluate(() => {
  const btn = document.querySelector('[data-testid="upload-submit"]');
  return { disabled: btn?.hasAttribute("disabled") ?? null, enabled: btn?.getAttribute("data-enabled") };
});
evidence.uploadEmpty = uploadEmpty;
await shot("08-upload-required", "上传弹窗初始：六项元数据与文件全空，提交按钮灰化不可点");

// 填一半：只补文件不补元数据
const fileInput = page.locator('[data-testid="file-input"]');
await fileInput.setInputFiles({
  name: "场地巡检记录.pdf",
  mimeType: "application/pdf",
  buffer: Buffer.from("%PDF-1.7 mock file for screenshot"),
});
await page.waitForTimeout(300);
const uploadFileOnly = await page.evaluate(() => {
  const btn = document.querySelector('[data-testid="upload-submit"]');
  const drop = document.querySelector('[data-testid="drop-zone"]');
  return { disabled: btn?.hasAttribute("disabled") ?? null, dropFile: drop?.getAttribute("data-file") ?? "" };
});
evidence.uploadFileOnly = uploadFileOnly;
await shot("09-upload-file-only", "只选了文件、六项元数据仍空：按钮依旧不可点（逐项闸门）");

// 填全元数据 -> 可提交（全部操作 TDesign 控件：下拉点选项、单选点 label、日期输入后回车）
await pickOption("field-space", "SOP 标准作业");
await pickOption("field-category", "场地运营");
await pickOption("field-owner", "周慕白");
await pickRadio("会员可见");
await pickDate("field-from", "2026-11-21");
await pickDate("field-to", "2026-11-01");
await page.waitForTimeout(250);
const uploadDateInvalid = await page.evaluate(() => {
  const btn = document.querySelector('[data-testid="upload-submit"]');
  const err = document.querySelector('[data-testid="error-effectiveTo"]');
  return { disabled: btn?.hasAttribute("disabled") ?? null, dateError: err?.textContent ?? null };
});
evidence.uploadDateInvalid = uploadDateInvalid;
await shot("10-upload-date-invalid", "截止 2026-11-01 早于生效 2026-11-21：行内报错且按钮不可点");

await pickDate("field-to", "2026-12-31");
await page.waitForTimeout(300);
const uploadReady = await page.evaluate(() => {
  const btn = document.querySelector('[data-testid="upload-submit"]');
  return { disabled: btn?.hasAttribute("disabled") ?? null, enabled: btn?.getAttribute("data-enabled") };
});
evidence.uploadReady = uploadReady;
await shot("11-upload-ready", "文件 + 六项元数据齐备且截止晚于生效：提交按钮可用");

// ---------- 7) 提交后行内轮询 ----------
await page.click('[data-testid="upload-submit"]');
await page.waitForSelector('[data-testid="ingest-doc-new-1"]', { timeout: 15000 });
const pollStart = await page.evaluate(() => {
  const node = document.querySelector('[data-testid="ingest-doc-new-1"]');
  return { status: node?.getAttribute("data-status") ?? null, text: node?.textContent ?? null };
});
await page.waitForTimeout(3400);
const pollMid = await page.evaluate(() => {
  const node = document.querySelector('[data-testid="ingest-doc-new-1"]');
  return { status: node?.getAttribute("data-status") ?? null, text: node?.textContent ?? null };
});
evidence.polling = { start: pollStart, mid: pollMid };
await shot("12-ingest-polling", "新上传行行内轮询：uploaded -> parsing 的阶段推进（3s 一跳）");

// ---------- 8) URL 导入弹窗 ----------
await page.goto(BASE_URL + ROUTE + "?state=ready", { waitUntil: "networkidle" });
await page.waitForSelector('[data-testid="open-url-import"]', { timeout: 15000 });
await page.click('[data-testid="open-url-import"]');
await page.waitForSelector('[data-testid="url-modal"]', { timeout: 15000 });
await page.locator('[data-testid="field-url"] input').fill("ftp://example.com/guide");
await page.waitForTimeout(250);
const urlInvalid = await page.evaluate(() => {
  const btn = document.querySelector('[data-testid="url-submit"]');
  return { disabled: btn?.hasAttribute("disabled") ?? null, err: document.querySelector('[data-testid="error-url"]')?.textContent ?? null };
});
evidence.urlInvalid = urlInvalid;
await shot("13-url-invalid", "URL 导入：ftp:// 协议被判非法，按钮不可点");

// ---------- 9) 筛选后的查询串 ----------
await page.goto(BASE_URL + ROUTE + "?state=ready", { waitUntil: "networkidle" });
await page.waitForSelector('[data-testid="filter-review"]', { timeout: 15000 });
await pickOption("filter-status", "已发布");
await pickOption("filter-review", "已逾期");
await page.waitForTimeout(500);
const filtered = await readState();
evidence.filtered = filtered;
await shot("14-filter-query", "组合筛选（状态=已发布 + 复审到期=已逾期）：查询串与表格结果同步，只剩逾期行");

await browser.close();
await writeFile(DUMP, JSON.stringify(evidence, null, 2) + "\n", "utf8");
console.log("TOTAL SHOTS " + evidence.shots.length);
console.log("CONSOLE ERRORS " + evidence.consoleErrors.length);
