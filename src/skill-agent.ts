import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { runPi } from "./pi-runtime.js";
import type { AgentConfig, IntroSSEEvent, ResearchSSEEvent, SearchPlan, TimelineReport } from "./types.js";
import type { ResearchRequest } from "./agent.js";
import { normalizeBaseUrl } from "./storage.js";

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SKILLS_DIR = path.join(ROOT_DIR, "skills");
const RESEARCH_EXTENSION = path.join(ROOT_DIR, ".pi", "extensions", "research-tools.ts");
const COLORS = ["--viz-series-1", "--viz-series-2", "--viz-series-3", "--viz-series-4", "--viz-series-5", "--viz-series-6"];

function parseObject(text: string): Record<string, any> | null {
  const cleaned = text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  for (const candidate of [fenced?.[1], cleaned]) {
    if (!candidate) continue;
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try { return JSON.parse(candidate.slice(start, end + 1)); } catch { }
    }
  }
  return null;
}

function buildReport(raw: Record<string, any>, req: ResearchRequest, plan: SearchPlan, config: AgentConfig): TimelineReport {
  const papers = (Array.isArray(raw.papers) ? raw.papers : []).map((paper: Record<string, any>, index: number) => {
    const methodTypes = Array.isArray(paper.methodTypes) ? paper.methodTypes.map(String).filter(Boolean) : ["核心方法"];
    const region = String(paper.region || "国外").includes("国内") ? "国内" as const : "国外" as const;
    const url = String(paper.url || "");
    if (!/^https?:\/\//i.test(url)) throw new Error(`Skill 提交了无效的文献链接：${url || "空链接"}`);
    return {
      id: String(index + 1).padStart(2, "0"),
      date: String(paper.date || "2025.01").replace(/[/-]/g, "."),
      region,
      institution: String(paper.institution || (region === "国内" ? "国内研究机构" : "海外研究机构")),
      authors: String(paper.authors || "相关研究团队"),
      name: String(paper.name || `文献 ${index + 1}`),
      domain: String(paper.domain || req.topic),
      task: String(paper.domain || req.topic),
      methodTypes,
      method: String(paper.method || "详见原文方法章节。"),
      description: String(paper.method || ""),
      reason: String(paper.reason || "依据论文摘要与方法设计归类。"),
      venue: String(paper.venue || "学术出版物"),
      url,
    };
  }).filter((paper: Record<string, any>) => paper.name);
  if (!papers.length) throw new Error("Pi Agent 未提交有效时间轴文献。请检查模型是否支持工具调用，并确认模型服务连接正常。");

  papers.sort((a: any, b: any) => a.date.localeCompare(b.date));
  papers.forEach((paper: any, index: number) => { paper.id = String(index + 1).padStart(2, "0"); });
  const types = [...new Set<string>([
    ...(Array.isArray(raw.methodTypes) ? raw.methodTypes.map((item: any) => typeof item === "string" ? item : item?.name).filter(Boolean) : []),
    ...papers.flatMap((paper: any) => paper.methodTypes),
  ])];
  const years = papers.map((paper: any) => Number(paper.date.slice(0, 4))).filter(Number.isFinite);
  const minYear = Math.min(...years);
  const maxYear = Math.max(...years);
  const guide = raw.classificationGuide || {};

  return {
    id: `report-${Date.now()}-${randomUUID().slice(0, 6)}`,
    createdAt: new Date().toISOString(),
    topic: req.topic,
    targetCount: req.targetCount,
    yearSpan: minYear === maxYear ? String(minYear) : `${minYear}—${maxYear}`,
    title: String(raw.title || `${req.topic}：国内外研究方法时间轴`),
    subtitle: String(raw.subtitle || "国内外代表性文献、方法路线与研究问题"),
    classificationGuide: {
      summaryTitle: String(guide.summaryTitle || "分类口径说明"),
      paragraphs: Array.isArray(guide.paragraphs) ? guide.paragraphs.map(String) : [],
    },
    methodTypes: types.map((name, index) => ({ name, colorVar: COLORS[index % COLORS.length] })),
    searchPlan: plan,
    papers,
    footerSynthesis: String(raw.footerSynthesis || `围绕“${req.topic}”整理 ${papers.length} 篇可核验的学术文献。`),
    footnote: "日期优先取正式发表月；预印本取首发月。国内外按署名机构所在地划分。",
    modelUsed: `${config.modelId} (${config.baseUrl})`,
  };
}

function baseUrlForCli(config: AgentConfig): string {
  return normalizeBaseUrl(config.baseUrl);
}

export async function runSkillResearch(
  req: ResearchRequest,
  config: AgentConfig,
  emit: (event: ResearchSSEEvent) => void,
  signal: AbortSignal,
): Promise<TimelineReport> {
  const topic = req.topic.trim();
  const yearFrom = req.yearFrom || new Date().getFullYear() - 4;
  const targetCount = Math.min(Math.max(Math.round(req.targetCount || 10), 3), 30);
  const normalizedConfig = { ...config, baseUrl: baseUrlForCli(config) };
  const defaultPlan: SearchPlan = {
    topic,
    keywordsZh: [topic],
    keywordsEn: [topic],
    scopeSummary: `检索 ${yearFrom} 年以来国内外关于“${topic}”的代表性研究。`,
    subDirections: [],
    yearRange: `${yearFrom}—${new Date().getFullYear()}`,
  };
  let plan = defaultPlan;
  let submitted: Record<string, any> | null = null;
  let assistantText = "";
  let turnText = "";
  let errorMessage = "";
  const pendingToolCalls = new Map<string, { name: string; args: Record<string, any> }>();
  const systemSkill = path.join(SKILLS_DIR, "literature-research", "SKILL.md");

  emit({ type: "stage", stage: "planning", message: `Pi Agent CLI (${config.modelId}) 正在加载文献调研 Skill 并规划研究策略…` });
  await runPi({
    config: normalizedConfig,
    skills: [systemSkill],
    extension: RESEARCH_EXTENSION,
    signal,
    env: { PROJECT_RESEARCH_REQUEST: JSON.stringify({ topic, yearFrom, qualityMode: req.qualityMode || "high" }) },
    prompt: [
      `请执行学术主题调研 Skill，主题：${topic}`,
      `目标文献数：${targetCount}；起始年份：${yearFrom}；地区侧重：${req.regionFocus || "both"}；质量偏好：${req.qualityMode || "high"}。`,
      `由你决定检索轮次、关键词与筛选综合策略。完成后必须调用 submit_timeline 工具。`,
    ].join("\n"),
    onEvent(event) {
      if (event.type === "message_update") {
        const update = event.assistantMessageEvent || {};
        if (update.type === "text_delta" && update.delta) {
          assistantText += update.delta;
          turnText += update.delta;
          emit({ type: "assistant_delta", delta: update.delta });
        } else if (update.type === "thinking_delta" && update.delta) {
          emit({ type: "thinking_delta", delta: update.delta });
        }
      } else if (event.type === "message_end" && event.message?.role === "assistant") {
        const message = event.message;
        const toolCalls = Array.isArray(message.content) ? message.content.filter((item: any) => item.type === "toolCall") : [];
        if (toolCalls.length) {
          for (const call of toolCalls) {
            const args = call.arguments || {};
            pendingToolCalls.set(call.id, { name: call.name, args });
            if (call.name === "save_search_plan") {
              plan = { topic, keywordsZh: args.keywordsZh || [topic], keywordsEn: args.keywordsEn || [topic], scopeSummary: args.scopeSummary || defaultPlan.scopeSummary, subDirections: args.subDirections || [], yearRange: args.yearRange || defaultPlan.yearRange };
              emit({ type: "plan", plan });
              emit({ type: "stage", stage: "searching", message: "Pi Agent 已制定检索计划，按 Skill 自主开展文献检索…" });
            }
            const label = call.name === "academic_search" ? `学术检索：${args.query || ""}` : call.name === "save_search_plan" ? "保存检索计划" : "整理并提交时间轴";
            emit({ type: "tool_start", toolName: call.name, label, args });
          }
        } else if (turnText) {
          assistantText = turnText;
        }
        if (message.stopReason === "error" && message.errorMessage) errorMessage = message.errorMessage;
        turnText = "";
      } else if (event.type === "tool_execution_end") {
        const result = event.result || {};
        const details = result.details || {};
        const call = pendingToolCalls.get(event.toolCallId);
        if (call?.name === "submit_timeline" && details.submittedTimeline) submitted = details.submittedTimeline;
        if (call?.name === "save_search_plan") {
          const args = call.args;
          plan = { topic, keywordsZh: args.keywordsZh || [topic], keywordsEn: args.keywordsEn || [topic], scopeSummary: args.scopeSummary || defaultPlan.scopeSummary, subDirections: args.subDirections || [], yearRange: args.yearRange || defaultPlan.yearRange };
        }
        const summary = event.toolName === "academic_search"
          ? `命中 ${details.hitsCount ?? 0} 篇（${(details.sources || []).join(" / ") || "学术源"}）`
          : event.toolName === "submit_timeline" ? `已提交 ${details.count ?? 0} 篇` : "检索计划已保存";
        emit({ type: "tool_end", toolName: event.toolName, summary, hitsCount: details.hitsCount, isError: event.isError });
        pendingToolCalls.delete(event.toolCallId);
      } else if (event.type === "turn_end" && !submitted && assistantText) {
        const parsed = parseObject(assistantText);
        if (parsed && Array.isArray(parsed.papers)) submitted = parsed;
      } else if (event.type === "agent_end" && !submitted) {
        const messages = Array.isArray(event.messages) ? event.messages : [];
        const lastAssistant = [...messages].reverse().find((item: any) => item?.role === "assistant");
        if (lastAssistant) {
          const text = Array.isArray(lastAssistant.content) ? lastAssistant.content.filter((part: any) => part.type === "text").map((part: any) => part.text).join("\n") : "";
          const parsed = parseObject(text);
          if (parsed && Array.isArray(parsed.papers)) submitted = parsed;
        }
      } else if (event.type === "runtime_output") {
        emit({ type: "log", message: event.text });
      }
    },
  });

  if (errorMessage && !submitted) throw new Error(`Pi Agent 模型调用失败：${errorMessage}`);
  if (!submitted) throw new Error("Pi Agent 已结束，但未提交时间轴结构。请检查 Pi Agent 输出或模型工具调用能力。");
  const report = buildReport(submitted, { ...req, topic, targetCount, yearFrom }, plan, normalizedConfig);
  emit({ type: "stage", stage: "done", message: `调研完成，共整理 ${report.papers.length} 篇文献。` });
  return report;
}

export async function runEvidenceFinder(
  input: { claims: string; citationStyle?: string },
  config: AgentConfig,
  emit: (event: IntroSSEEvent | { type: "text_delta"; delta: string } | { type: "thinking_delta"; delta: string } | { type: "evidence_result"; text: string }) => void,
  signal: AbortSignal,
): Promise<string> {
  const skill = path.join(SKILLS_DIR, "academic-evidence-finder", "SKILL.md");
  let resultText = "";
  emit({ type: "stage", message: "Pi Agent 正在加载 Academic Evidence Finder Skill 并核验论点…" });
  await runPi({
    config: { ...config, baseUrl: baseUrlForCli(config) },
    skills: [skill],
    extension: path.join(ROOT_DIR, ".pi", "extensions", "evidence-tools.ts"),
    signal,
    env: { PROJECT_EVIDENCE_REQUEST: JSON.stringify({ claims: input.claims }) },
    prompt: [
      "请依照 Academic Evidence Finder Skill 执行任务。",
      `用户论点或段落：\n${input.claims}`,
      `引用格式偏好：${input.citationStyle || "author-year"}。`,
      "先原子化论点，再使用 academic_search 检索并核验支持、反例和证据边界，最后调用 submit_evidence 提交完整结果。",
    ].join("\n\n"),
    onEvent(event) {
      if (event.type === "message_update") {
        const update = event.assistantMessageEvent || {};
        if (update.type === "text_delta" && update.delta) {
          resultText += update.delta;
          emit({ type: "text_delta", delta: update.delta });
        } else if (update.type === "thinking_delta" && update.delta) emit({ type: "thinking_delta", delta: update.delta });
      } else if (event.type === "tool_execution_start") {
        emit({ type: "stage", message: `${event.toolName === "academic_search" ? `正在检索：${event.args?.query || ""}` : `正在执行 ${event.toolName}…`}` });
      } else if (event.type === "tool_execution_end" && event.toolName === "submit_evidence") {
        const text = event.result?.details?.evidenceResult;
        if (text) resultText = String(text);
      } else if (event.type === "agent_end" && !resultText) {
        const messages = Array.isArray(event.messages) ? event.messages : [];
        const last = [...messages].reverse().find((message: any) => message?.role === "assistant");
        if (last && Array.isArray(last.content)) resultText = last.content.filter((part: any) => part.type === "text").map((part: any) => part.text).join("\n");
      } else if (event.type === "runtime_output") emit({ type: "stage", message: event.text });
    },
  });
  if (!resultText.trim()) throw new Error("Pi Agent 未返回证据核验结果。");
  emit({ type: "evidence_result", text: resultText });
  return resultText;
}
