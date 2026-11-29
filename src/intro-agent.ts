import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Agent } from "@mariozechner/pi-agent-core";
import type { Model } from "@mariozechner/pi-ai";
import type {
  AgentConfig,
  GeneratedIntroduction,
  IntroSSEEvent,
  TimelinePaper,
  TimelineReport,
} from "./types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const INTRO_SKILL_PATH = path.resolve(
  __dirname,
  "..",
  "skills",
  "imrad-introduction-writer",
  "SKILL.md"
);

export interface IntroGenerateOptions {
  report: TimelineReport;
  language?: "zh" | "en";
  venueStyle?: "journal" | "conference" | "broad";
  citationStyle?: "numeric" | "author-year";
  myStudyIdea?: string;
}

export function loadIntroductionSkill(): { name: string; path: string; content: string } {
  const content = fs.existsSync(INTRO_SKILL_PATH)
    ? fs.readFileSync(INTRO_SKILL_PATH, "utf-8")
    : "# IMRaD Introduction Skill\n按照宏观背景 -> 文献脉络与逐层聚焦 -> 研究空白 -> 本文研究的漏斗结构撰写引言。";
  return {
    name: "imrad-introduction-writer",
    path: INTRO_SKILL_PATH,
    content,
  };
}

function isReasoningModelId(modelId: string): boolean {
  return /\b(qwq|deepseek-r1|r1|qwen3|o1|o3|reasoner)\b/i.test(modelId || "");
}

