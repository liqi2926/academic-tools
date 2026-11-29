import { randomUUID } from "node:crypto";
import { Agent, type AgentTool } from "@mariozechner/pi-agent-core";
import { Type, type Model } from "@mariozechner/pi-ai";
import { runAcademicWebSearch } from "./search.js";
import { evaluateVenueQuality, type QualityMode } from "./venues.js";
import type {
  AgentConfig,
  MethodTypeLegend,
  ResearchSSEEvent,
  SearchPaperHit,
  SearchPlan,
  TimelinePaper,
  TimelineReport,
} from "./types.js";

const SERIES_VARS = [
  "--viz-series-1",
  "--viz-series-2",
  "--viz-series-3",
  "--viz-series-4",
  "--viz-series-5",
  "--viz-series-6",
];

export interface ResearchRequest {
  topic: string;
  targetCount: number;
  yearFrom?: number;
  regionFocus?: "both" | "domestic" | "international";
  qualityMode?: QualityMode;
}

function isReasoningModelId(modelId: string): boolean {
  return /\b(qwq|deepseek-r1|r1|qwen3|o1|o3|reasoner)\b/i.test(modelId || "");
}

function stripThinkTags(text: string): string {
  return String(text || "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

function buildPiModel(config: AgentConfig): Model<"openai-completions"> {
  const effectiveMaxTokens = isReasoningModelId(config.modelId)
    ? Math.max(config.maxTokens || 4096, 8192)
    : config.maxTokens || 4096;

  return {
    id: config.modelId,
    name: config.modelId,
    api: "openai-completions",
    provider: config.providerName || "ollama",
    baseUrl: config.baseUrl,
    reasoning: false,
    input: ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: config.contextWindow || 32768,
    maxTokens: effectiveMaxTokens,
    compat: {
      supportsStore: false,
      supportsDeveloperRole: false,
      supportsReasoningEffort: false,
      supportsUsageInStreaming: false,
      supportsStrictMode: false,
      maxTokensField: "max_tokens",
    },
  };
}

function extractJsonBlock(text: string): Record<string, any> | null {
  if (!text) return null;
  const cleaned = stripThinkTags(text);
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidates = [fenced?.[1], cleaned].filter(Boolean) as string[];
  for (const raw of candidates) {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(raw.slice(start, end + 1));
      } catch {
        // continue
      }
    }
  }
  return null;
}

function normalizeDate(raw: string | undefined): string {
  if (!raw) return "2025.01";
  const m = String(raw).match(/(\d{4})[-./年](\d{1,2})/);
  if (m) return `${m[1]}.${m[2].padStart(2, "0")}`;
  const y = String(raw).match(/(\d{4})/);
  if (y) return `${y[1]}.01`;
  return "2025.01";
}

function isMostlyEnglish(text: string): boolean {
  const clean = String(text || "").trim();
  if (!clean) return false;
  const zhCount = (clean.match(/[\u4e00-\u9fff]/g) || []).length;
  const enCount = (clean.match(/[A-Za-z]/g) || []).length;
  return zhCount < 6 && enCount > 24;
}

