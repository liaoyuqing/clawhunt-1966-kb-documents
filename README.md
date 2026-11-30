# clawhunt-1966-kb-documents

会员空间平台 · 工作台「知识库管理页」`/kb/admin/documents`：左侧 **空间 > 类别** 两级树，右侧 8 列文档表格（标题、类别、负责人、可见范围徽标、状态、当前版本、下次复审日期、最近入库状态），筛选条（类别 / 负责人 / 状态 / 复审到期 7 天内、已逾期 / 关键字），上传弹窗与 URL 导入弹窗共用一套元数据表单，上传后按 3 秒间隔轮询入库阶段并在行内显示（连续未完成超过 3 跳后间隔退避到 6 秒，同时轮询不超过 3 篇）。

React 18 + TypeScript + TDesign React；后端接口全部走 mock 桩（`src/services/mockService.ts`），对应 `GET /api/v1/kb/documents`。

## 一、依赖与环境

- Node.js `>=20.19`（`package.json` 的 `engines` 已声明；建议 20.x / 22.x LTS）——全套检查在 **v22.23.5 LTS** 实测通过，另在 v26.13.1（Current，非 LTS）亦通过
- npm 10 及以上（实测 10.9.9 / 11.20.0）
- 无数据库、无外部服务、无第三方境外 SDK；不读取任何环境变量里的密钥
- 依赖：react 18.3.1 / react-dom 18.3.1 / tdesign-react 1.19.0；开发依赖：vite 7.3.8、vitest 3.2.7、typescript 5.9.3、@testing-library/react 16.3.3、playwright 1.65.1

安装（**首次运行必须先装 Chromium 浏览器内核**：`npm ci` 只装 JS 包，不会下载浏览器，缺了它 `npm run checks` 会在 screenshot 阶段报错）：

```bash
npm ci
npx playwright install chromium              # 首次运行；Linux CI 用 npx playwright install --with-deps chromium
```

预期输出：`added N packages in ...` 与 Chromium 下载完成的提示，无 ERESOLVE 报错。

## 二、运行

开发态：`npm run dev`，浏览器打开该命令打印的地址（默认端口 5196），路由为站点根路径。

构建与本地预览：

```bash
npm run build          # 产物在 dist/，预期 "✓ built in ..."
npm run serve          # 另开一个终端：把 dist/ 静态托管到 5196（脚本 scripts/serve.mjs）
```

**关于浏览器依赖**：`npm run checks` 的最后一步是 `scripts/screenshot.mjs`（Playwright 截图），**需要 Chromium 浏览器内核**，未执行 `npx playwright install chromium` 时会在 screenshot 阶段失败；其余步骤（`typecheck` / `test:run` / `build`）都是纯 Node，不依赖浏览器。

页面支持两个演示开关（只影响 mock 场景，不改变业务逻辑）：

| 参数 | 取值 | 说明 |
| --- | --- | --- |
| `state` | `ready` / `empty` / `loading` / `error` / `ingest-failed` | 列表级状态；`ingest-failed` 是「整表正常 + 一行入库失败」 |
| `today` | 纯日期，如 `2026-11-21` | 固定「今天」，让逾期判定可复现；默认 2026-11-21 |

## 三、测试与检查（逐条命令 + 预期输出）

```bash
npm run typecheck      # tsc --noEmit，预期无输出、EXIT=0
npm run test:run       # vitest run，预期 Test Files 7 passed / Tests 48 passed
npm run build          # vite build，预期 "✓ built in ..."、EXIT=0
```

一条命令跑完全部检查（跨平台，Node 实现；tsc → vitest → vite build → 起本地静态服务截图 → 生成日志，服务在脚本内自起自杀）：

```bash
npm run checks         # scripts/run-checks.mjs：Windows / Linux / macOS 通用
```

Windows 上也可用 `cmd /c scripts\run-checks.cmd` 等价复跑（该 .cmd 仅 Windows 可用）。

也可分步执行截图与机器可读日志（需先 `npm run build` 且 `npm run serve` 已在跑；`npm run serve` 默认端口 5196，可用 `PORT` 覆盖）：

```bash
npm run shots          # Playwright 真跑真截 14 张到 docs/screenshots/，同时写 shots/dom-evidence.json
npm run evidence:logs  # 由真实 DOM 取值 + 直接 import 纯函数，生成 docs/checks/*.log
```

三类日志已经随仓库提交，可直接对照：`docs/checks/01-typecheck.log`、`02-tests.log`、`03-build.log`、`04-shots.log`、`05-evidence-logs.log`。

## 四、目录

```
src/pages/kb/admin/documents/
  index.tsx            页面装配：筛选状态、列表请求、四态切换、两个弹窗的挂载
  SpaceTree.tsx        空间 > 类别 两级树（可折叠，含文档数）
  DocTable.tsx         8 列表格；列表级空/加载/报错 与 行级入库失败在此分岔渲染
  UploadModal.tsx      上传弹窗：拖拽/选择文件 + 共用元数据表单 + 提交闸门
  UrlImportModal.tsx   URL 导入弹窗：同一套元数据 + 来源地址只收 https 校验
  IngestProgress.tsx   行内入库阶段条（uploaded→parsing→chunking→embedding→ready/failed）
  MetaFields.tsx       两个弹窗共用的字段区
  metaForm.ts          字段定义、必填校验、payload 映射（纯函数，可单测）
  pageModel.ts         演示基准日、场景数据、提交后的乐观行
src/hooks/useIngestPolling.ts   入库轮询：递归 setTimeout + 按跳退避(3000→6000) + 并发上限 3/FIFO 补位 + 终态自停 + 卸载清理
src/utils/buildQueryParams.ts   筛选 -> 查询参数（纯函数）
src/utils/date.ts               逾期 / 即将到期 / 评审徽标（纯函数）
src/services/mockService.ts     接口桩：按查询参数过滤 + 排序，记录请求 URL
src/mock/{spaces,docs,owners}.json  全部虚构数据
tests/                         7 个 spec，48 条用例
docs/screenshots/              14 张 PNG
docs/checks/                   机器可读日志（固定字段：AC｜状态项｜期望值｜实测值｜证据文件）
scripts/                       serve / screenshot / evidence-logs / run-checks.mjs（跨平台一键复跑）
```

## 五、与后端的对接点（依赖 S2-WB 工作台框架）

- `GET /api/v1/kb/documents`：查询参数 `space_id, category_id, owner_id, status, review(7d|overdue), keyword, page, page_size`；响应 `{ items: KbDoc[], total }`。当前由 `src/services/mockService.ts` 提供，替换该文件的 `listDocuments` 即可接真接口。
- 上传 `POST /api/v1/kb/documents`（multipart + 元数据）与 URL 导入 `POST /api/v1/kb/documents/from-url`：本单只做到「校验通过后调用注入的 `onSubmit`」，payload 形状见 `metaForm.ts` 的 `FilePayload` / `UrlPayload`。
- 入库进度 `GET /api/v1/kb/documents/{id}/ingest`：本单以状态机模拟（`INGEST_SEQUENCE`），真实实现把 `useIngestPolling` 的 `plan` 换成该接口的返回值即可，轮询间隔、终态自停、卸载清理均已实现并测试。

## 六、数据与保密

mock 中的空间名、文档标题、负责人姓名、错误原因全部为虚构；不含任何真实企业或个人数据，交付物中不出现客户名称。