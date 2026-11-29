import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { Type } from "typebox";
import { runAcademicWebSearch } from "../../src/search.ts";

export default function registerEvidenceTools(pi: ExtensionAPI) {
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

  const hits: Array<Record<string, any>> = [];
  const seen = new Set<string>();
  const counter = { next: 1 };

  pi.registerTool({
    name: "academic_search",
    label: "检索学术证据",
    description: "检索 OpenAlex、arXiv 与 Crossref 中与论点相关的真实学术论文。需要时以不同关键词、年份或地区多轮搜索。",
    parameters: Type.Object({
      query: Type.String(),
      region: Type.Optional(Type.Union([Type.Literal("all"), Type.Literal("domestic"), Type.Literal("international")])),
      yearFrom: Type.Optional(Type.Number()),
      maxResults: Type.Optional(Type.Number()),
    }),
    async execute(_id, params, signal) {
      const result = await runAcademicWebSearch({
        query: params.query,
        region: params.region || "all",
        yearFrom: params.yearFrom,
        maxResults: Math.min(Math.max(params.maxResults || 8, 3), 15),
        qualityMode: "broad",
      }, seen, counter, signal);
      hits.push(...result.hits);
      return {
        content: [{ type: "text", text: `${result.hits.length} 篇结果，来源 ${result.sourcesUsed.join("、") || "无"}${result.warnings.length ? `；检索提示：${result.warnings.join("；")}` : ""}\n\n${result.hits.map((hit) => `[${hit.hitId}] ${hit.title}\n作者：${hit.authors.join(", ")} | ${hit.venue} | ${hit.date} | 同行评审：${hit.isPeerReviewed ? "是" : "否"}\nURL：${hit.url}\n摘要：${hit.abstract || "无摘要"}`).join("\n\n") || "无新结果，请变更关键词。"}` }],
        details: { hitsCount: result.hits.length, sources: result.sourcesUsed },
      };
    },
  });

  pi.registerTool({
    name: "submit_evidence",
    label: "提交证据核验结果",
    description: "提交论点证据评估、修订段落、证据矩陣和参考文献。所有文献编号必须来自 academic_search。",
    parameters: Type.Object({
      assessment: Type.String(),
      revisedParagraph: Type.String(),
      evidenceMatrix: Type.String(),
      references: Type.Array(Type.Object({
        hitId: Type.String(),
        claimRelation: Type.String(),
        limitation: Type.String(),
      })),
    }),
    async execute(_id, params) {
      const validIds = new Set(hits.map((hit) => hit.hitId.toUpperCase()));
      const invalid = params.references.filter((item) => !validIds.has(item.hitId.toUpperCase()));
      if (invalid.length) return { content: [{ type: "text", text: `未知 hitId：${invalid.map((item) => item.hitId).join(", ")}` }], details: { evidenceResult: "" } };
      const refs = params.references.map((ref) => {
        const hit = hits.find((item) => item.hitId.toUpperCase() === ref.hitId.toUpperCase())!;
        return `- [${hit.hitId}] ${hit.authors.join(", ") || "作者未列明"}. ${hit.title}. ${hit.venue}, ${hit.date}. ${hit.url}\n  证据关系：${ref.claimRelation}；局限：${ref.limitation}`;
      });
      const evidenceResult = [
        "## 证据评估", params.assessment,
        "## 修订段落", params.revisedParagraph,
        "## 论点-证据矩阵", params.evidenceMatrix,
        "## 参考文献", refs.join("\n"),
      ].join("\n\n");
      return { content: [{ type: "text", text: "证据结果已提交。" }], details: { evidenceResult } };
    },
  });
}
