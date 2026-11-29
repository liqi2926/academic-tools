import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import multer from "multer";
import {
  deleteReportFromHistory,
  getOllamaRootUrl,
  loadConfig,
  loadHistory,
  normalizeBaseUrl,
  saveConfig,
  saveIntroductionToReport,
  saveReportToHistory,
} from "./storage.js";
import { isPiInstalled, projectPaths, runPi } from "./pi-runtime.js";
import { runEvidenceFinder, runSkillResearch } from "./skill-agent.js";
import { searchSingleDocumentSentence, splitDocumentSentences, type DocumentParagraph, type DocumentEvidenceResult, type EvidenceTask } from "./document-agent.js";
import { exportDocument, parseDocument, renderDocument, type DocumentFormat } from "./document-processing.js";
import { generateStandaloneTimelineHtml } from "./exporter.js";
import type { IntroSSEEvent, ResearchSSEEvent, TimelineReport } from "./types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, "..", "public");
const APP_BASE_PATH = String(process.env.APP_BASE_PATH || "").trim().replace(/^\/+|\/+$/g, "");
const MOUNT_PATH = APP_BASE_PATH ? `/${APP_BASE_PATH}` : "/";

const app = express();
app.use(cors());
app.use(express.json({ limit: "20mb" }));
app.use(MOUNT_PATH, express.static(PUBLIC_DIR));
const router = express.Router();
app.use(MOUNT_PATH, router);
const documentUpload = multer({ storage: multer.memoryStorage(), defParamCharset: "utf8", limits: { fileSize: 10 * 1024 * 1024, files: 1 } });
const documentSessions = new Map<string, {
  html: string;
  format: DocumentFormat;
  fileName: string;
  paragraphs: DocumentParagraph[];
  sentences: EvidenceTask[];
  results: DocumentEvidenceResult[];
  searchController?: AbortController;
  createdAt: number;
}>();

function getDocumentSession(id: unknown) {
  if (typeof id !== "string" || !/^[a-f0-9-]{36}$/i.test(id)) return undefined;
  const session = documentSessions.get(id);
  if (!session || Date.now() - session.createdAt > 2 * 60 * 60 * 1000) {
    documentSessions.delete(id);
    return undefined;
  }
  return session;
}

function storeDocumentSession(session: Omit<NonNullable<ReturnType<typeof getDocumentSession>>, "createdAt">) {
  const now = Date.now();
  for (const [id, existing] of documentSessions) {
    if (now - existing.createdAt > 2 * 60 * 60 * 1000) documentSessions.delete(id);
  }
  while (documentSessions.size >= 20) documentSessions.delete(documentSessions.keys().next().value!);
  const id = randomUUID();
  documentSessions.set(id, { ...session, createdAt: now });
  return id;
}

function sendDocumentEvents(res: express.Response, controller: AbortController, work: (emit: (event: Record<string, unknown>) => void) => Promise<void>) {
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();
  const send = (event: Record<string, unknown>) => {
    if (!res.writableEnded && !res.destroyed) res.write(`data: ${JSON.stringify(event)}\n\n`);
  };
  const abortWork = () => { if (!res.writableEnded) controller.abort(); };
  res.on("close", abortWork);
  void work(send).catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    if (message !== "任务已取消") send({ type: "error", message });
  }).finally(() => {
    if (!res.writableEnded) res.end();
    res.off("close", abortWork);
  });
}

router.get("/api/health", (_req, res) => {
  res.json({ ok: true, time: new Date().toISOString(), basePath: MOUNT_PATH === "/" ? "" : MOUNT_PATH, piInstalled: isPiInstalled(), piVersion: "0.73.1", piHome: projectPaths().piHome });
});

// Page 2: Configuration APIs
router.get("/api/config", (_req, res) => {
  res.json({ ok: true, config: loadConfig() });
});