function buildPiModel(config: AgentConfig): Model<"openai-completions"> {
  const effectiveMaxTokens = isReasoningModelId(config.modelId)
    ? Math.max(config.maxTokens || 4096, 8192)
    : Math.max(config.maxTokens || 4096, 4096);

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

function formatReferenceLine(paper: TimelinePaper, idx: number): string {
  const year = (paper.date || "").slice(0, 4) || "2025";
  const venuePart = paper.venue ? `${paper.venue}${paper.venueTier ? ` (${paper.venueTier})` : ""}` : paper.region;
  const parts = [
    `[${idx + 1}]`,
    `${paper.authors}.`,
    `${paper.name}.`,
    `${venuePart}, ${year}.`,
    paper.url ? paper.url : "",
  ].filter(Boolean);
  return parts.join(" ");
}

function stripThinkBlocks(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

/**
 * Strips any trailing model-generated "参考文献 / References" section so we always
 * attach the 100% grounded reference list built from the timeline papers.
 */
function stripTrailingReferences(text: string): string {
  const idx = text.search(/\n(?:#{1,3}\s*)?(?:\*\*)?(?:参考文献|References)(?:\*\*)?\s*(?:\n|$)/i);
  if (idx > 120) {
    return text.slice(0, idx).trim();
  }
  return text.trim();
}

export async function runIntroductionWriterAgent(
  options: IntroGenerateOptions,
  config: AgentConfig,
  emit: (ev: IntroSSEEvent) => void,
  signal: AbortSignal
): Promise<GeneratedIntroduction> {
  const { report } = options;
  const language = options.language === "en" ? "en" : "zh";
  const venueStyle =
    options.venueStyle === "conference" || options.venueStyle === "broad"
      ? options.venueStyle
      : "journal";
  const citationStyle = options.citationStyle === "author-year" ? "author-year" : "numeric";
  const myStudyIdea = (options.myStudyIdea || "").trim();

  const skill = loadIntroductionSkill();
  const papers = Array.isArray(report.papers) ? report.papers : [];
  if (papers.length === 0) {
    throw new Error("当前时间轴没有文献，无法生成引言。");
  }

  const venueStyleDesc =
    venueStyle === "conference"
      ? "计算机/AI 顶会论文（NeurIPS/ICML/ICLR/ACL/CVPR 风格）：4 段紧凑结构，动机锐利，末段给出 (1)(2)(3) 编号贡献列表。"
      : venueStyle === "broad"
        ? "综合顶刊 / 跨学科期刊（Nature/Science 风格）：4 段凝练流畅，面向非细分专家，突出宏观意义与核心突破，不加贡献编号。"
        : "标准领域期刊 / 中文核心（IMRaD 标准格式）：4–5 段完整漏斗结构，背景扎实、国内外研究进展按技术路线归类、空白推导严谨。";

  const citationDesc =
    citationStyle === "author-year"
      ? language === "en"
        ? "使用作者年份引文格式，如 (Zhang et al., 2025)"
        : "使用作者年份引文格式，如（Zhang 等, 2025）"
      : "使用数字方括号引文格式，如 [1]、[2, 3]，编号严格对应下方提供的文献序号";

  const languageDesc =
    language === "en"
      ? "Write the entire Introduction in polished academic English, strictly following IMRaD verb tense rules (Present tense for established facts, Past tense for prior studies, Present/Past tense for this study's aims)."
      : "全文使用严谨流畅的简体中文学术书面语撰写（专有名词、方法简称与英文作者名可保留英文）。";

  const paperCatalog = papers
    .map((p, idx) => {
      const year = (p.date || "").slice(0, 4) || "2025";
      const types = (p.methodTypes || []).join("、") || "相关方法";
      const venueInfo = [p.venue, p.venueTier].filter(Boolean).join(" / ");
      return [
        `[${idx + 1}] ${p.name} (${year}, ${p.region})`,
        `  作者: ${p.authors} | 领域: ${p.domain || p.task}`,
        `  方法类型: ${types}${venueInfo ? ` | 来源: ${venueInfo}` : ""}`,
        `  核心方法与解决的问题: ${p.method || p.description || ""}`,
        p.reason ? `  补充要点: ${p.reason}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n");

  const systemPrompt = [
    "你是内置在“文献主题调研和时间轴可视化”工具中的 Pi Agent 学术写作专家。",
    "你必须严格遵循以下项目内置 Skill《imrad-introduction-writer》的撰写规范来生成引言：",
    "",
    "================ SKILL: imrad-introduction-writer ================",
    skill.content,
    "==================================================================",
    "",
    "补充执行要求：",
    `- ${languageDesc}`,
    `- 目标体裁：${venueStyleDesc}`,
    `- 引文格式：${citationDesc}`,
    "- 直接输出完整的引言正文段落，不要输出“第1段：宏观背景”之类的草稿小标题，也不要重复输出文末参考文献列表（系统会在正文后自动附带精确核验的参考文献列表）。",
    "- 严禁编造不在下方文献列表中的文献或编号。",
  ].join("\n");

  const userPrompt = [
    `请根据以下已调研整理的「${report.topic}」国内外文献时间轴（共 ${papers.length} 篇，跨度 ${report.yearSpan || "近年"}），严格按照 IMRaD 引言撰写 Skill 生成一篇结构完整、可直接用于论文的引言（Introduction）：`,
    "",
    myStudyIdea
      ? `【本文拟开展的研究思路（请自然融入末段“This Study”）】：\n${myStudyIdea}`
      : "【末段“This Study”提示】：用户暂未指定自身方法，请基于前面文献梳理出的核心研究空白，在末段凝练出针对性明确、逻辑闭环的研究目标与可行研究思路（可用“针对上述问题，本文拟……”自然收束）。",
    "",
    report.footerSynthesis ? `【已有国内外趋势小结供参考】：\n${report.footerSynthesis}\n` : "",
    "【本次调研的真实文献清单（仅允许引用以下文献）】：",
    paperCatalog,
  ]
    .filter(Boolean)
    .join("\n");

  const model = buildPiModel(config);
  const agent = new Agent({
    initialState: {
      systemPrompt,
      model,
      tools: [],
      thinkingLevel: "off",
    },
    getApiKey: () => config.apiKey || "ollama",
  });

  const onAbort = () => agent.abort();
  signal.addEventListener("abort", onAbort, { once: true });

  // Stream filter to cleanly separate inline <think>...</think> blocks emitted by reasoning models like qwq:32b
  let rawAccumulated = "";
  let inThink = false;
  let pendingTagBuf = "";

  const pushTextChunk = (delta: string) => {
    rawAccumulated += delta;
    let buf = pendingTagBuf + delta;
    pendingTagBuf = "";

    while (buf.length > 0) {
      if (inThink) {
        const endIdx = buf.indexOf("</think>");
        if (endIdx >= 0) {
          const thinkPart = buf.slice(0, endIdx);
          if (thinkPart) emit({ type: "thinking_delta", delta: thinkPart });
          buf = buf.slice(endIdx + "</think>".length);
          inThink = false;
        } else {
          // Hold possible partial closing tag
          const holdLen = Math.min(buf.length, 8);
          const safe = buf.slice(0, buf.length - holdLen);
          if (safe) emit({ type: "thinking_delta", delta: safe });
          pendingTagBuf = buf.slice(buf.length - holdLen);
          break;
        }
      } else {
        const startIdx = buf.indexOf("<think>");
        if (startIdx >= 0) {
          const textPart = buf.slice(0, startIdx);
          if (textPart) emit({ type: "text_delta", delta: textPart });
          buf = buf.slice(startIdx + "<think>".length);
          inThink = true;
        } else {
          const holdLen = Math.min(buf.length, 7);
          const safe = buf.slice(0, buf.length - holdLen);
          if (safe) emit({ type: "text_delta", delta: safe });
          pendingTagBuf = buf.slice(buf.length - holdLen);
          break;
        }
      }
    }
  };

  const unsubscribe = agent.subscribe((event) => {
    if (event.type === "message_update") {
      const sub = event.assistantMessageEvent;
      if (sub.type === "thinking_delta" && sub.delta) {
        emit({ type: "thinking_delta", delta: sub.delta });
      } else if (sub.type === "text_delta" && sub.delta) {
        pushTextChunk(sub.delta);
      }
    }
  });

  try {
    emit({
      type: "stage",
      message: `已加载 Skill「${skill.name}」，Pi Agent (${config.modelId}) 正在按 IMRaD 漏斗结构整合 ${papers.length} 篇文献撰写引言…`,
    });

    await agent.prompt(userPrompt);

    // Flush any remaining buffered text
    if (pendingTagBuf) {
      emit({ type: inThink ? "thinking_delta" : "text_delta", delta: pendingTagBuf });
      pendingTagBuf = "";
    }

    if (signal.aborted) {
      throw new Error("引言生成已取消");
    }

    if (agent.state.errorMessage && !rawAccumulated.trim()) {
      throw new Error(`Pi Agent 生成引言失败：${agent.state.errorMessage}`);
    }

    const cleanedBody = stripTrailingReferences(stripThinkBlocks(rawAccumulated));
    if (!cleanedBody) {
      throw new Error("模型未返回有效引言正文，请通过右上角的「Pi Agent 配置」检查模型服务，或调大 Max Tokens。");
    }

    const references = papers.map((p, idx) => formatReferenceLine(p, idx));
    const introduction: GeneratedIntroduction = {
      createdAt: new Date().toISOString(),
      language,
      venueStyle,
      citationStyle,
      myStudyIdea: myStudyIdea || undefined,
      content: cleanedBody,
      references,
      modelUsed: `${config.modelId} (${config.baseUrl})`,
      skillName: skill.name,
    };

    emit({ type: "done", introduction });
    return introduction;
  } finally {
    unsubscribe();
    signal.removeEventListener("abort", onAbort);
  }
}