async function rewritePapersToPlainChinese(
  items: Array<{ hitId: string; title: string; abstract: string }>,
  topic: string,
  config: AgentConfig,
  signal: AbortSignal,
  onProgress?: (msg: string) => void
): Promise<Map<string, { name?: string; domain?: string; method?: string; methodTypes?: string[]; reason?: string }>> {
  const resultMap = new Map<string, { name?: string; domain?: string; method?: string; methodTypes?: string[]; reason?: string }>();
  if (items.length === 0) return resultMap;

  const BATCH_SIZE = 5;
  const maxTokens = isReasoningModelId(config.modelId)
    ? Math.max(config.maxTokens || 4096, 6144)
    : Math.max(config.maxTokens || 4096, 3000);

  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    if (signal.aborted) break;
    const batch = items.slice(i, i + BATCH_SIZE);
    onProgress?.(`正在用中文提炼第 ${i + 1}–${Math.min(i + BATCH_SIZE, items.length)} 篇文献的领域与研究方法...`);

    const listText = batch
      .map((it) => `[${it.hitId}] 标题: ${it.title}\n摘要: ${it.abstract || "无摘要"}`)
      .join("\n\n");

    const prompt = [
      `请针对研究主题「${topic}」，将下面 ${batch.length} 篇文献的摘要提炼为严格 JSON 数组（不要输出多余说明）：`,
      `每个元素格式：{"hitId":"S1","name":"简短方法名或精炼标题","domain":"4-10字中文研究领域","methodTypes":["1-2个简短中文方法类型"],"method":"一句通俗直白的简体中文（30-65字），直接说明作者用了什么创新方法解决了什么问题","reason":"简短中文分类依据"}`,
      "严格要求：domain、methodTypes、method、reason 必须全部使用通俗直白的简体中文，严禁照抄英文摘要原文。",
      "",
      listText,
    ].join("\n");

    try {
      const resp = await fetch(`${config.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.apiKey || "ollama"}`,
        },
        body: JSON.stringify({
          model: config.modelId,
          messages: [
            {
              role: "system",
              content: "你是中文学术文献整理助手，擅长把论文摘要提炼为直白易懂的一句简体中文。请直接输出合法 JSON 数组。",
            },
            { role: "user", content: prompt },
          ],
          temperature: 0.2,
          max_tokens: maxTokens,
        }),
        signal,
      });
      if (!resp.ok) continue;
      const data = (await resp.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const rawText = stripThinkTags(data.choices?.[0]?.message?.content || "");
      const fenced = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1] || rawText;
      const arrStart = fenced.indexOf("[");
      const arrEnd = fenced.lastIndexOf("]");
      if (arrStart >= 0 && arrEnd > arrStart) {
        const parsed = JSON.parse(fenced.slice(arrStart, arrEnd + 1));
        if (Array.isArray(parsed)) {
          for (const row of parsed) {
            const id = String(row?.hitId || "").toUpperCase().trim();
            if (!id) continue;
            resultMap.set(id, {
              name: row.name ? String(row.name).trim() : undefined,
              domain: row.domain ? String(row.domain).trim() : undefined,
              method: row.method ? String(row.method).trim() : undefined,
              methodTypes: Array.isArray(row.methodTypes)
                ? row.methodTypes.map((t: unknown) => String(t).trim()).filter(Boolean)
                : undefined,
              reason: row.reason ? String(row.reason).trim() : undefined,
            });
          }
        }
      }
    } catch {
      // Non-fatal batch failure, continue next batch
    }
  }
  return resultMap;
}