router.post("/api/config", (req, res) => {
  try {
    const saved = saveConfig(req.body || {});
    res.json({ ok: true, config: saved });
  } catch (err) {
    res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});

// Fetch models from LAN Ollama (/api/tags) or OpenAI-compatible (/v1/models)
router.post("/api/config/models", async (req, res) => {
  const rawBaseUrl = String(req.body?.baseUrl || loadConfig().baseUrl || "").trim();
  const apiKey = String(req.body?.apiKey || loadConfig().apiKey || "ollama").trim();
  const rootUrl = getOllamaRootUrl(rawBaseUrl);
  const v1Url = normalizeBaseUrl(rawBaseUrl);

  const models: Array<{ id: string; size?: string; source: string }> = [];
  const errors: string[] = [];

  // Try Ollama native /api/tags first (richest info for LAN Ollama)
  try {
    const resp = await fetch(`${rootUrl}/api/tags`, {
      signal: AbortSignal.timeout(5000),
    });
    if (resp.ok) {
      const data = (await resp.json()) as { models?: Array<{ name?: string; model?: string; size?: number }> };
      for (const m of data.models || []) {
        const id = m.name || m.model;
        if (id) {
          const gb = typeof m.size === "number" ? `${(m.size / 1e9).toFixed(1)} GB` : undefined;
          models.push({ id, size: gb, source: "ollama" });
        }
      }
    } else {
      errors.push(`/api/tags HTTP ${resp.status}`);
    }
  } catch (err) {
    errors.push(`/api/tags: ${err instanceof Error ? err.message : String(err)}`);
  }

  // Fallback to OpenAI-compatible /v1/models
  if (models.length === 0) {
    try {
      const resp = await fetch(`${v1Url}/models`, {
        headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
        signal: AbortSignal.timeout(5000),
      });
      if (resp.ok) {
        const data = (await resp.json()) as { data?: Array<{ id?: string }> };
        for (const m of data.data || []) {
          if (m.id) models.push({ id: m.id, source: "openai-v1" });
        }
      } else {
        errors.push(`/v1/models HTTP ${resp.status}`);
      }
    } catch (err) {
      errors.push(`/v1/models: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (models.length > 0) {
    res.json({ ok: true, models, normalizedBaseUrl: v1Url });
  } else {
    res.status(502).json({
      ok: false,
      error: `无法从 ${rootUrl} 获取模型列表，请确认局域网 Ollama 服务已启动并开启跨机访问 (OLLAMA_HOST=0.0.0.0)。详情：${errors.join(" | ")}`,
      normalizedBaseUrl: v1Url,
    });
  }
});

// Test connectivity & model chat completion
router.post("/api/config/test", async (req, res) => {
  const cfg = {
    ...loadConfig(),
    ...(req.body || {}),
  };
  const v1Url = normalizeBaseUrl(cfg.baseUrl);
  const startedAt = Date.now();

  try {
    const resp = await fetch(`${v1Url}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey || "ollama"}`,
      },
      body: JSON.stringify({
        model: cfg.modelId,
        messages: [{ role: "user", content: "Reply with OK only." }],
        max_tokens: 16,
        temperature: 0,
      }),
      signal: AbortSignal.timeout(15000),
    });

    const latencyMs = Date.now() - startedAt;
    if (!resp.ok) {
      const errBody = await resp.text().catch(() => "");
      res.status(502).json({
        ok: false,
        latencyMs,
        error: `服务返回 HTTP ${resp.status}：${errBody.slice(0, 260) || resp.statusText}`,
      });
      return;
    }

    const data = (await resp.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const reply = data.choices?.[0]?.message?.content?.trim() || "(空响应)";
    res.json({
      ok: true,
      latencyMs,
      reply,
      normalizedBaseUrl: v1Url,
      modelId: cfg.modelId,
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      latencyMs: Date.now() - startedAt,
      error: `连接失败：${err instanceof Error ? err.message : String(err)}`,
    });
  }
});

// History APIs
router.get("/api/history", (_req, res) => {
  res.json({ ok: true, history: loadHistory() });
});

router.delete("/api/history/:id", (req, res) => {
  const updated = deleteReportFromHistory(req.params.id);
  res.json({ ok: true, history: updated });
});

// Export standalone HTML timeline
router.post("/api/export/html", (req, res) => {
  const report = req.body?.report as TimelineReport | undefined;
  if (!report || !Array.isArray(report.papers)) {
    res.status(400).json({ ok: false, error: "缺少有效的时间轴报告数据" });
    return;
  }
  const html = generateStandaloneTimelineHtml(report);
  const safeName = (report.topic || "文献研究时间轴").replace(/[\\/:*?"<>|]/g, "_").slice(0, 40);
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(`${safeName}-时间轴.html`)}`);
  res.send(html);
});

// Page 1: Streaming research driven by the project literature-research Skill
router.post("/api/research", async (req, res) => {
  const topic = String(req.body?.topic || "").trim();
  const targetCount = Number(req.body?.targetCount) || 10;
  const yearFrom = req.body?.yearFrom ? Number(req.body.yearFrom) : undefined;
  const regionFocus =
    req.body?.regionFocus === "domestic" || req.body?.regionFocus === "international"
      ? req.body.regionFocus
      : "both";
  const qualityMode =
    req.body?.qualityMode === "strict" || req.body?.qualityMode === "broad"
      ? req.body.qualityMode
      : "high";

  if (!topic) {
    res.status(400).json({ ok: false, error: "请输入研究主题" });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const sendEvent = (ev: ResearchSSEEvent) => {
    if (res.writableEnded) return;
    res.write(`data: ${JSON.stringify(ev)}\n\n`);
  };

  const controller = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) {
      controller.abort();
    }
  });

  const config = loadConfig();

  try {
    const report = await runSkillResearch(
      { topic, targetCount, yearFrom, regionFocus, qualityMode },
      config,
      sendEvent,
      controller.signal
    );
    saveReportToHistory(report);
    sendEvent({ type: "result", report });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg !== "任务已取消") {
      sendEvent({ type: "stage", stage: "error", message: msg });
      sendEvent({ type: "error", message: msg });
    }
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
});

