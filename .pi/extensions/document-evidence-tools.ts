import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import fs from "node:fs";
import { Type } from "typebox";
import { runAcademicWebSearch } from "../../src/search.ts";

function readDocumentRequest(): any {
  const requestPath = process.env.PROJECT_DOCUMENT_REQUEST_PATH;
  if (!requestPath) return {};
  try { return JSON.parse(fs.readFileSync(requestPath, "utf8")); }
  catch { return {}; }
}

export default function registerDocumentEvidenceTools(pi: ExtensionAPI) {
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
      maxTokens: Number(process.env.PROJECT_LLM_MAX_TOKENS) || 4096,
      compat: { supportsStore: false, supportsDeveloperRole: false, supportsReasoningEffort: false, supportsUsageInStreaming: false, supportsStrictMode: false, maxTokensField: "max_tokens" },
    }],
  });

  const hits = new Map<string, Record<string, any>>();
  const counter = { next: 1 };
  const documentMode = process.env.PROJECT_DOCUMENT_MODE;
  const request = readDocumentRequest();
  const registerSearchTool = documentMode === "search";

  if (documentMode === "search") pi.registerTool({
    name: "get_document_tasks",
    label: "读取待检索论据",
    description: "分批读取已确认的逐句任务和对应段落上下文。每页最多三项，offset 逐次增加，直到 hasMore 为 false。",
    parameters: Type.Object({ offset: Type.Number({ minimum: 0 }), limit: Type.Optional(Type.Number({ minimum: 1, maximum: 3 })) }),
    async execute(_id, params) {
      const tasks: Array<{ id: string; paragraphId: string; text: string; reason: string }> = request.tasks || [];
      const paragraphs: Array<{ id: string; text: string }> = request.paragraphs || [];
      const offset = Math.max(0, Math.floor(params.offset));
      const limit = Math.min(Math.max(Math.floor(params.limit || 3), 1), 3);
      const items = tasks.slice(offset, offset + limit).map((task) => ({
        ...task,
        paragraphContext: paragraphs.find(({ id }) => id === task.paragraphId)?.text || "",
      }));
      return { content: [{ type: "text", text: JSON.stringify({ tasks: items, nextOffset: offset + items.length, hasMore: offset + items.length < tasks.length, total: tasks.length }) }], details: { count: items.length, nextOffset: offset + items.length, hasMore: offset + items.length < tasks.length } };
    },
  });

  if (registerSearchTool) pi.registerTool({
    name: "academic_search",
    label: "检索学术论据",
    description: "为一个具体论据检索 OpenAlex、arXiv 与 Crossref 学术论文。必须先检索，再引用实际结果。",
    parameters: Type.Object({
      query: Type.String(),
      region: Type.Optional(Type.Union([Type.Literal("all"), Type.Literal("domestic"), Type.Literal("international")])),
      yearFrom: Type.Optional(Type.Number()),
      maxResults: Type.Optional(Type.Number()),
    }),
    async execute(_id, params, signal, _onUpdate, context) {
      const localSeen = new Set<string>();
      const localCounter = { next: 1 };
      const result = await runAcademicWebSearch({
        query: params.query,
        region: params.region || "all",
        yearFrom: params.yearFrom,
        maxResults: Math.min(Math.max(params.maxResults || 6, 3), 12),
        qualityMode: "high",
      }, localSeen, localCounter, signal);
      for (const hit of result.hits) {
        hit.hitId = `S${counter.next++}`;
        hits.set(hit.hitId.toUpperCase(), hit);
      }
      return {
        content: [{ type: "text", text: `${result.hits.length} 篇候选论文（${result.sourcesUsed.join("、") || "学术源"}）${result.warnings.length ? `；检索提示：${result.warnings.join("；")}` : ""}\n${result.hits.map((hit) => `[${hit.hitId}] ${hit.title}\n作者：${hit.authors.join(", ") || "未提供"} | 年份：${hit.year} | 来源：${hit.venue} | 同行评审：${hit.isPeerReviewed ? "是" : "否"}\n摘要：${hit.abstract || "无摘要"}\nURL：${hit.url}`).join("\n\n") || "未找到新论文，请更换关键词或保留无引用结果。"}` }],
        details: { hitsCount: result.hits.length, sources: result.sourcesUsed, sessionId: context.sessionManager.getSessionId() },
      };
    },
  });

  pi.registerTool({
    name: "submit_document_evidence",
    label: "提交文献证据",
    description: "提交原文论据的引文；每个任务最多两个真实检索 hitId。无直接证据时留空并说明原因。",
    parameters: Type.Object({
      results: Type.Array(Type.Object({
        taskId: Type.String(),
        hitIds: Type.Array(Type.String()),
        note: Type.String(),
      })),
    }),
    async execute(_id, params) {
      const request: { tasks?: Array<{ id: string; paragraphId: string; text: string }> } = readDocumentRequest();
      const tasks = request.tasks || [];
      const taskIds = new Set(tasks.map((task) => task.id));
      const results = [];
      const rejected: string[] = [];
      for (const item of params.results) {
        if (!taskIds.has(item.taskId)) continue;
        const citationIds = [...new Set(item.hitIds.map((id) => id.toUpperCase()))].slice(0, 2);
        const citations = citationIds.flatMap((id) => {
          const hit = hits.get(id);
          if (!hit) {
            rejected.push(`${item.taskId}:${id}`);
            return [];
          }
          return [{
            hitId: hit.hitId,
            title: String(hit.title || ""),
            year: String(hit.year || ""),
            authors: (hit.authors || []).join(", "),
            url: /^https?:\/\//i.test(hit.url) ? hit.url : "",
          }];
        });
        results.push({ taskId: item.taskId, citations, note: item.note.slice(0, 500) });
      }
      return {
        content: [{ type: "text", text: `已校验并提交 ${results.length} 条论据结果。${rejected.length ? `无效来源已丢弃：${rejected.join(", ")}` : ""}` }],
        details: { results },
      };
    },
  });
}