function normalizePapersAndBuildReport(
  raw: Record<string, any>,
  req: ResearchRequest,
  plan: SearchPlan,
  hitPool: SearchPaperHit[],
  config: AgentConfig
): TimelineReport {
  const hitById = new Map<string, SearchPaperHit>();
  const hitByTitle = new Map<string, SearchPaperHit>();
  for (const h of hitPool) {
    hitById.set(h.hitId.toUpperCase(), h);
    hitByTitle.set(h.title.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, ""), h);
  }

  const rawPapers: Array<Record<string, any>> = Array.isArray(raw.papers) ? raw.papers : [];
  const papers: TimelinePaper[] = rawPapers
    .map((p, idx) => {
      const refId = String(p.hitId || p.sourceId || "").toUpperCase();
      const matchedHit =
        hitById.get(refId) ||
        hitByTitle.get(String(p.fullTitle || p.name || "").toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, "")) ||
        hitPool.find((h) => p.url && h.url === p.url);

      const date = normalizeDate(p.date || matchedHit?.date);
      const regionRaw = String(p.region || matchedHit?.inferredRegion || "").trim();
      const region: "国内" | "国外" = regionRaw.includes("国内") || regionRaw === "中国" ? "国内" : "国外";

      const methodTypes: string[] = Array.isArray(p.methodTypes)
        ? p.methodTypes.map((t: unknown) => String(t).trim()).filter(Boolean)
        : typeof p.methodType === "string" && p.methodType.trim()
          ? [p.methodType.trim()]
          : ["核心方法"];

      const method = String(p.method || p.description || "").trim();
      const domain = String(p.domain || p.task || req.topic).trim();

      const urlCandidate = String(p.url || matchedHit?.url || "").trim();
      const rawUrl = /^https?:\/\//i.test(urlCandidate) ? urlCandidate : matchedHit?.url || "";
      const safeUrl = rawUrl.replace(/^http:\/\/(arxiv\.org|doi\.org)/i, "https://$1");

      const venue = String(p.venue || matchedHit?.venue || "").trim();
      const venueTier =
        String(p.venueTier || matchedHit?.venueTier || "").trim() ||
        evaluateVenueQuality({ venue, url: safeUrl }).tierLabel;
      const citedByCount =
        typeof p.citedByCount === "number"
          ? p.citedByCount
          : matchedHit?.citedByCount;

      return {
        id: String(idx + 1).padStart(2, "0"),
        date,
        region,
        institution:
          String(p.institution || "").trim() ||
          (matchedHit?.institutions?.length ? matchedHit.institutions.join("、") : region === "国内" ? "国内研究机构" : "海外研究机构"),
        authors:
          String(p.authors || "").trim() ||
          (matchedHit?.authors?.length ? `${matchedHit.authors.slice(0, 2).join("、")} 等` : "相关研究团队"),
        name: String(p.name || matchedHit?.title || `文献 ${idx + 1}`).trim(),
        domain,
        task: domain,
        methodTypes: methodTypes.length > 0 ? methodTypes : ["核心方法"],
        method: method || "详见原文方法章节。",
        description: method || "",
        reason: String(p.reason || "依据论文摘要与方法设计归类。").trim(),
        venue,
        venueTier: venueTier || undefined,
        citedByCount,
        url: safeUrl,
      };
    })
    .filter((p) => Boolean(p.name));

  // Sort chronologically ascending (matches 国内外摘要研究时间轴.html)
  papers.sort((a, b) => a.date.localeCompare(b.date));
  papers.forEach((p, idx) => {
    p.id = String(idx + 1).padStart(2, "0");
  });

  // Collect all unique method types & assign series colors
  const typeSet = new Map<string, MethodTypeLegend>();
  if (Array.isArray(raw.methodTypes)) {
    for (const item of raw.methodTypes) {
      const name = typeof item === "string" ? item.trim() : String(item?.name || "").trim();
      if (!name || typeSet.has(name)) continue;
      typeSet.set(name, {
        name,
        colorVar: SERIES_VARS[typeSet.size % SERIES_VARS.length],
        description: typeof item === "object" && item?.description ? String(item.description) : undefined,
      });
    }
  }
  for (const p of papers) {
    for (const t of p.methodTypes) {
      if (!typeSet.has(t)) {
        typeSet.set(t, {
          name: t,
          colorVar: SERIES_VARS[typeSet.size % SERIES_VARS.length],
        });
      }
    }
  }

  const years = papers
    .map((p) => Number(p.date.slice(0, 4)))
    .filter((y) => Number.isFinite(y) && y >= 1990 && y <= 2030);
  const minYear = years.length > 0 ? Math.min(...years) : req.yearFrom || 2022;
  const maxYear = years.length > 0 ? Math.max(...years) : new Date().getFullYear();
  const yearSpan = minYear === maxYear ? `${minYear}` : `${minYear}—${maxYear}`;

  const rawGuide = raw.classificationGuide || {};
  const guideParagraphs: string[] = Array.isArray(rawGuide.paragraphs)
    ? rawGuide.paragraphs.map((s: unknown) => String(s).trim()).filter(Boolean)
    : typeof rawGuide.content === "string"
      ? [rawGuide.content.trim()]
      : [
          "按论文核心技术贡献进行多标签归类，一篇文献可同时包含多种方法类型；仅作为实验对照组的方法不计入作者核心方法类型。",
        ];

  return {
    id: `report-${Date.now()}-${randomUUID().slice(0, 6)}`,
    createdAt: new Date().toISOString(),
    topic: req.topic,
    targetCount: req.targetCount,
    yearSpan,
    title: String(raw.title || `${req.topic}：国内外研究方法时间轴`).trim(),
    subtitle:
      String(raw.subtitle || "").trim() ||
      "每篇聚焦三件事：作者与领域、方法类型、研究方法（一句话直白说明用什么创新方法解决什么问题）。",
    classificationGuide: {
      summaryTitle: String(rawGuide.summaryTitle || "分类口径：方法类型如何界定？").trim(),
      paragraphs: guideParagraphs,
    },
    methodTypes: [...typeSet.values()],
    searchPlan: plan,
    papers,
    footerSynthesis:
      String(raw.footerSynthesis || "").trim() ||
      `围绕“${req.topic}”共整理 ${papers.length} 篇国内外代表性文献，按时间顺序呈现了主要技术演进路线与问题聚焦变化。`,
    footnote: "日期优先取正式发表月；预印本取首发月。国内外按第一作者或主要署名机构所在地划分。",
    modelUsed: `${config.modelId} (${config.baseUrl})`,
  };
}

