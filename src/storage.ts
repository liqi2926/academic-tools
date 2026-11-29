import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AgentConfig, GeneratedIntroduction, TimelineReport } from "./types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "..", "data");
const CONFIG_PATH = path.join(DATA_DIR, "config.json");
const HISTORY_PATH = path.join(DATA_DIR, "history.json");

export const DEFAULT_CONFIG: AgentConfig = {
  providerName: "ollama",
  baseUrl: "http://127.0.0.1:11434/v1",
  modelId: "qwen3:8b",
  apiKey: "ollama",
  apiType: "openai-completions",
  contextWindow: 32768,
  maxTokens: 4096,
  temperature: 0.2,
};

export const DEMO_REPORT: TimelineReport = {
  id: "demo-text-summarization",
  createdAt: "2026-10-15T10:00:00.000Z",
  topic: "大模型文本摘要（示例模板）",
  targetCount: 10,
  yearSpan: "2025—2026",
  title: "大模型文本摘要：国内外研究方法时间轴",
  subtitle:
    "每篇聚焦三件事：作者与领域、方法类型、研究方法（一句话直白说明用什么创新方法解决什么问题）。",
  classificationGuide: {
    summaryTitle: "分类口径：免微调，等不等于纯算法？",
    paragraphs: [
      "不等于。调用现成大模型抽取、判断或生成，归为“模型调用／推理流程”；对模型或适配器更新参数，归为“模型微调”；训练专用图网络，归为“机器学习／专用网络”；用奖励训练策略，另标“强化学习”。",
      "检索、聚类、遍历等明确使用的步骤可标“算法组件”，但不代表整篇方法都靠纯算法实现。评测论文按主要贡献标注，对照组的微调不会自动算作作者方法的微调。",
    ],
  },
  methodTypes: [
    { name: "机器学习／专用网络", colorVar: "--viz-series-1" },
    { name: "模型微调", colorVar: "--viz-series-5" },
    { name: "强化学习", colorVar: "--viz-series-2" },
    { name: "模型调用／推理流程", colorVar: "--viz-series-3" },
    { name: "算法组件", colorVar: "--viz-series-6" },
    { name: "评测／基准", colorVar: "--viz-series-4" },
  ],
  searchPlan: {
    topic: "大模型文本摘要",
    keywordsZh: ["大模型文本摘要", "多模态摘要", "图检索增强摘要", "摘要事实一致性"],
    keywordsEn: [
      "LLM text summarization",
      "multimodal summarization",
      "GraphRAG summarization",
      "faithfulness evaluation summarization",
    ],
    scopeSummary:
      "覆盖 2025—2026 年国内外顶会（ACL、EMNLP、ICLR、CVPR）与预印本中围绕大模型文本及多模态摘要的代表性方法、图增强检索流程与事实核验基准。",
    subDirections: ["图增强多模态摘要", "长文档分层与检索修订", "事实一致性评测与核验", "微调与强化学习对齐"],
    yearRange: "2025—2026",
  },
  papers: [
    {
      id: "01",
      date: "2025.04",
      region: "国内",
      institution: "北京邮电大学、中南大学",
      authors: "Mai Zhang 等",
      name: "FactMS",
      domain: "图文新闻摘要",
      task: "图文新闻摘要",
      methodTypes: ["机器学习／专用网络"],
      method: "把正文和配图分别建成知识图，用专用网络融合两边的事实，减少摘要与配图不符的描述。",
      reason: "模型用交叉熵训练生成器；这属于专用神经网络学习，不能简单称为通用大模型微调。",
      venue: "Applied Sciences 2025",
      venueTier: "核心期刊",
      url: "https://doi.org/10.3390/app15084096",
    },
    {
      id: "02",
      date: "2025.07",
      region: "国内",
      institution: "天津工业大学等",
      authors: "Nayu Liu 等",
      name: "SARA",
      domain: "纯文字新闻摘要",
      task: "纯文字新闻摘要",
      methodTypes: ["强化学习", "机器学习／专用网络"],
      method: "先挑出关键句，再用奖励训练一个小网络动态控制解码参考权重，减少摘要偏离重点的问题。",
      reason: "强化学习更新的是控制解码权重的小型 MLP，基础语言模型参数保持不变。",
      venue: "ACL 2025",
      venueTier: "CCF-A 顶会",
      url: "https://aclanthology.org/2025.acl-long.1236/",
    },
    {
      id: "03",
      date: "2025.07",
      region: "国外",
      institution: "英国 · 爱丁堡大学",
      authors: "Litu Ou、Mirella Lapata",
      name: "上下文辅助的分层合并",
      domain: "纯文本长文摘要",
      task: "纯文本长文摘要",
      methodTypes: ["模型调用／推理流程", "算法组件"],
      method: "在合并分段摘要时检索原文，让模型对照原句修订，避免局部摘要错误在长文合并中被反复放大。",
      reason: "核心比较是如何检索、替换和修订中间摘要，而非训练一个新的生成器。",
      venue: "Findings of ACL 2025",
      venueTier: "CCF-A 顶会",
      url: "https://aclanthology.org/2025.findings-acl.289/",
    },
    {
      id: "04",
      date: "2025.07",
      region: "国外",
      institution: "美国 · 伊利诺伊大学厄巴纳–香槟分校",
      authors: "Haozhen Zhang 等",
      name: "Graph of Records",
      domain: "图检索增强文字摘要",
      task: "图检索增强文字摘要",
      methodTypes: ["机器学习／专用网络", "算法组件"],
      method: "把模拟问答记录连到原文证据段并训练图神经网络筛选节点，在有限上下文窗口内补全关键事实。",
      reason: "训练的是图检索器，图神经网络通过对比和排序目标学习挑选证据，并非单纯固定规则遍历。",
      venue: "ACL 2025",
      venueTier: "CCF-A 顶会",
      url: "https://aclanthology.org/2025.acl-long.1159/",
    },
    {
      id: "05",
      date: "2025.11",
      region: "国内",
      institution: "香港大学、北京邮电大学",
      authors: "Zirui Guo 等",
      name: "LightRAG",
      domain: "文本图检索框架",
      task: "文本图检索框架",
      methodTypes: ["模型调用／推理流程", "算法组件"],
      method: "先让模型抽取实体和关系建图，再按局部实体与全局主题双层检索，解决分散跨段落事实漏检的问题。",
      reason: "大模型负责抽取和回答，双层图检索负责选证据；按正式发表月排列。",
      venue: "Findings of EMNLP 2025",
      venueTier: "CCF-B / 高水平",
      url: "https://aclanthology.org/2025.findings-emnlp.568/",
    },
    {
      id: "06",
      date: "2025.11",
      region: "国外",
      institution: "韩国 · 首尔大学、Hyundai Card",
      authors: "Yeonseok Jeong 等",
      name: "NarrativeFactScore",
      domain: "文字摘要事实核验",
      task: "文字摘要事实核验",
      methodTypes: ["评测／基准", "模型调用／推理流程"],
      method: "为故事人物建立关系和状态图再让模型逐条核对摘要，精准找出人物错配、状态写错或要点遗漏。",
      reason: "核心是调用模型建图、取相关子图并充当事实裁判，不是微调摘要生成器。",
      venue: "EMNLP 2025",
      venueTier: "CCF-B / 高水平",
      url: "https://aclanthology.org/2025.emnlp-main.1204/",
    },
    {
      id: "07",
      date: "2026.04",
      region: "国内",
      institution: "厦门大学、香港理工大学",
      authors: "Zhishang Xiang 等",
      name: "GraphRAG-Bench",
      domain: "图检索适用条件评测",
      task: "图检索适用条件评测",
      methodTypes: ["评测／基准"],
      method: "让图检索和向量检索做同一套题并拆分统计准确性与证据覆盖，解决不清楚何时值得用图检索的难题。",
      reason: "主要贡献是构造基准与控制对照，并非提出新的训练或图遍历算法。",
      venue: "ICLR 2026",
      venueTier: "CCF-A 顶会",
      url: "https://proceedings.iclr.cc/paper_files/paper/2026/hash/6c9e01d6cefbbf4cdd265032550e767f-Abstract-Conference.html",
    },
    {
      id: "08",
      date: "2026.06",
      region: "国内",
      institution: "杭州电子科技大学等",
      authors: "Xiaoxing You 等",
      name: "Chain-of-Events",
      domain: "视频与文字多模态摘要",
      task: "视频与文字多模态摘要",
      methodTypes: ["模型调用／推理流程", "算法组件"],
      method: "先把文字拆成子事件再把视频片段对齐到对应事件免训练生成摘要，减少画面与叙述对不上的问题。",
      reason: "作者明确为免训练流程：用现成多模态模型推理并结合少量示例控制风格，不属于参数微调。",
      venue: "CVPR 2026",
      venueTier: "CCF-A 顶会",
      url: "https://openaccess.thecvf.com/content/CVPR2026/html/You_Cut_to_the_Chase_Training-free_Multimodal_Summarization_via_Chain-of-Events_CVPR_2026_paper.html",
    },
    {
      id: "09",
      date: "2026.07",
      region: "国外",
      institution: "美国 · 加州大学圣克鲁兹分校",
      authors: "Sicong Huang 等",
      name: "片段级反似然训练",
      domain: "新闻与对话摘要去幻觉",
      task: "新闻与对话摘要去幻觉",
      methodTypes: ["模型微调"],
      method: "让大模型标出摘要里没有原文依据的词段，再用片段级反似然损失 LoRA 微调，降低模型重复编造的概率。",
      reason: "更新的是 Llama-2 的 LoRA 适配参数；反似然是针对错误词段的训练损失，不是强化学习奖励。",
      venue: "TrustNLP @ ACL 2026",
      venueTier: "CCF-A 顶会",
      url: "https://aclanthology.org/2026.trustnlp-main.28/",
    },
    {
      id: "10",
      date: "2026.10",
      region: "国内",
      institution: "OPPO AI Center",
      authors: "Xianpeng Zhang 等",
      name: "MMLDSum-LLM",
      domain: "长图文文档摘要",
      task: "长图文文档摘要",
      methodTypes: ["模型微调", "强化学习"],
      method: "先加权微调模型聚焦关键图文，再用 GRPO 强化学习联合约束覆盖率与图文一致，减少长文摘要遗漏。",
      reason: "两阶段都直接更新模型参数：加权 SFT 属于模型微调，GRPO 属于强化学习对齐。",
      venue: "Findings of EMNLP 2026",
      venueTier: "CCF-B / 高水平",
      url: "https://aclanthology.org/2026.findings-emnlp.1987/",
    },
  ],
  footerSynthesis:
    "国内外研究脉络小结：近两年大模型摘要呈现出“免训练图/事件检索流程”与“细粒度事实核验/强化学习对齐”两条主线；国内团队在多模态图检索与长图文对齐方面非常活跃，国外团队在长文分层修订、事实核验基准与幻觉抑制训练上积累深厚。",
  footnote: "日期优先取正式发表月；预印本取首发月并注明版本。国内外按署名机构所在地划分。",
  modelUsed: "示例模板（内置参考数据）",
  isDemo: true,
};

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return DEFAULT_CONFIG.baseUrl;
  if (trimmed.endsWith("/v1")) return trimmed;
  // If user enters http://192.168.1.10:11434 or http://localhost:11434, append /v1 for OpenAI-compatible endpoint
  if (/\/api\/?$/i.test(trimmed)) {
    return trimmed.replace(/\/api\/?$/i, "/v1");
  }
  return `${trimmed}/v1`;
}