router.get("/api/skills", (_req, res) => {
  const skills = fs.readdirSync(path.join(__dirname, "..", "skills"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const skillPath = path.join(__dirname, "..", "skills", entry.name, "SKILL.md");
      const content = fs.existsSync(skillPath) ? fs.readFileSync(skillPath, "utf-8") : "";
      return { name: entry.name, path: skillPath, description: content.match(/^description:\s*(.+)$/m)?.[1] || "" };
    });
  res.json({ ok: true, skills, piInstalled: isPiInstalled() });
});

router.get("/api/skills/evidence-finder", (_req, res) => {
  const skillPath = path.join(__dirname, "..", "skills", "academic-evidence-finder", "SKILL.md");
  res.json({ ok: true, skill: { name: "academic-evidence-finder", path: skillPath, content: fs.readFileSync(skillPath, "utf-8") } });
});

router.get("/api/skills/introduction", (_req, res) => {
  const skillPath = path.join(__dirname, "..", "skills", "imrad-introduction-writer", "SKILL.md");
  res.json({ ok: true, skill: { name: "imrad-introduction-writer", path: skillPath, content: fs.readFileSync(skillPath, "utf-8") } });
});

router.post("/api/evidence/find", async (req, res) => {
  const claims = String(req.body?.claims || "").trim();
  if (!claims) {
    res.status(400).json({ ok: false, error: "请输入需要查找证据的论点或段落" });
    return;
  }
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();
  const sendEvent = (event: Record<string, unknown>) => {
    if (!res.writableEnded) res.write(`data: ${JSON.stringify(event)}\n\n`);
  };
  const controller = new AbortController();
  res.on("close", () => { if (!res.writableEnded) controller.abort(); });
  try {
    const result = await runEvidenceFinder(
      { claims, citationStyle: String(req.body?.citationStyle || "author-year") },
      loadConfig(),
      sendEvent,
      controller.signal,
    );
    sendEvent({ type: "done", text: result });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message !== "任务已取消") sendEvent({ type: "error", message });
  } finally {
    if (!res.writableEnded) res.end();
  }
});

router.post("/api/documents/parse", (req, res, next) => {
  void documentUpload.single("document")(req, res, (error) => {
    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
      res.status(413).json({ ok: false, error: "文件超过 10 MB 大小限制。" });
      return;
    }
    if (error) {
      res.status(400).json({ ok: false, error: error.message });
      return;
    }
    next();
  });
}, async (req, res) => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ ok: false, error: "请上传 Markdown 或 Word（.docx）文件。" });
    return;
  }
  const extension = path.extname(file.originalname).toLowerCase();
  if (extension !== ".md" && extension !== ".markdown" && extension !== ".docx") {
    res.status(415).json({ ok: false, error: "仅支持 .md、.markdown 和 .docx 文件，不支持旧版 .doc。" });
    return;
  }
  if (!file.size) {
    res.status(400).json({ ok: false, error: "上传的文档为空。" });
    return;
  }
  try {
    const format = extension === ".docx" ? "docx" : "markdown";
    const parsed = await parseDocument(format, format === "docx" ? file.buffer : file.buffer.toString("utf8"));
    if (!parsed.paragraphs.length) throw new Error("文档中没有可处理的段落内容。");
    const fileName = path.basename(file.originalname.replace(/\\/g, "/")).normalize("NFC");
    const sentences = parsed.paragraphs.flatMap(splitDocumentSentences);
    const html = renderDocument(parsed.html, sentences, [], true).html;
    const sessionId = storeDocumentSession({ html: parsed.html, format, fileName, paragraphs: parsed.paragraphs, sentences, results: [] });
    res.json({ ok: true, sessionId, format, fileName, html, sentences: sentences.map(({ id }) => id), warnings: parsed.warnings });
  } catch (error) {
    res.status(400).json({ ok: false, error: `无法解析文档：${error instanceof Error ? error.message : String(error)}` });
  }
});

