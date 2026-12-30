import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const serverConfig = resolve(rootDir, "apps", "game-server", "wrangler.jsonc");
const webDir = resolve(rootDir, "apps", "web");
const wranglerBin = resolve(rootDir, "node_modules", "wrangler", "bin", "wrangler.js");
const viteBin = resolve(rootDir, "node_modules", "vite", "bin", "vite.js");

const SERVER_PORT = "8787";
const WEB_PORT = "5173";

/**
 * Starts the local Cloudflare Worker + SQLite Durable Object (`wrangler dev --local`)
 * and the Vite React frontend concurrently using Node directly (works even when
 * Windows PowerShell blocks `npm.ps1`).
 */
function startService(name, args, cwd, envOverrides = {}) {
  const child = spawn(process.execPath, args, {
    cwd,
    env: { ...process.env, ...envOverrides },
    stdio: ["ignore", "pipe", "pipe"],
  });

  const prefix = `[${name}]`;
  const pipeLines = (stream, target) => {
    let buffer = "";
    stream.on("data", (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (line.length > 0) target.write(`${prefix} ${line}\n`);
      }
    });
    stream.on("end", () => {
      if (buffer.length > 0) target.write(`${prefix} ${buffer}\n`);
    });
  };

  pipeLines(child.stdout, process.stdout);
  pipeLines(child.stderr, process.stderr);
  return child;
}

function killTree(child) {
  if (!child || child.killed || child.exitCode !== null) return;
  if (process.platform === "win32" && child.pid) {
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
    });
  } else {
    child.kill("SIGTERM");
  }
}

console.log("Starting TFI Cards local development environment...");
console.log(`  Game Homepage : http://localhost:${WEB_PORT}/`);
console.log(`  Dev Dashboard : http://localhost:${WEB_PORT}/dev01`);
console.log(`  Game Server   : http://localhost:${SERVER_PORT}/api/health`);
console.log(`  WS Echo Test  : ws://localhost:${SERVER_PORT}/ws/echo`);
console.log("Press Ctrl+C to stop both services.\n");

const server = startService(
  "server",
  [
    wranglerBin,
    "dev",
    "--config",
    serverConfig,
    "--local",
    "--port",
    SERVER_PORT,
    "--ip",
    "127.0.0.1",
  ],
  rootDir,
  { WRANGLER_SEND_METRICS: "false" }
);

const web = startService(
  "web",
  [viteBin, "--port", WEB_PORT, "--host", "localhost"],
  webDir
);

let shuttingDown = false;
function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  killTree(server);
  killTree(web);
  setTimeout(() => process.exit(exitCode), 250);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

server.on("exit", (code) => {
  if (!shuttingDown && code !== 0) {
    console.error(`[server] exited unexpectedly with code ${code}`);
    shutdown(code ?? 1);
  }
});

web.on("exit", (code) => {
  if (!shuttingDown && code !== 0) {
    console.error(`[web] exited unexpectedly with code ${code}`);
    shutdown(code ?? 1);
  }
});
