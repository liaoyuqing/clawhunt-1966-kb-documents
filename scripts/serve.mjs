/**
 * 静态托管 dist/：只在本机预览与截图时使用，不参与交付物运行链路。
 * 监听端口由 PORT 环境变量给，默认 5196；输出里打印的是基址，不含任何凭据。
 */
import { createServer } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import path from "node:path";

const PORT = Number(process.env.PORT ?? 5196);
const ROOT = path.resolve("dist");
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json; charset=utf-8",
};

const server = createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url ?? "/").split("?")[0]);
  let file = path.join(ROOT, urlPath === "/" ? "index.html" : urlPath);
  if (!existsSync(file) || statSync(file).isDirectory()) file = path.join(ROOT, "index.html");
  res.setHeader("Content-Type", MIME[path.extname(file)] ?? "application/octet-stream");
  createReadStream(file).pipe(res);
});
server.listen(PORT, () => {
  console.log("preview ready on port " + PORT);
});
