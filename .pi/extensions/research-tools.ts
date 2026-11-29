import fs from "node:fs";
import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { Type } from "typebox";
import { runAcademicWebSearch } from "../../src/search.ts";

const request = JSON.parse(process.env.PROJECT_RESEARCH_REQUEST || "{}") as {
  topic: string;
  yearFrom: number;
  targetCount?: number;
  qualityMode: "high" | "strict" | "broad";
};

const targetCount = Math.min(Math.max(Number(request.targetCount) || 10, 3), 30);
const hitsOutPath = process.env.PROJECT_HITS_OUT_PATH || "";
const preloadedHitsPath = process.env.PROJECT_PRELOADED_HITS_PATH || "";

function truncateText(text: string, maxLen = 360): string {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "无";
  return clean.length > maxLen ? `${clean.slice(0, maxLen)}…` : clean;
}

const planSchema = Type.Object({
  keywordsZh: Type.Array(Type.String()),
  keywordsEn: Type.Array(Type.String()),
  scopeSummary: Type.String(),
  subDirections: Type.Array(Type.String()),
  yearRange: Type.String(),
});

const searchSchema = Type.Object({
  query: Type.String(),
  region: Type.Optional(Type.Union([Type.Literal("all"), Type.Literal("domestic"), Type.Literal("international")])),
  maxResults: Type.Optional(Type.Number()),
});

const paperSchema = Type.Object({
  hitId: Type.String(),
  date: Type.String(),
  region: Type.Union([Type.Literal("国内"), Type.Literal("国外")]),
  institution: Type.Optional(Type.String()),
  authors: Type.String(),
  name: Type.String(),
  domain: Type.String(),
  methodTypes: Type.Array(Type.String()),
  method: Type.String(),
  reason: Type.String(),
  venue: Type.Optional(Type.String()),
  url: Type.Optional(Type.String()),
});

const timelineSchema = Type.Object({
  title: Type.String(),
  subtitle: Type.String(),
  classificationGuide: Type.Object({ summaryTitle: Type.String(), paragraphs: Type.Array(Type.String()) }),
  methodTypes: Type.Array(Type.String()),
  papers: Type.Array(paperSchema),
  footerSynthesis: Type.String(),
});

