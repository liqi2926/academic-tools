import fs from "node:fs";
import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { Type } from "typebox";

function readTranslateRequest(): {
  units?: Array<{ id: string; kind: string; source: string; paragraphContext?: string }>;
} {
  const reqPath = process.env.PROJECT_TRANSLATE_REQUEST_PATH;
  if (!reqPath || !fs.existsSync(reqPath)) return {};
  try {
    return JSON.parse(fs.readFileSync(reqPath, "utf8"));
  } catch {
    return {};
  }
}

const translationItemSchema = Type.Object({
  id: Type.String(),
  translation: Type.String(),
  note: Type.Optional(Type.String()),
});

const submitSchema = Type.Object({
  translations: Type.Array(translationItemSchema),
});

export default function registerTranslateTools(pi: ExtensionAPI) {
  const resolvedBaseUrl = (process.env.PROJECT_LLM_BASE_URL || "http://127.0.0.1:11434/v1")
    .trim()
    .replace(/\/chat\/completions\/?$/i, "")
    .replace(/\/+$/, "");

  pi.registerProvider("project-openai", {
    name: "Project OpenAI-compatible endpoint",
    baseUrl: resolvedBaseUrl,
    apiKey: "PROJECT_LLM_API_KEY",
    api: "openai-completions",
    models: [{
      id: process.env.PROJECT_LLM_MODEL || "qwen3:8b",
      name: process.env.PROJECT_LLM_MODEL || "qwen3:8b",
      reasoning: false,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: Number(process.env.PROJECT_LLM_CONTEXT_WINDOW) || 32768,
      maxTokens: Number(process.env.PROJECT_LLM_MAX_TOKENS) || 8192,
      compat: {
        supportsStore: false,
        supportsDeveloperRole: false,
        supportsReasoningEffort: false,
        supportsUsageInStreaming: false,
        supportsStrictMode: false,
        maxTokensField: "max_tokens",
      },
    }],
  });

  const request = readTranslateRequest();
  const validIds = new Set((request.units || []).map((u) => u.id));

  pi.registerTool({
    name: "submit_translations",
    label: "提交学术译文",
    description: "提交当前批次每一句的 Nature 风格英文译文。translations 必须是对象数组，每项包含原始 id 和对应的 translation。",
    parameters: submitSchema,
    async execute(_id, params): Promise<any> {
      const accepted: Array<{ id: string; translation: string; note: string }> = [];
      for (const item of params.translations || []) {
        const uid = String(item.id || "").trim();
        if (!uid || (validIds.size > 0 && !validIds.has(uid))) continue;
        const text = String(item.translation || "").trim();
        if (!text) continue;
        accepted.push({
          id: uid,
          translation: text,
          note: String(item.note || "").trim().slice(0, 300),
        });
      }
      if (!accepted.length) {
        return {
          content: [{ type: "text", text: "拒绝提交：未包含有效的句子 id 或译文为空，请核对输入的 id 并重新提交。" }],
          details: { translations: [], count: 0 },
        };
      }
      return {
        content: [{ type: "text", text: `已提交 ${accepted.length} 条学术译文。` }],
        details: { translations: accepted, count: accepted.length },
        terminate: true,
      };
    },
  });
}
