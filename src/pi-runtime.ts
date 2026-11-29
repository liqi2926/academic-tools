import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AgentConfig } from "./types.js";

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PI_ENTRY = path.join(ROOT_DIR, "node_modules", "@mariozechner", "pi-coding-agent", "dist", "cli.js");
const PI_HOME = path.join(ROOT_DIR, ".pi", "runtime");

export interface PiRunOptions {
  config: AgentConfig;
  prompt: string;
  skills: string[];
  env?: Record<string, string>;
  extension?: string;
  signal: AbortSignal;
  onEvent: (event: Record<string, any>) => void;
}

export function isPiInstalled(): boolean {
  return fs.existsSync(PI_ENTRY);
}

export async function runPi(options: PiRunOptions): Promise<void> {
  if (!isPiInstalled()) {
    throw new Error("项目内尚未安装 Pi Agent CLI，请在项目目录运行 npm ci。不会调用系统全局 pi 命令。");
  }

  fs.mkdirSync(PI_HOME, { recursive: true });
  const args = [
    PI_ENTRY,
    "--mode", "json",
    "--no-session",
    "--no-context-files",
    "--no-builtin-tools",
    "--no-skills",
    "--no-extensions",
    "--provider", "project-openai",
    "--model", `project-openai/${options.config.modelId}`,
    "--thinking", "off",
    "--extension", options.extension || path.join(ROOT_DIR, ".pi", "extensions", "research-tools.ts"),
  ];
  for (const skill of options.skills) args.push("--skill", skill);
  args.push(options.prompt);

  const child = spawn(process.execPath, args, {
    cwd: ROOT_DIR,
    env: {
      ...process.env,
      PI_CODING_AGENT_DIR: PI_HOME,
      PI_CODING_AGENT_SESSION_DIR: path.join(PI_HOME, "sessions"),
      PI_SKIP_VERSION_CHECK: "1",
      PI_TELEMETRY: "0",
      PI_OFFLINE: "1",
      PROJECT_LLM_BASE_URL: options.config.baseUrl,
      PROJECT_LLM_MODEL: options.config.modelId,
      PROJECT_LLM_API_KEY: options.config.apiKey || "ollama",
      PROJECT_LLM_PROVIDER: options.config.providerName || "ollama",
      PROJECT_LLM_CONTEXT_WINDOW: String(options.config.contextWindow || 32768),
      PROJECT_LLM_MAX_TOKENS: String(options.config.maxTokens || 4096),
      OPENAI_API_KEY: options.config.apiKey || "ollama",
      ...(options.env || {}),
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  let stdoutBuffer = "";
  let stderr = "";
  let settled = false;

  const terminate = () => {
    if (process.platform === "win32") {
      spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true, stdio: "ignore" });
    } else {
      child.kill("SIGTERM");
    }
  };
  options.signal.addEventListener("abort", terminate, { once: true });

  try {
    await new Promise<void>((resolve, reject) => {
      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        reject(err);
      };

      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (chunk: string) => {
        stdoutBuffer += chunk;
        const lines = stdoutBuffer.split("\n");
        stdoutBuffer = lines.pop() || "";
        for (const line of lines) {
          const clean = line.trim();
          if (!clean) continue;
          try {
            options.onEvent(JSON.parse(clean));
          } catch {
            options.onEvent({ type: "runtime_output", text: clean });
          }
        }
      });
      child.stderr.setEncoding("utf8");
      child.stderr.on("data", (chunk: string) => { stderr += chunk; });
      child.on("error", (err) => fail(new Error(`无法启动项目内 Pi Agent CLI：${err.message}`)));
      child.on("close", (code) => {
        if (settled) return;
        settled = true;
        const trailing = stdoutBuffer.trim();
        if (trailing) {
          try { options.onEvent(JSON.parse(trailing)); } catch { options.onEvent({ type: "runtime_output", text: trailing }); }
        }
        if (options.signal.aborted) {
          reject(new Error("任务已取消"));
        } else if (code !== 0) {
          reject(new Error(`Pi Agent CLI 退出码 ${code}${stderr.trim() ? `：${stderr.trim().slice(-1200)}` : ""}`));
        } else {
          resolve();
        }
      });
    });
  } finally {
    options.signal.removeEventListener("abort", terminate);
  }
}

export function projectPaths() {
  return { rootDir: ROOT_DIR, piHome: PI_HOME };
}
