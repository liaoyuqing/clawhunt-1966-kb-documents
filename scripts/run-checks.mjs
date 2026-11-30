/**
 * 跨平台一键复跑（等价于 scripts/run-checks.cmd，但只用 Node + npm，Windows / Linux / macOS 通用）。
 * 步骤：tsc --noEmit -> vitest run -> vite build -> 起 scripts/serve.mjs 静态服务 -> screenshot.mjs
 *       -> 杀掉静态服务 -> evidence-logs.mjs -> 汇总写 docs/checks/00-run-summary.log。
 * 用法：npm run checks
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import net from "node:net";
import http from "node:http";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const CHECKS = path.join(ROOT, "docs", "checks");
mkdirSync(CHECKS, { recursive: true });

const summary = [];
function say(line) { process.stdout.write(line + "\n"); summary.push(line); }

/** 用当前 node 直接跑本地 bin，不经 shell，因此没有 cmd / powershell 依赖。 */
function runNode(args, logFile, env) {
  return new Promise((resolve) => {
    const out = [];
    const child = spawn(process.execPath, args, { cwd: ROOT, env: Object.assign({}, process.env, env || {}), stdio: ["ignore", "pipe", "pipe"] });
    child.stdout.on("data", (b) => out.push(b));
    child.stderr.on("data", (b) => out.push(b));
    child.on("close", (code) => {
      const text = Buffer.concat(out).toString("utf8");
      if (logFile) { try { writeFileSync(logFile, text, "utf8"); } catch (e) {} }
      resolve({ code: code === null ? 1 : code, text });
    });
  });
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(false));
    srv.once("listening", () => srv.close(() => resolve(true)));
    srv.listen(port, "127.0.0.1");
  });
}

async function pickPort(start) {
  for (let p = start; p < start + 20; p++) { if (await isPortFree(p)) return p; }
  return start;
}

function waitReady(port, deadlineMs) {
  const end = Date.now() + deadlineMs;
  return new Promise((resolve) => {
    const tick = () => {
      const req = http.get({ host: "127.0.0.1", port: port, path: "/", timeout: 1500 }, (res) => {
        res.resume();
        resolve(true);
      });
      req.on("error", () => { if (Date.now() > end) resolve(false); else setTimeout(tick, 200); });
      req.on("timeout", () => { req.destroy(); if (Date.now() > end) resolve(false); else setTimeout(tick, 200); });
    };
    tick();
  });
}

/** 起静态服务；端口被占或起不来时换端口重试一次。返回 { child, port } 或抛错。 */
async function startServer(preferredPort) {
  const tried = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const port = await pickPort(preferredPort + attempt);
    tried.push(port);
    const child = spawn(process.execPath, ["scripts/serve.mjs"], { cwd: ROOT, env: Object.assign({}, process.env, { PORT: String(port) }), stdio: ["ignore", "ignore", "pipe"] });
    let exited = false;
    child.on("exit", () => { exited = true; });
    const ok = await waitReady(port, 12000);
    if (ok && !exited) return { child: child, port: port };
    try { child.kill(); } catch (e) {}
  }
  throw new Error("静态服务启动失败，尝试端口: " + tried.join(", "));
}

function stopServer(child) {
  return new Promise((resolve) => {
    if (!child || child.exitCode !== null) return resolve();
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    child.once("exit", finish);
    try { child.kill("SIGTERM"); } catch (e) {}
    setTimeout(() => {
      if (child.exitCode === null) { try { child.kill("SIGKILL"); } catch (e) {} }
      setTimeout(finish, 800);
    }, 1500);
  });
}

function grep(file, needles) {
  const out = [];
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (needles.some((n) => line.indexOf(n) >= 0)) out.push(line.replace(/\s+$/, ""));
  }
  return out;
}

async function main() {
  say("# run-checks summary (npm run checks -> node scripts/run-checks.mjs)");
  say("# self-contained: starts its own static server, kills it at the end (Node only, cross-platform)");

  const tc = await runNode(["node_modules/typescript/bin/tsc", "--noEmit"], path.join(CHECKS, "01-typecheck.log"));
  say("tsc --noEmit EXIT=" + tc.code);

  const vt = await runNode(["node_modules/vitest/vitest.mjs", "run"], path.join(CHECKS, "02-tests.log"));
  say("vitest run EXIT=" + vt.code);

  const bd = await runNode(["node_modules/vite/bin/vite.js", "build"], path.join(CHECKS, "03-build.log"));
  say("vite build EXIT=" + bd.code);

  let server = null;
  let sh = { code: 1 };
  try {
    server = await startServer(5296);
    say("# static server on port " + server.port + " (pid " + server.child.pid + ")");
    sh = await runNode(["scripts/screenshot.mjs"], path.join(CHECKS, "04-shots.log"), { PORT: String(server.port) });
  } catch (e) {
    writeFileSync(path.join(CHECKS, "04-shots.log"), String((e && e.message) || e) + "\n", "utf8");
  } finally {
    await stopServer(server && server.child);
  }
  say("screenshot EXIT=" + sh.code);

  const ev = await runNode(["scripts/evidence-logs.mjs"], path.join(CHECKS, "05-evidence-logs.log"));
  say("evidence-logs EXIT=" + ev.code);

  for (const line of grep(path.join(CHECKS, "02-tests.log"), ["Test Files", "Tests "])) say(line);
  for (const line of grep(path.join(CHECKS, "04-shots.log"), ["TOTAL SHOTS", "CONSOLE ERRORS"])) say(line);
  for (const line of grep(path.join(CHECKS, "05-evidence-logs.log"), ["WROTE"])) say(line);

  const done = "done TC=" + tc.code + " VT=" + vt.code + " BD=" + bd.code + " SH=" + sh.code + " EV=" + ev.code;
  say(done);
  writeFileSync(path.join(CHECKS, "00-run-summary.log"), summary.join("\n") + "\n", "utf8");
  process.stdout.write(done + "\n");
  const bad = tc.code || vt.code || bd.code || sh.code || ev.code;
  process.exitCode = bad ? 1 : 0;
}

main().catch((e) => { process.stderr.write(String((e && e.stack) || e) + "\n"); process.exitCode = 1; });