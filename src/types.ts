export interface AgentConfig {
  providerName: string;
  baseUrl: string;
  modelId: string;
  apiKey: string;
  apiType: "openai-completions" | "openai-responses";
  contextWindow: number;
  maxTokens: number;
  temperature: number;
}

export interface SearchPlan {
  topic: string;
  keywordsZh: string[];
  keywordsEn: string[];
  scopeSummary: string;
  subDirections: string[];
  yearRange: string;
}

export interface TimelinePaper {
  id: string;
  date: string; // YYYY.MM
  region: "国内" | "国外";
  institution: string;
  authors: string;
  name: string; // 论文简称或方法名
  domain?: string; // 从摘要中提取的研究领域（中文）
  task: string; // 兼容旧字段（等同于领域）
  methodTypes: string[]; // 方法类型（可多选）
  method: string; // 中文一句话：直白说明作者用什么创新方法解决了什么问题
  description?: string; // 兼容旧字段
  reason: string; // 分类依据与论文要点
  venue?: string; // 期刊/会议/预印本
  venueTier?: string; // 期刊/会议质量等级标签
  citedByCount?: number; // 被引次数
  url: string; // 原文链接
}

export interface MethodTypeLegend {
  name: string;
  colorVar: string;
  description?: string;
}

export interface GeneratedIntroduction {
  createdAt: string;
  language: "zh" | "en";
  venueStyle: "journal" | "conference" | "broad";
  citationStyle: "numeric" | "author-year";
  myStudyIdea?: string;
  content: string; // 正文（Markdown）
  references: string[]; // 与正文编号对应的真实参考文献列表
  modelUsed?: string;
  skillName: string;
}

export interface TimelineReport {
  id: string;
  createdAt: string;
  topic: string;
  targetCount: number;
  yearSpan: string;
  title: string;
  subtitle: string;
  classificationGuide: {
    summaryTitle: string;
    paragraphs: string[];
  };
  methodTypes: MethodTypeLegend[];
  searchPlan: SearchPlan;
  papers: TimelinePaper[];
  footerSynthesis: string;
  footnote: string;
  modelUsed?: string;
  isDemo?: boolean;
  introduction?: GeneratedIntroduction;
}

export interface SearchPaperHit {
  hitId: string;
  source: "OpenAlex" | "arXiv" | "Crossref";
  title: string;
  authors: string[];
  institutions: string[];
  countryCodes: string[];
  inferredRegion: "国内" | "国外" | "未知";
  date: string; // YYYY.MM
  year: number;
  venue: string;
  venueTier: string;
  isPeerReviewed: boolean;
  abstract: string;
  url: string;
  citedByCount?: number;
  fwci?: number;
  qualityScore: number;
}

export type ResearchSSEEvent =
  | { type: "stage"; stage: "planning" | "searching" | "synthesizing" | "done" | "error"; message: string }
  | { type: "plan"; plan: SearchPlan }
  | { type: "assistant_delta"; delta: string }
  | { type: "thinking_delta"; delta: string }
  | { type: "tool_start"; toolName: string; label: string; args: Record<string, unknown> }
  | { type: "tool_end"; toolName: string; summary: string; hitsCount?: number; isError?: boolean }
  | { type: "log"; message: string }
  | { type: "result"; report: TimelineReport }
  | { type: "error"; message: string };

export type IntroSSEEvent =
  | { type: "stage"; message: string }
  | { type: "thinking_delta"; delta: string }
  | { type: "text_delta"; delta: string }
  | { type: "done"; introduction: GeneratedIntroduction }
  | { type: "error"; message: string };