router.post("/api/documents/search", (req, res) => {
  const session = getDocumentSession(req.body?.sessionId);
  if (!session) {
    res.status(404).json({ ok: false, error: "文档会话已过期，请重新上传文档。" });
    return;
  }
  const taskIds = Array.isArray(req.body?.taskIds) ? req.body.taskIds : [];
  if (!taskIds.length || taskIds.length > 500 || taskIds.some((id: unknown) => typeof id !== "string")) {
    res.status(400).json({ ok: false, error: "请提交有效的论据任务（最多 500 条）。" });
    return;
  }
  const requestedIds = new Set(taskIds as string[]);
  const validatedTasks = session.sentences.filter((task) => requestedIds.has(task.id));
  if (validatedTasks.length !== requestedIds.size) {
    res.status(400).json({ ok: false, error: "任务与文档原文不匹配，请重新选择句子。" });
    return;
  }
  if (session.searchController && !session.searchController.signal.aborted) {
    res.status(409).json({ ok: false, error: "本篇文档正在检索，请等待当前任务结束。" });
    return;
  }
  const controller = new AbortController();
  session.searchController = controller;
  const guidance = String(req.body?.guidance || "").slice(0, 1000);
  sendDocumentEvents(res, controller, async (emit) => {
    try {
      const config = loadConfig();
      const results = new Map(session.results.map((result) => [result.taskId, result]));
      for (const [index, task] of validatedTasks.entries()) {
        if (controller.signal.aborted) throw new Error("任务已取消");
        emit({ type: "task_start", taskId: task.id, index: index + 1, total: validatedTasks.length });
        let result: DocumentEvidenceResult;
        let isError = false;
        try {
          const found = await searchSingleDocumentSentence({ paragraphs: session.paragraphs, task, guidance }, config, emit, controller.signal);
          result = {
            taskId: task.id,
            citations: found.citations.slice(0, 2).filter((citation) => citation.title && citation.year && citation.authors).map((citation) => ({
              title: String(citation.title || "").slice(0, 500),
              year: String(citation.year || "").replace(/[^\d-]/g, "").slice(0, 9),
              authors: String(citation.authors || "").slice(0, 600),
              url: /^https?:\/\//i.test(citation.url) ? citation.url.slice(0, 2000) : "",
              hitId: String(citation.hitId || "").slice(0, 30),
            })),
            note: String(found.note || "").slice(0, 500),
          };
        } catch (error) {
          isError = true;
          result = {
            taskId: task.id,
            citations: [],
            note: `检索失败：${error instanceof Error ? error.message : String(error)}`.slice(0, 500),
          };
        }
        if (controller.signal.aborted) throw new Error("任务已取消");
        results.set(task.id, result);
        session.results = [...results.values()];
        const currentRender = renderDocument(session.html, session.sentences, session.results, true);
        emit({ type: "task_done", taskId: task.id, index: index + 1, total: validatedTasks.length, result, html: currentRender.html, references: currentRender.references, isError });
      }
      emit({ type: "done", results: session.results });
    } finally {
      if (session.searchController === controller) session.searchController = undefined;
    }
  });
});

function closeDocumentSession(req: express.Request, res: express.Response) {
  const sessionId = Array.isArray(req.params.sessionId) ? req.params.sessionId[0] : req.params.sessionId;
  const session = getDocumentSession(sessionId);
  if (!session) {
    res.status(404).json({ ok: false, error: "文档会话已过期。" });
    return;
  }
  session.searchController?.abort();
  documentSessions.delete(sessionId);
  res.json({ ok: true });
}

router.delete("/api/documents/:sessionId", closeDocumentSession);
router.post("/api/documents/:sessionId/close", closeDocumentSession);