export function getOllamaRootUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  return trimmed.replace(/\/v1$/i, "").replace(/\/api$/i, "");
}

export function loadConfig(): AgentConfig {
  ensureDataDir();
  if (!fs.existsSync(CONFIG_PATH)) {
    saveConfig(DEFAULT_CONFIG);
    return { ...DEFAULT_CONFIG };
  }
  try {
    const raw = fs.readFileSync(CONFIG_PATH, "utf-8");
    const parsed = JSON.parse(raw) as Partial<AgentConfig>;
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      baseUrl: normalizeBaseUrl(parsed.baseUrl || DEFAULT_CONFIG.baseUrl),
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function saveConfig(next: Partial<AgentConfig>): AgentConfig {
  ensureDataDir();
  const current = fs.existsSync(CONFIG_PATH)
    ? (() => {
        try {
          return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf-8")) as Partial<AgentConfig>;
        } catch {
          return {};
        }
      })()
    : {};

  const merged: AgentConfig = {
    ...DEFAULT_CONFIG,
    ...current,
    ...next,
    baseUrl: normalizeBaseUrl(next.baseUrl ?? current.baseUrl ?? DEFAULT_CONFIG.baseUrl),
    apiKey: (next.apiKey ?? current.apiKey ?? "ollama").trim() || "ollama",
    modelId: (next.modelId ?? current.modelId ?? DEFAULT_CONFIG.modelId).trim() || DEFAULT_CONFIG.modelId,
    contextWindow: Number(next.contextWindow ?? current.contextWindow ?? DEFAULT_CONFIG.contextWindow) || 32768,
    maxTokens: Number(next.maxTokens ?? current.maxTokens ?? DEFAULT_CONFIG.maxTokens) || 4096,
    temperature: Number.isFinite(Number(next.temperature)) ? Number(next.temperature) : (current.temperature ?? 0.2),
  };

  fs.writeFileSync(CONFIG_PATH, JSON.stringify(merged, null, 2), "utf-8");
  return merged;
}

export function loadHistory(): TimelineReport[] {
  ensureDataDir();
  if (!fs.existsSync(HISTORY_PATH)) {
    return [DEMO_REPORT];
  }
  try {
    const raw = fs.readFileSync(HISTORY_PATH, "utf-8");
    const list = JSON.parse(raw) as TimelineReport[];
    if (!Array.isArray(list) || list.length === 0) return [DEMO_REPORT];
    return list;
  } catch {
    return [DEMO_REPORT];
  }
}

export function saveReportToHistory(report: TimelineReport): TimelineReport[] {
  ensureDataDir();
  const existing = loadHistory().filter((item) => item.id !== report.id);
  const updated = [report, ...existing].slice(0, 30);
  fs.writeFileSync(HISTORY_PATH, JSON.stringify(updated, null, 2), "utf-8");
  return updated;
}

export function deleteReportFromHistory(id: string): TimelineReport[] {
  ensureDataDir();
  const updated = loadHistory().filter((item) => item.id !== id);
  const finalList = updated.length > 0 ? updated : [DEMO_REPORT];
  fs.writeFileSync(HISTORY_PATH, JSON.stringify(finalList, null, 2), "utf-8");
  return finalList;
}

export function saveIntroductionToReport(reportId: string, introduction: GeneratedIntroduction): TimelineReport[] {
  ensureDataDir();
  const list = loadHistory();
  const idx = list.findIndex((r) => r.id === reportId);
  if (idx >= 0) {
    list[idx] = { ...list[idx], introduction };
    fs.writeFileSync(HISTORY_PATH, JSON.stringify(list, null, 2), "utf-8");
  }
  return list;
}