export async function runLiteratureResearchAgent(
  req: ResearchRequest,
  config: AgentConfig,
  emit: (ev: ResearchSSEEvent) => void,
  signal: AbortSignal
): Promise<TimelineReport> {
  const targetCount = Math.min(Math.max(Math.round(req.targetCount || 10), 3), 30);
  const yearFrom = req.yearFrom || new Date().getFullYear() - 4;
  const qualityMode: QualityMode = req.qualityMode || "high";

  const hitPool: SearchPaperHit[] = [];
  const seenKeys = new Set<string>();
  const counterRef = { next: 1 };

  let currentPlan: SearchPlan = {
    topic: req.topic,
    keywordsZh: [req.topic],
    keywordsEn: [req.topic],
    scopeSummary: `检索 ${yearFrom} 年以来国内外关于“${req.topic}”的代表性研究文献。`,
    subDirections: [],
    yearRange: `${yearFrom}—${new Date().getFullYear()}`,
  };
  let submittedTimelinePayload: Record<string, any> | null = null;
  let webSearchCallCount = 0;

  // Tool 1: save_search_plan
  const planSchema = Type.Object({
    keywordsZh: Type.Array(Type.String(), { description: "3-6个中文核心检索关键词" }),
    keywordsEn: Type.Array(Type.String(), { description: "3-6个英文核心检索关键词（用于检索国际顶会/期刊与arXiv）" }),
    scopeSummary: Type.String({ description: "国内外调研范围、收录标准和时间跨度说明（1-2句话）" }),
    subDirections: Type.Array(Type.String(), { description: "2-5个重点关注的研究子方向或方法类别" }),
    yearRange: Type.String({ description: "计划检索的年份范围，例如 2022—2026" }),
  });

  const saveSearchPlanTool: AgentTool<typeof planSchema, SearchPlan> = {
    name: "save_search_plan",
    label: "规划检索关键词与范围",
    description:
      "第一步必须调用此工具：在检索文献之前，整理出针对用户研究主题的中英文关键词、研究子方向与国内外搜索范围。",
    parameters: planSchema,
    execute: async (_id, params) => {
      currentPlan = {
        topic: req.topic,
        keywordsZh: params.keywordsZh?.length ? params.keywordsZh : [req.topic],
        keywordsEn: params.keywordsEn?.length ? params.keywordsEn : [req.topic],
        scopeSummary: params.scopeSummary || currentPlan.scopeSummary,
        subDirections: params.subDirections || [],
        yearRange: params.yearRange || currentPlan.yearRange,
      };
      emit({ type: "plan", plan: currentPlan });
      emit({ type: "stage", stage: "searching", message: "关键词与检索范围已规划完成，开始调用 web_search 检索文献..." });
      return {
        content: [
          {
            type: "text",
            text: `检索规划已保存。请接下来调用 web_search 工具检索国内外相关文献（至少执行 2-4 次不同关键词或地区的检索，确保收集到充足的真实文献，目标整理 ${targetCount} 篇）。`,
          },
        ],
        details: currentPlan,
      };
    },
  };

  // Tool 2: web_search
  const searchSchema = Type.Object({
    query: Type.String({ description: "检索关键词（建议使用精准的英文或中文学术关键词短语）" }),
    region: Type.Optional(
      Type.Union([Type.Literal("all"), Type.Literal("domestic"), Type.Literal("international")], {
        description: "地区过滤：all=全部，domestic=仅国内(中国大陆及港澳台机构)，international=国外机构",
      })
    ),
    yearFrom: Type.Optional(Type.Number({ description: "起始年份，例如 2022" })),
    maxResults: Type.Optional(Type.Number({ description: "每次返回最多文献数，建议 6-10" })),
  });

  const webSearchTool: AgentTool<
    typeof searchSchema,
    { query: string; hitsCount: number; peerReviewedCount: number; sources: string[] }
  > = {
    name: "web_search",
    label: "检索高质量学术文献 (web_search)",
    description:
      "通过 OpenAlex（含核心期刊双路召回）、arXiv、Crossref 检索国内外高质量论文，并按期刊/顶会等级、领域加权影响力(FWCI)与被引数自动重排，返回带编号(hitId)、质量等级、被引数、作者、机构、地区、摘要与原文链接的结果。",
    parameters: searchSchema,
    execute: async (_id, params, toolSignal) => {
      webSearchCallCount += 1;
      const { hits, sourcesUsed, warnings, peerReviewedCount } = await runAcademicWebSearch(
        {
          query: params.query,
          region: params.region ?? "all",
          yearFrom: params.yearFrom ?? yearFrom,
          maxResults: params.maxResults ?? 8,
          qualityMode,
        },
        seenKeys,
        counterRef,
        toolSignal
      );
      hitPool.push(...hits);

      const formatted =
        hits.length === 0
          ? "本次检索未命中新文献，请尝试更通用的英文或中文核心术语。"
          : hits
              .map((h) => {
                const qualityMeta = [
                  h.venueTier ? `等级:${h.venueTier}` : "",
                  typeof h.citedByCount === "number" ? `被引:${h.citedByCount}` : "",
                  typeof h.fwci === "number" && h.fwci > 0 ? `FWCI:${h.fwci.toFixed(1)}` : "",
                ]
                  .filter(Boolean)
                  .join(" | ");
                return (
                  `[${h.hitId}] 标题: ${h.title}\n` +
                  `  日期: ${h.date} | 推断地区: ${h.inferredRegion} | 机构: ${h.institutions.join("、") || "未知"}\n` +
                  `  作者: ${h.authors.join(", ") || "未知"} | 期刊/会议: ${h.venue}${qualityMeta ? ` (${qualityMeta})` : ""}\n` +
                  `  链接: ${h.url}\n` +
                  `  摘要: ${h.abstract || "无摘要"}`
                );
              })
              .join("\n\n");

      return {
        content: [
          {
            type: "text",
            text:
              `检索词「${params.query}」(region=${params.region ?? "all"}, quality=${qualityMode}) 返回 ${hits.length} 篇高质量候选文献（其中正式期刊/会议 ${peerReviewedCount} 篇，累计已收集 ${hitPool.length} 篇，数据源: ${sourcesUsed.join(", ") || "无"}）。\n` +
              (warnings.length ? `提示: ${warnings.join("; ")}\n` : "") +
              `\n${formatted}`,
          },
        ],
        details: { query: params.query, hitsCount: hits.length, peerReviewedCount, sources: sourcesUsed },
      };
    },
  };

  // Tool 3: submit_timeline
  const submitSchema = Type.Object({
    title: Type.String({ description: "时间轴标题，例如：xxx：国内外研究方法时间轴" }),
    subtitle: Type.String({ description: "一句话说明每篇文献关注的核心维度" }),
    classificationGuide: Type.Object({
      summaryTitle: Type.String({ description: "分类口径折叠栏标题，例如：分类口径：各类方法如何界定？" }),
      paragraphs: Type.Array(Type.String(), { description: "1-2段方法分类口径说明" }),
    }),
    methodTypes: Type.Array(Type.String(), { description: "3-6个简洁清晰的方法类型名称（与下方文献的 methodTypes 对应）" }),
    papers: Type.Array(
      Type.Object({
        hitId: Type.Optional(Type.String({ description: "对应的检索编号，如 S1、S2" })),
        date: Type.String({ description: "发表年月，格式 YYYY.MM，如 2025.07" }),
        region: Type.Union([Type.Literal("国内"), Type.Literal("国外")]),
        institution: Type.Optional(Type.String({ description: "主要研究机构（可选，用于背景记录）" })),
        authors: Type.String({ description: "主要作者，如 Zhang 等 或 Alice、Bob" }),
        name: Type.String({ description: "方法简称或精炼论文名" }),
        domain: Type.String({ description: "从摘要中提取的简短中文研究领域（4-12字），例如：图文新闻摘要、临床文本摘要、代码摘要" }),
        methodTypes: Type.Array(Type.String(), { description: "所属方法类型列表（1-3个，须来自 methodTypes）" }),
        method: Type.String({
          description:
            "必须用简体中文写一句简短直白的话（30-65字），从摘要中提炼作者用了什么创新方法、解决了什么问题，禁止输出英文摘要原文。示例：把正文和配图分别建成知识图，用专用网络融合两边事实，减少摘要与配图不符的问题。",
        }),
        reason: Type.String({ description: "分类依据与论文要点（简短中文，解释为何归为上述方法类型）" }),
        venue: Type.Optional(Type.String({ description: "发表期刊、会议或预印本名称" })),
        url: Type.String({ description: "必须使用 web_search 返回的真实原文链接" }),
      })
    ),
    footerSynthesis: Type.String({ description: "国内外研究现状对比与趋势小结（2-3句话）" }),
  });

  const submitTimelineTool: AgentTool<typeof submitSchema, { count: number }> = {
    name: "submit_timeline",
    label: "生成并填入时间轴模板",
    description:
      "最后一步必须调用此工具：将筛选并结构化整理好的全部文献填入时间轴可视化模板。所有文献必须来自前面 web_search 检索到的真实文献，禁止编造。",
    parameters: submitSchema,
    execute: async (_id, params) => {
      submittedTimelinePayload = params as Record<string, any>;
      emit({ type: "stage", stage: "synthesizing", message: `已整理 ${params.papers?.length ?? 0} 篇文献，正在生成时间轴...` });
      return {
        content: [{ type: "text", text: `成功提交 ${params.papers?.length ?? 0} 篇文献到时间轴模板！请用一句简短中文总结完成情况即可。` }],
        details: { count: params.papers?.length ?? 0 },
        terminate: true,
      };
    },
  };

  const regionInstruction =
    req.regionFocus === "domestic"
      ? "重点覆盖国内研究现状（可附带少量国际对照）。"
      : req.regionFocus === "international"
        ? "重点覆盖国外前沿研究现状（可附带少量国内代表工作）。"
        : "均衡覆盖国内与国外研究现状（尽量国内与国外各有代表性文献）。";

  const systemPrompt = [
    "你是内置在“文献主题调研和时间轴可视化”工具中的 Pi Agent 学术调研专家。",
    "你的工作流严格分为三个阶段：",
    "1. 【规划阶段】先调用 `save_search_plan` 工具，整理出针对该主题的中英文关键词、子方向和搜索范围。",
    "2. 【检索阶段】调用 `web_search` 工具 2~4 次检索真实学术文献（例如：至少1次针对英文国际文献 region='international' 或 'all'，至少1次针对国内机构研究 region='domestic' 使用精准英文或中文关键词，以确保国内外现状均衡且文献数量充足）。",
    `3. 【整理填表阶段】从检索到的真实文献中精选 ${targetCount} 篇（若检索池不足则尽可能多选但不编造），提炼每篇的作者、从摘要提取的中文研究领域(domain)、国内/国外、发表年月(YYYY.MM)、方法类型、以及一句直白的简体中文研究方法(method：一句话讲清作者用什么创新方法解决了什么问题)、分类依据与原文链接，并调用 \`submit_timeline\` 工具填入时间轴模板。`,
    "严格要求：",
    "- domain（领域）、method（研究方法）和 reason（分类依据）必须全部使用通俗直白的简体中文撰写，绝对禁止直接照搬英文摘要原文！",
    "- method 必须是一句简短直白的中文话（30~65字），同时说明“用了什么创新方法”和“解决了什么问题”，不要分成两段，不要套话。",
    "- 绝对不要编造文献或 URL，每篇文献必须来自 `web_search` 返回的真实结果并填好对应的 hitId 和 url。",
    "- 筛选文献时优先选择顶会/顶刊/核心期刊（如 CCF-A/B、顶级期刊、国内权威核心）和高被引/高 FWCI 论文，确保调研结果具备高学术含金量。",
    "- 方法类型（methodTypes）请归纳为 4~6 个清晰、有区分度的类别（类似“机器学习／专用网络”、“模型微调”、“模型调用／推理流程”、“算法组件”、“评测／基准”等，可根据具体学科领域合理调整）。",
    `- ${regionInstruction}`,
  ].join("\n");

  const model = buildPiModel(config);

  const agent = new Agent({
    initialState: {
      systemPrompt,
      model,
      tools: [saveSearchPlanTool, webSearchTool, submitTimelineTool],
      thinkingLevel: "off",
    },
    getApiKey: () => config.apiKey || "ollama",
    toolExecution: "sequential",
  });

  const onAbort = () => {
    agent.abort();
  };
  signal.addEventListener("abort", onAbort, { once: true });

  let lastAssistantText = "";

  const unsubscribe = agent.subscribe((event) => {
    if (event.type === "message_update") {
      const sub = event.assistantMessageEvent;
      if (sub.type === "text_delta" && sub.delta) {
        emit({ type: "assistant_delta", delta: sub.delta });
      } else if (sub.type === "thinking_delta" && sub.delta) {
        emit({ type: "thinking_delta", delta: sub.delta });
      }
    } else if (event.type === "message_end") {
      const msg = event.message as any;
      if (msg?.role === "assistant") {
        const textParts = Array.isArray(msg.content)
          ? msg.content.filter((c: any) => c.type === "text").map((c: any) => c.text)
          : [];
        if (textParts.length > 0) {
          lastAssistantText = textParts.join("\n");
        }
        if (msg.stopReason === "error" && msg.errorMessage) {
          emit({ type: "log", message: `模型返回错误: ${msg.errorMessage}` });
        }
      }
    } else if (event.type === "tool_execution_start") {
      const label =
        event.toolName === "web_search"
          ? `检索文献：${String(event.args?.query || "")}`
          : event.toolName === "save_search_plan"
            ? "保存关键词与搜索规划"
            : "填入时间轴可视化模板";
      emit({
        type: "tool_start",
        toolName: event.toolName,
        label,
        args: (event.args || {}) as Record<string, unknown>,
      });
    } else if (event.type === "tool_execution_end") {
      const details = event.result?.details || {};
      let summary = "执行完成";
      if (event.toolName === "web_search") {
        const prText = typeof details.peerReviewedCount === "number" ? `，正式期刊/会议 ${details.peerReviewedCount} 篇` : "";
        summary = `命中 ${details.hitsCount ?? 0} 篇（${(details.sources || []).join("/") || "学术库"}${prText}）`;
      } else if (event.toolName === "save_search_plan") {
        summary = "关键词与搜索范围规划完成";
      } else if (event.toolName === "submit_timeline") {
        summary = `已填入 ${details.count ?? 0} 篇文献`;
      }
      emit({
        type: "tool_end",
        toolName: event.toolName,
        summary,
        hitsCount: typeof details.hitsCount === "number" ? details.hitsCount : undefined,
        isError: event.isError,
      });
    }
  });

  try {
    emit({ type: "stage", stage: "planning", message: `Pi Agent (${config.modelId}) 正在分析主题并规划检索关键词...` });

    const userPrompt = `请调研主题「${req.topic}」的国内外研究现状，目标整理 ${targetCount} 篇代表性文献（优先 ${yearFrom} 年至今），并按时间轴模板整理每篇的作者、从摘要提取的中文领域(domain)、方法类型、以及一句直白的简体中文研究方法(method：用什么创新方法解决了什么问题)和原文链接。请立刻开始第一步：调用 save_search_plan，然后调用 web_search 检索国内外文献，最后调用 submit_timeline 提交结果。`;

    await agent.prompt(userPrompt);

    if (signal.aborted) {
      throw new Error("调研已被用户取消");
    }

    // Check if the underlying LLM call failed completely (e.g., unreachable Ollama)
    if (agent.state.errorMessage && hitPool.length === 0 && !submittedTimelinePayload) {
      throw new Error(`Pi Agent 调用模型失败：${agent.state.errorMessage}`);
    }

    // Fallback 1: If a local model didn't trigger native web_search tool calls, assist by running web_search and feeding real results to Pi Agent!
    if (webSearchCallCount === 0 && !submittedTimelinePayload) {
      emit({
        type: "stage",
        stage: "searching",
        message: "当前模型未自动触发工具调用，正在辅助执行 web_search 并交给 Pi Agent 整理...",
      });

      // Try extracting keywords from model text if any
      const extracted = extractJsonBlock(lastAssistantText);
      const qEn = Array.isArray(extracted?.keywordsEn) && extracted.keywordsEn[0] ? String(extracted.keywordsEn[0]) : req.topic;
      const qZh = Array.isArray(extracted?.keywordsZh) && extracted.keywordsZh[0] ? String(extracted.keywordsZh[0]) : req.topic;

      emit({ type: "plan", plan: currentPlan });

      const queries: Array<{ query: string; region: "domestic" | "international" | "all" }> = [
        { query: qEn, region: "international" },
        { query: qZh, region: "domestic" },
        { query: req.topic, region: "all" },
      ];

      for (const q of queries) {
        if (signal.aborted) break;
        emit({ type: "tool_start", toolName: "web_search", label: `检索文献：${q.query}`, args: q });
        const { hits, sourcesUsed, peerReviewedCount } = await runAcademicWebSearch(
          { query: q.query, region: q.region, yearFrom, maxResults: Math.max(6, Math.ceil(targetCount * 0.7)), qualityMode },
          seenKeys,
          counterRef,
          signal
        );
        hitPool.push(...hits);
        emit({
          type: "tool_end",
          toolName: "web_search",
          summary: `命中 ${hits.length} 篇（${sourcesUsed.join("/") || "学术库"}，正式期刊/会议 ${peerReviewedCount} 篇）`,
          hitsCount: hits.length,
        });
      }

      if (hitPool.length > 0 && !signal.aborted) {
        emit({ type: "stage", stage: "synthesizing", message: `已检索到 ${hitPool.length} 篇候选文献，Pi Agent 正在结构化整理...` });
        const paperListText = hitPool
          .slice(0, Math.max(targetCount + 6, 16))
          .map(
            (h) =>
              `[${h.hitId}] 标题:${h.title} | 日期:${h.date} | 地区:${h.inferredRegion} | 机构:${h.institutions.join("、") || "未知"} | 作者:${h.authors.slice(0, 3).join(",")} | 期刊:${h.venue} | URL:${h.url}\n摘要:${h.abstract}`
          )
          .join("\n\n");

        await agent.prompt(
          `以下是通过 web_search 检索到的真实文献列表。请从中精选 ${Math.min(targetCount, hitPool.length)} 篇，优先调用 submit_timeline 工具提交；如果无法调用工具，请直接输出严格 JSON（包含 title, subtitle, classificationGuide, methodTypes, papers, footerSynthesis），每篇 papers 元素包含 hitId, date(YYYY.MM), region("国内"|"国外"), authors, name, domain(从摘要提取的4-12字中文领域), methodTypes, method(一句直白的简体中文，说明作者用什么创新方法解决了什么问题，严禁英文原文), reason, venue, url。\n\n${paperListText}`
        );
      }
    }

    // Fallback 2: Model searched papers via web_search, but forgot to call submit_timeline
    if (!submittedTimelinePayload && hitPool.length > 0 && !signal.aborted) {
      const parsedFromText = extractJsonBlock(lastAssistantText);
      if (parsedFromText && Array.isArray(parsedFromText.papers) && parsedFromText.papers.length > 0) {
        submittedTimelinePayload = parsedFromText;
      } else {
        emit({ type: "stage", stage: "synthesizing", message: "正在引导 Pi Agent 完成最终时间轴结构化整理..." });
        await agent.prompt(
          `你已检索到 ${hitPool.length} 篇真实文献。请立即调用 submit_timeline 工具提交精选的 ${Math.min(targetCount, hitPool.length)} 篇文献结果（或直接输出完整 JSON 对象包含 papers 数组），不要再调用 web_search。`
        );
        if (!submittedTimelinePayload) {
          const parsedRetry = extractJsonBlock(lastAssistantText);
          if (parsedRetry && Array.isArray(parsedRetry.papers) && parsedRetry.papers.length > 0) {
            submittedTimelinePayload = parsedRetry;
          }
        }
      }
    }

    // Fallback 3: If we have real retrieved papers but the local model failed to format valid JSON at all,
    // ask the model to concisely translate/extract Chinese domain + one-sentence method, then construct grounded entries.
    if (!submittedTimelinePayload) {
      if (hitPool.length === 0) {
        throw new Error("未能检索到相关文献或模型未返回有效结果，请检查页面2的 Ollama 模型配置或更换更清晰的检索主题。");
      }
      emit({
        type: "log",
        message: "正在将检索文献的摘要精炼为中文领域与一句话研究方法...",
      });
      const selectedHits = hitPool.slice(0, targetCount);
      const zhMap = await rewritePapersToPlainChinese(
        selectedHits.map((h) => ({ hitId: h.hitId, title: h.title, abstract: h.abstract })),
        req.topic,
        config,
        signal,
        (msg) => emit({ type: "stage", stage: "synthesizing", message: msg })
      );

      const collectedTypes = new Set<string>();
      const fallbackPapers = selectedHits.map((h) => {
        const zh = zhMap.get(h.hitId.toUpperCase());
        const mTypes =
          zh?.methodTypes && zh.methodTypes.length > 0
            ? zh.methodTypes
            : [/survey|review|综述/i.test(h.title) ? "综述与分析" : "算法与模型研究"];
        mTypes.forEach((t) => collectedTypes.add(t));
        return {
          hitId: h.hitId,
          date: h.date,
          region: h.inferredRegion === "国内" ? "国内" : "国外",
          institution: h.institutions.join("、") || (h.inferredRegion === "国内" ? "国内机构" : "海外机构"),
          authors: h.authors.length ? `${h.authors.slice(0, 2).join("、")} 等` : "相关作者",
          name: zh?.name || (h.title.length > 48 ? `${h.title.slice(0, 48)}…` : h.title),
          domain: zh?.domain || req.topic,
          methodTypes: mTypes,
          method: zh?.method || `围绕「${req.topic}」提出改进方法以提升核心任务效果（详见原文摘要）。`,
          reason: zh?.reason || `数据来源：${h.source}（${h.venue}）。`,
          venue: h.venue,
          url: h.url,
        };
      });

      submittedTimelinePayload = {
        title: `${req.topic}：国内外研究方法时间轴`,
        subtitle: "每篇聚焦三件事：作者与领域、方法类型、研究方法（一句话直白说明用什么创新方法解决什么问题）。",
        classificationGuide: {
          summaryTitle: "分类口径说明",
          paragraphs: ["以下文献由学术检索引擎实时获取，按发表年月与机构地区自动整理。"],
        },
        methodTypes: [...collectedTypes],
        papers: fallbackPapers,
        footerSynthesis: `共基于真实学术数据库检索并整理 ${selectedHits.length} 篇关于“${req.topic}”的文献。`,
      };
    }

    // Chinese safeguard: if any submitted paper still has raw English in `method` or `domain`, refine it via Ollama into one plain Chinese sentence
    if (Array.isArray(submittedTimelinePayload.papers) && !signal.aborted) {
      const needZh = submittedTimelinePayload.papers
        .map((p: any, idx: number) => ({ p, idx, key: String(p.hitId || `P${idx + 1}`).toUpperCase() }))
        .filter(({ p }) => isMostlyEnglish(p.method) || isMostlyEnglish(p.domain || p.task));

      if (needZh.length > 0) {
        emit({ type: "log", message: `检测到 ${needZh.length} 篇文献方法描述为英文，正在自动提炼为直白中文一句话...` });
        const hitLookup = new Map(hitPool.map((h) => [h.hitId.toUpperCase(), h]));
        const zhMap = await rewritePapersToPlainChinese(
          needZh.map(({ p, key }) => {
            const hit = hitLookup.get(key);
            return {
              hitId: key,
              title: hit?.title || String(p.name || ""),
              abstract: hit?.abstract || String(p.method || p.description || ""),
            };
          }),
          req.topic,
          config,
          signal
        );
        for (const { p, key } of needZh) {
          const zh = zhMap.get(key);
          if (zh?.method && !isMostlyEnglish(zh.method)) p.method = zh.method;
          if (zh?.domain && !isMostlyEnglish(zh.domain)) p.domain = zh.domain;
        }
      }
    }

    const report = normalizePapersAndBuildReport(submittedTimelinePayload, req, currentPlan, hitPool, config);
    emit({ type: "stage", stage: "done", message: `调研完成！共整理 ${report.papers.length} 篇国内外文献。` });
    emit({ type: "result", report });
    return report;
  } finally {
    unsubscribe();
    signal.removeEventListener("abort", onAbort);
  }
}