router.post("/api/documents/export", async (req, res) => {
  try {
    const session = getDocumentSession(req.body?.sessionId);
    if (!session) throw new Error("文档会话已过期，请重新上传文档。");
    const output = req.body?.output === "markdown" ? "markdown" : "word";
    const exported = await exportDocument(session.format, session.html, session.sentences, session.results);
    const baseName = String(session?.fileName || req.body?.fileName || "evidence-document").replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|]/g, "_").slice(0, 80) || "evidence-document";
    if (output === "markdown") {
      res.setHeader("Content-Type", "text/markdown; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(`${baseName}-论据版.md`)}`);
      res.send(exported.markdown);
    } else {
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
      res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(`${baseName}-论据版.docx`)}`);
      res.send(exported.docx);
    }
  } catch (error) {
    res.status(400).json({ ok: false, error: error instanceof Error ? error.message : String(error) });
  }
});

// Generate Introduction through the project Pi CLI + IMRaD Skill (SSE)
router.post("/api/introduction/generate", async (req, res) => {
  const report = req.body?.report as TimelineReport | undefined;
  if (!report || !Array.isArray(report.papers) || report.papers.length === 0) {
    res.status(400).json({ ok: false, error: "当前时间轴缺少文献数据，无法生成引言" });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const sendEvent = (ev: IntroSSEEvent) => {
    if (res.writableEnded) return;
    res.write(`data: ${JSON.stringify(ev)}\n\n`);
  };

  const controller = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) controller.abort();
  });

  const config = loadConfig();

  try {
    const skillPath = path.join(__dirname, "..", "skills", "imrad-introduction-writer", "SKILL.md");
    const language = req.body?.language === "en" ? "en" : "zh";
    const venueStyle = req.body?.venueStyle || "journal";
    const citationStyle = req.body?.citationStyle || "numeric";
    const myStudyIdea = String(req.body?.myStudyIdea || "").trim();
    const paperCatalog = report.papers.map((paper, index) =>
      `[${index + 1}] ${paper.name} (${paper.date}, ${paper.region})\n作者：${paper.authors}；领域：${paper.domain || paper.task}；方法类型：${paper.methodTypes.join("、")}；来源：${paper.venue || "未知"}\n核心方法：${paper.method}\n链接：${paper.url}`
    ).join("\n\n");
    let content = "";
    await runPi({
      config,
      skills: [skillPath],
      signal: controller.signal,
      prompt: [
        `按 IMRaD 引言撰写 Skill，为主题「${report.topic}」撰写论文引言。`,
        `语言：${language === "en" ? "英语" : "简体中文"}；体裁：${venueStyle}；引文格式：${citationStyle}。`,
        myStudyIdea ? `本文研究思路：${myStudyIdea}` : "根据文献归纳研究空白并提出适度的研究目标，不要声称已完成用户未提供的工作。",
        "只允许引用以下已调研文献，正文引文序号对应列表序号，不要伪造结论。",
        paperCatalog,
        "直接输出完整引言正文，不输出参考文献章节。",
      ].join("\n\n"),
      onEvent(event) {
        if (event.type === "message_update") {
          const update = event.assistantMessageEvent || {};
          if (update.type === "text_delta" && update.delta) {
            content += update.delta;
            sendEvent({ type: "text_delta", delta: update.delta });
          } else if (update.type === "thinking_delta" && update.delta) sendEvent({ type: "thinking_delta", delta: update.delta });
        }
      },
    });
    content = content.replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/\n(?:#{1,3}\s*)?(?:\*\*)?(?:参考文献|References)(?:\*\*)?\s*(?:\n|$)[\s\S]*$/i, "").trim();
    if (!content) throw new Error("Pi Agent 未返回有效引言正文");
    const references = report.papers.map((paper, index) =>
      `[${index + 1}] ${paper.authors}. ${paper.name}. ${paper.venue || paper.region}, ${(paper.date || "").slice(0, 4)}. ${paper.url}`
    );
    const introduction = {
      createdAt: new Date().toISOString(),
      language,
      venueStyle,
      citationStyle,
      myStudyIdea: myStudyIdea || undefined,
      content,
      references,
      modelUsed: `${config.modelId} (${config.baseUrl})`,
      skillName: "imrad-introduction-writer",
    } as const;
    sendEvent({ type: "done", introduction });
    if (report.id) {
      saveIntroductionToReport(report.id, introduction);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg !== "任务已取消") sendEvent({ type: "error", message: msg });
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
});

// SPA fallback
router.get("/{*splat}", (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

const PORT = Number(process.env.PORT) || 3456;
app.listen(PORT, "0.0.0.0", () => {
  const publicUrl = `http://localhost:${PORT}${MOUNT_PATH === "/" ? "/" : `${MOUNT_PATH}/`}`;
  console.log(`\n================================================`);
  console.log(`  文献主题调研与时间轴可视化工具 已启动`);
  console.log(`  访问地址: ${publicUrl}`);
  if (APP_BASE_PATH) console.log(`  部署前缀: ${MOUNT_PATH}`);
  console.log(`================================================\n`);
});