export default function registerResearchTools(pi: ExtensionAPI) {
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
      compat: { supportsStore: false, supportsDeveloperRole: false, supportsReasoningEffort: false, supportsUsageInStreaming: false, supportsStrictMode: false, maxTokensField: "max_tokens" },
    }],
  });

  const seenKeys = new Set<string>();
  const counter = { next: 1 };
  const hits: Array<Record<string, any>> = [];
  let searchRounds = 0;

  if (preloadedHitsPath && fs.existsSync(preloadedHitsPath)) {
    try {
      const loaded = JSON.parse(fs.readFileSync(preloadedHitsPath, "utf8"));
      if (Array.isArray(loaded)) {
        for (const item of loaded) {
          if (item && item.hitId) hits.push(item);
        }
        counter.next = hits.length + 1;
      }
    } catch {
      // ignore invalid preloaded file
    }
  }

  function persistHits() {
    if (!hitsOutPath) return;
    try {
      fs.writeFileSync(hitsOutPath, JSON.stringify(hits), "utf8");
    } catch {
      // ignore persistence error
    }
  }

  pi.registerTool({
    name: "save_search_plan",
    label: "保存检索计划",
    description: "在学术检索前保存中英文关键词、子方向和检索范围。",
    parameters: planSchema,
    async execute(_id, params): Promise<any> {
      return { content: [{ type: "text", text: `检索计划已保存：${params.scopeSummary}` }], details: params };
    },
  });

  pi.registerTool({
    name: "academic_search",
    label: "检索学术文献",
    description: "通过 OpenAlex、arXiv 与 Crossref 搜索真实文献，并返回编号、元数据、精简摘要和链接。建议进行 2-5 轮有针对性的中英文检索，收集足够候选后尽快调用 submit_timeline。",
    parameters: searchSchema,
    async execute(_id, params, signal) {
      searchRounds += 1;
      const result = await runAcademicWebSearch({
        query: params.query,
        region: params.region || "all",
        yearFrom: request.yearFrom,
        maxResults: Math.min(Math.max(params.maxResults || 8, 3), 12),
        qualityMode: request.qualityMode || "high",
      }, seenKeys, counter, signal);
      hits.push(...result.hits);
      persistHits();

      const lines = result.hits.map((hit) =>
        `[${hit.hitId}] ${hit.title} | ${hit.date} | ${hit.inferredRegion} | ${hit.authors.join(", ")} | ${hit.venue} (${hit.venueTier}) | 被引:${hit.citedByCount ?? 0} | ${hit.url}\n摘要：${truncateText(hit.abstract, 360)}`
      );

      const enough = hits.length >= Math.max(targetCount * 2, 16) || searchRounds >= 6;
      const guidanceNote = enough
        ? `\n\n[系统提示] 当前累计已检索到 ${hits.length} 篇候选文献（目标 ${targetCount} 篇），候选池已非常充足。请立即停止继续检索，从中精选最具代表性的 ${targetCount} 篇文献并调用 submit_timeline 提交时间轴。`
        : `\n\n[累计候选：${hits.length} 篇 / 目标：${targetCount} 篇]`;

      return {
        content: [{ type: "text", text: `${result.hits.length} 篇新结果；同行评审 ${result.peerReviewedCount} 篇；来源：${result.sourcesUsed.join("、") || "无"}${result.warnings.length ? `；提示：${result.warnings.join("；")}` : ""}\n\n${lines.join("\n\n") || "没有找到新结果，请换一组关键词重试。"}${guidanceNote}` }],
        details: { query: params.query, hitsCount: result.hits.length, totalHits: hits.length, peerReviewedCount: result.peerReviewedCount, sources: result.sourcesUsed },
      };
    },
  });

  pi.registerTool({
    name: "submit_timeline",
    label: "提交时间轴",
    description: "提交最终结构化的研究时间轴。papers 必须是 JSON 对象数组，每篇文献的 hitId 必须来自 academic_search 返回的编号（如 S1、S2）。",
    parameters: timelineSchema,
    async execute(_id, params): Promise<any> {
      const hitMap = new Map(hits.map((hit) => [String(hit.hitId).toUpperCase(), hit]));
      const invalid = params.papers.filter((paper) => !hitMap.has(String(paper.hitId || "").trim().toUpperCase()));
      if (invalid.length) {
        return {
          content: [{ type: "text", text: `拒绝提交：这些 hitId 不在检索结果中：${invalid.map((paper) => paper.hitId).join(", ")}。请仅使用 academic_search 返回的有效编号。` }],
          details: { submittedTimeline: null, count: 0 },
        };
      }

      // Enrich and verify URL, venue, venueTier, citedByCount directly from matched hits
      const enrichedPapers = params.papers.map((paper) => {
        const key = String(paper.hitId || "").trim().toUpperCase();
        const hit = hitMap.get(key)!;
        const verifiedUrl = /^https?:\/\//i.test(String(hit.url || ""))
          ? String(hit.url)
          : String(paper.url || "");
        return {
          ...paper,
          hitId: hit.hitId,
          url: verifiedUrl,
          venue: paper.venue || hit.venue || "学术出版物",
          venueTier: hit.venueTier || undefined,
          citedByCount: typeof hit.citedByCount === "number" ? hit.citedByCount : undefined,
        };
      });

      const enrichedTimeline = { ...params, papers: enrichedPapers };
      return {
        content: [{ type: "text", text: `已提交 ${enrichedPapers.length} 篇时间轴文献。` }],
        details: { submittedTimeline: enrichedTimeline, count: enrichedPapers.length },
        terminate: true,
      };
    },
  });
}
