const SERIES_VARS = [
  "--viz-series-1",
  "--viz-series-2",
  "--viz-series-3",
  "--viz-series-4",
  "--viz-series-5",
  "--viz-series-6",
];

const APP_BASE_URL = new URL(".", window.location.href);
const apiUrl = (pathname) => new URL(pathname.replace(/^\//, ""), APP_BASE_URL).toString();

let currentConfig = null;
let historyList = [];
let currentReport = null;
let activeController = null;
let introController = null;
let activeTypeColors = new Map();
let cachedSkillText = null;
let documentData = null;
let documentResults = [];
let documentController = null;
let documentLoadController = null;
let documentBusy = false;
const MAX_DOCUMENT_SELECTION = 500;

// DOM references
const tabResearch = document.getElementById("tab-research");
const tabDocument = document.getElementById("tab-document");
const pageResearch = document.getElementById("page-research");
const pageDocument = document.getElementById("page-document");
const headerModelLabel = document.getElementById("header-model-label");
const openConfigBtn = document.getElementById("open-config-btn");
const configDialog = document.getElementById("config-dialog");
const closeConfigBtn = document.getElementById("close-config-btn");
const themeToggle = document.getElementById("theme-toggle");

// Research page elements
const researchForm = document.getElementById("research-form");
const topicInput = document.getElementById("topic-input");
const countRange = document.getElementById("count-range");
const countInput = document.getElementById("count-input");
const yearFromSelect = document.getElementById("year-from-select");
const regionFocusSelect = document.getElementById("region-focus-select");
const qualityModeSelect = document.getElementById("quality-mode-select");
const historySelect = document.getElementById("history-select");
const startBtn = document.getElementById("start-btn");
const stopBtn = document.getElementById("stop-btn");

const agentPanel = document.getElementById("agent-panel");
const agentSpinner = document.getElementById("agent-spinner");
const agentStatusText = document.getElementById("agent-status-text");
const toggleAgentLogBtn = document.getElementById("toggle-agent-log");
const agentBody = document.getElementById("agent-body");
const planCard = document.getElementById("plan-card");
const planScope = document.getElementById("plan-scope");
const planKwZh = document.getElementById("plan-kw-zh");
const planKwEn = document.getElementById("plan-kw-en");
const planDirsWrap = document.getElementById("plan-dirs-wrap");
const planDirs = document.getElementById("plan-dirs");
const toolFeed = document.getElementById("tool-feed");
const agentStreamLog = document.getElementById("agent-stream-log");

const tlKicker = document.getElementById("tl-kicker");
const tlTitle = document.getElementById("research-methods-title");
const tlSubtitle = document.getElementById("tl-subtitle");
const tlPlanRecap = document.getElementById("tl-plan-recap");
const tlPlanRecapBody = document.getElementById("tl-plan-recap-body");
const methodsRegion = document.getElementById("methods-region");
const methodsCategory = document.getElementById("methods-category");
const methodsKeyword = document.getElementById("methods-keyword");
const methodsCount = document.getElementById("methods-count");
const tlGuide = document.getElementById("tl-guide");
const tlGuideSummary = document.getElementById("tl-guide-summary");
const tlGuideBody = document.getElementById("tl-guide-body");
const methodsLegend = document.getElementById("methods-legend");
const methodsAxis = document.getElementById("methods-axis");
const methodsEmpty = document.getElementById("methods-empty");
const tlFooterSynthesis = document.getElementById("tl-footer-synthesis");
const tlFootnote = document.getElementById("tl-footnote");

const openIntroBtn = document.getElementById("open-intro-btn");
const introPanel = document.getElementById("intro-panel");
const viewSkillBtn = document.getElementById("view-skill-btn");
const closeIntroBtn = document.getElementById("close-intro-btn");
const skillPreviewBox = document.getElementById("skill-preview-box");
const skillPreviewContent = document.getElementById("skill-preview-content");
const introLangSelect = document.getElementById("intro-lang-select");
const introVenueSelect = document.getElementById("intro-venue-select");
const introCiteSelect = document.getElementById("intro-cite-select");
const introIdeaInput = document.getElementById("intro-idea-input");
const introGenerateBtn = document.getElementById("intro-generate-btn");
const introStopBtn = document.getElementById("intro-stop-btn");
const introStatusBar = document.getElementById("intro-status-bar");
const introSpinner = document.getElementById("intro-spinner");
const introStatusText = document.getElementById("intro-status-text");
const introThinkingDetails = document.getElementById("intro-thinking-details");
const introThinkingLog = document.getElementById("intro-thinking-log");
const introResultWrap = document.getElementById("intro-result-wrap");
const introMetaLabel = document.getElementById("intro-meta-label");
const introArticle = document.getElementById("intro-article");
const introRefsWrap = document.getElementById("intro-refs-wrap");
const introRefsList = document.getElementById("intro-refs-list");
const copyIntroBtn = document.getElementById("copy-intro-btn");
const exportIntroMdBtn = document.getElementById("export-intro-md-btn");

const exportHtmlBtn = document.getElementById("export-html-btn");
const exportMdBtn = document.getElementById("export-md-btn");
const exportJsonBtn = document.getElementById("export-json-btn");

// Config dialog elements
const configForm = document.getElementById("config-form");
const cfgBaseUrl = document.getElementById("cfg-base-url");
const cfgModelId = document.getElementById("cfg-model-id");
const cfgApiKey = document.getElementById("cfg-api-key");
const cfgContext = document.getElementById("cfg-context");
const cfgMaxTokens = document.getElementById("cfg-max-tokens");
const cfgTemp = document.getElementById("cfg-temp");
const fetchModelsBtn = document.getElementById("fetch-models-btn");
const fetchedModelsWrap = document.getElementById("fetched-models-wrap");
const fetchedModelsList = document.getElementById("fetched-models-list");
const testConfigBtn = document.getElementById("test-config-btn");
const saveConfigBtn = document.getElementById("save-config-btn");
const configFeedback = document.getElementById("config-feedback");

// ==================== Helpers ====================
function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function switchPage(page) {
  const isResearch = page === "research";
  pageResearch.hidden = !isResearch;
  pageDocument.hidden = isResearch;
  tabResearch.classList.toggle("is-active", isResearch);
  tabResearch.setAttribute("aria-selected", String(isResearch));
  tabDocument.classList.toggle("is-active", !isResearch);
  tabDocument.setAttribute("aria-selected", String(!isResearch));
}

// Theme toggle
function initTheme() {
  const saved = localStorage.getItem("lit-timeline-theme");
  if (saved === "light" || saved === "dark") {
    document.documentElement.dataset.theme = saved;
  }
  themeToggle.addEventListener("click", () => {
    const current = document.documentElement.dataset.theme;
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const effective = current || (prefersDark ? "dark" : "light");
    const next = effective === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("lit-timeline-theme", next);
  });
}

// ==================== Pi Agent Configuration ====================
async function loadConfig() {
  try {
    const res = await fetch(apiUrl("api/config"));
    const data = await res.json();
    if (data.ok && data.config) {
      currentConfig = data.config;
      applyConfigToUI(data.config);
    }
  } catch (err) {
    headerModelLabel.textContent = "配置加载失败";
    console.error(err);
  }
}

function applyConfigToUI(cfg) {
  cfgBaseUrl.value = cfg.baseUrl || "http://127.0.0.1:11434/v1";
  cfgModelId.value = cfg.modelId || "qwen3:8b";
  cfgApiKey.value = cfg.apiKey || "ollama";
  cfgContext.value = cfg.contextWindow || 32768;
  cfgMaxTokens.value = cfg.maxTokens || 4096;
  cfgTemp.value = cfg.temperature ?? 0.2;

  let hostLabel = cfg.baseUrl || "";
  try {
    hostLabel = new URL(cfg.baseUrl).host;
  } catch {
    // ignore
  }
  headerModelLabel.textContent = `${cfg.modelId} @ ${hostLabel}`;
}

function showConfigFeedback(type, msg) {
  configFeedback.hidden = false;
  configFeedback.className = `feedback-box ${type === "success" ? "is-success" : "is-error"}`;
  configFeedback.textContent = msg;
}

async function fetchAvailableModels() {
  const baseUrl = cfgBaseUrl.value.trim();
  if (!baseUrl) {
    showConfigFeedback("error", "请先输入 Ollama 服务地址，例如 http://192.168.1.100:11434");
    return;
  }
  fetchModelsBtn.disabled = true;
  fetchModelsBtn.textContent = "拉取中…";
  configFeedback.hidden = true;

  try {
    const res = await fetch(apiUrl("api/config/models"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseUrl, apiKey: cfgApiKey.value.trim() || "ollama" }),
    });
    const data = await res.json();
    if (!data.ok) {
      showConfigFeedback("error", data.error || "拉取模型失败");
      fetchedModelsWrap.hidden = true;
      return;
    }

    if (data.normalizedBaseUrl) {
      cfgBaseUrl.value = data.normalizedBaseUrl;
    }

    fetchedModelsList.replaceChildren();
    for (const m of data.models) {
      const chip = el("button", "chip-btn", m.size ? `${m.id} (${m.size})` : m.id);
      chip.type = "button";
      if (m.id === cfgModelId.value.trim()) chip.classList.add("is-selected");
      chip.addEventListener("click", () => {
        cfgModelId.value = m.id;
        fetchedModelsList.querySelectorAll(".chip-btn").forEach((b) => b.classList.remove("is-selected"));
        chip.classList.add("is-selected");
      });
      fetchedModelsList.append(chip);
    }
    fetchedModelsWrap.hidden = false;
    showConfigFeedback("success", `成功连接服务并发现 ${data.models.length} 个可用模型，点击上方标签即可选用。`);
  } catch (err) {
    showConfigFeedback("error", `请求失败：${err.message}`);
  } finally {
    fetchModelsBtn.disabled = false;
    fetchModelsBtn.textContent = "拉取模型列表";
  }
}

async function testConnection() {
  testConfigBtn.disabled = true;
  testConfigBtn.textContent = "测试中…";
  configFeedback.hidden = true;

  try {
    const res = await fetch(apiUrl("api/config/test"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        baseUrl: cfgBaseUrl.value.trim(),
        modelId: cfgModelId.value.trim(),
        apiKey: cfgApiKey.value.trim() || "ollama",
      }),
    });
    const data = await res.json();
    if (data.ok) {
      if (data.normalizedBaseUrl) cfgBaseUrl.value = data.normalizedBaseUrl;
      showConfigFeedback(
        "success",
        `连接成功！模型「${data.modelId}」响应正常（耗时 ${data.latencyMs} ms，回复：${data.reply}）。`
      );
    } else {
      showConfigFeedback("error", data.error || "测试连接失败");
    }
  } catch (err) {
    showConfigFeedback("error", `测试请求异常：${err.message}`);
  } finally {
    testConfigBtn.disabled = false;
    testConfigBtn.textContent = "测试连接与模型";
  }
}

async function saveConfigForm(e) {
  if (e && typeof e.preventDefault === "function") e.preventDefault();
  const baseUrlVal = cfgBaseUrl.value.trim();
  const modelIdVal = cfgModelId.value.trim();
  if (!baseUrlVal || !modelIdVal) {
    showConfigFeedback("error", "请填写服务地址和模型名称。");
    return;
  }
  saveConfigBtn.disabled = true;
  saveConfigBtn.textContent = "保存中…";

  try {
    const payload = {
      baseUrl: cfgBaseUrl.value.trim(),
      modelId: cfgModelId.value.trim(),
      apiKey: cfgApiKey.value.trim() || "ollama",
      contextWindow: Number(cfgContext.value) || 32768,
      maxTokens: Number(cfgMaxTokens.value) || 4096,
      temperature: Number(cfgTemp.value),
    };
    const res = await fetch(apiUrl("api/config"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (data.ok && data.config) {
      currentConfig = data.config;
      applyConfigToUI(data.config);
      showConfigFeedback("success", `配置已保存！Pi Agent 当前将使用 ${data.config.modelId} (${data.config.baseUrl})。`);
    } else {
      showConfigFeedback("error", data.error || "保存失败");
    }
  } catch (err) {
    showConfigFeedback("error", `保存失败：${err.message}`);
  } finally {
    saveConfigBtn.disabled = false;
    saveConfigBtn.textContent = "保存配置";
  }
}

// ==================== History & Timeline Rendering ====================
async function loadHistory(selectId) {
  try {
    const res = await fetch(apiUrl("api/history"));
    const data = await res.json();
    if (data.ok && Array.isArray(data.history)) {
      historyList = data.history;
      renderHistoryDropdown(selectId);
      const target =
        (selectId && historyList.find((r) => r.id === selectId)) ||
        historyList[0];
      if (target) {
        renderReport(target);
      }
    }
  } catch (err) {
    console.error("Failed to load history:", err);
  }
}

function renderHistoryDropdown(selectedId) {
  historySelect.replaceChildren();
  for (const r of historyList) {
    const opt = document.createElement("option");
    opt.value = r.id;
    const count = r.papers?.length || 0;
    opt.textContent = `${r.topic} (${count}篇)`;
    historySelect.append(opt);
  }
  if (selectedId) {
    historySelect.value = selectedId;
  }
}

function makeTypeTag(typeName, clickable = false) {
  const colorVar = activeTypeColors.get(typeName) || SERIES_VARS[activeTypeColors.size % SERIES_VARS.length];
  if (!activeTypeColors.has(typeName)) activeTypeColors.set(typeName, colorVar);
  const tag = el(clickable ? "button" : "span", "tag text-small", typeName);
  if (clickable) tag.type = "button";
  tag.style.setProperty("--type-color", `var(${colorVar})`);
  return tag;
}

function renderReport(report) {
  currentReport = report;
  activeTypeColors = new Map();
  (report.methodTypes || []).forEach((m, idx) => {
    const name = typeof m === "string" ? m : m.name;
    const colorVar = (typeof m === "object" && m.colorVar) || SERIES_VARS[idx % SERIES_VARS.length];
    if (name) activeTypeColors.set(name, colorVar);
  });

  // Ensure every paper's methodTypes has a color
  for (const p of report.papers || []) {
    for (const t of p.methodTypes || []) {
      if (!activeTypeColors.has(t)) {
        activeTypeColors.set(t, SERIES_VARS[activeTypeColors.size % SERIES_VARS.length]);
      }
    }
  }

  const total = (report.papers || []).length;
  tlKicker.textContent = `国内外研究现状　/　${report.yearSpan || "近年"}　/　${total} 篇${report.isDemo ? "　·　参考示例" : ""}`;
  tlTitle.textContent = report.title || `${report.topic}：国内外研究方法时间轴`;
  tlSubtitle.textContent =
    report.subtitle ||
    "每篇聚焦三件事：作者与领域、方法类型、研究方法（一句话直白说明用什么创新方法解决什么问题）。";

  // Plan recap
  if (report.searchPlan && (report.searchPlan.keywordsZh?.length || report.searchPlan.keywordsEn?.length)) {
    tlPlanRecap.hidden = false;
    tlPlanRecapBody.replaceChildren();
    if (report.searchPlan.scopeSummary) {
      tlPlanRecapBody.append(el("p", "", `搜索范围：${report.searchPlan.scopeSummary}`));
    }
    if (report.searchPlan.keywordsZh?.length) {
      const row = el("div");
      row.append(el("span", "mini-label", "中文关键词："));
      const wrap = el("span", "inline-chips");
      report.searchPlan.keywordsZh.forEach((k) => wrap.append(el("span", "kw-badge", k)));
      row.append(wrap);
      tlPlanRecapBody.append(row);
    }
    if (report.searchPlan.keywordsEn?.length) {
      const row = el("div");
      row.append(el("span", "mini-label", "英文关键词："));
      const wrap = el("span", "inline-chips");
      report.searchPlan.keywordsEn.forEach((k) => wrap.append(el("span", "kw-badge", k)));
      row.append(wrap);
      tlPlanRecapBody.append(row);
    }
  } else {
    tlPlanRecap.hidden = true;
  }

  // Category filter dropdown
  methodsCategory.replaceChildren(el("option", "", "全部类型"));
  methodsCategory.firstChild.value = "";
  for (const typeName of activeTypeColors.keys()) {
    const opt = el("option", "", typeName);
    opt.value = typeName;
    methodsCategory.append(opt);
  }
  methodsRegion.value = "";
  methodsCategory.value = "";
  methodsKeyword.value = "";

  // Guide
  tlGuideSummary.textContent = report.classificationGuide?.summaryTitle || "分类口径说明";
  tlGuideBody.replaceChildren();
  for (const para of report.classificationGuide?.paragraphs || []) {
    tlGuideBody.append(el("p", "", para));
  }
  tlGuide.hidden = (report.classificationGuide?.paragraphs || []).length === 0;

  // Legend
  methodsLegend.replaceChildren(el("span", "text-small legend-label", "方法类型图例"));
  for (const typeName of activeTypeColors.keys()) {
    const tag = makeTypeTag(typeName, true);
    tag.addEventListener("click", () => {
      methodsCategory.value = methodsCategory.value === typeName ? "" : typeName;
      renderTimelineItems();
    });
    methodsLegend.append(tag);
  }

  // Footer
  tlFooterSynthesis.replaceChildren();
  const strong = el("strong", "", "研究趋势与国内外对比小结：");
  tlFooterSynthesis.append(strong, document.createTextNode(report.footerSynthesis || ""));
  const modelNote = report.modelUsed ? `　·　整理模型：${report.modelUsed}` : "";
  tlFootnote.textContent = `${report.footnote || "日期优先取正式发表月；预印本取首发月。国内外按署名机构所在地划分。"}${modelNote}`;

  renderTimelineItems();
  syncIntroPanelWithReport(report);
}

function renderTimelineItems() {
  if (!currentReport) return;
  const regionVal = methodsRegion.value;
  const categoryVal = methodsCategory.value;
  const kwVal = methodsKeyword.value.trim().toLowerCase();

  // Sync active highlight on legend tags
  methodsLegend.querySelectorAll(".tag").forEach((node) => {
    node.classList.toggle("is-active", Boolean(categoryVal) && node.textContent === categoryVal);
  });

  const allPapers = currentReport.papers || [];
  const matches = allPapers.filter((p) => {
    if (regionVal && p.region !== regionVal) return false;
    if (categoryVal && !(p.methodTypes || []).includes(categoryVal)) return false;
    if (kwVal) {
      const hay = [p.name, p.authors, p.domain, p.task, p.method, p.reason]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(kwVal)) return false;
    }
    return true;
  });

  methodsAxis.replaceChildren();
  let latestDate = "";
  let entriesNode = null;

  for (const p of matches) {
    if (p.date !== latestDate) {
      latestDate = p.date;
      const group = el("li", "month");
      const time = el("time", "", p.date);
      time.dateTime = p.date.replace(".", "-");
      entriesNode = el("div", "entries");
      group.append(time, entriesNode);
      methodsAxis.append(group);
    }

    const item = el("article");
    item.id = `paper-${p.id}`;

    const head = el("div", "paper-head");
    head.append(el("h3", "paper-title", p.name));
    const badges = el("div", "paper-badges");
    if (p.venueTier) {
      badges.append(el("span", "tier-pill", p.venueTier));
    }
    if (typeof p.citedByCount === "number" && p.citedByCount > 0) {
      badges.append(el("span", "cite-pill", `被引 ${p.citedByCount}`));
    }
    const regionPill = el(
      "span",
      `region-pill ${p.region === "国内" ? "is-domestic" : "is-intl"}`,
      p.region
    );
    badges.append(regionPill);
    head.append(badges);
    item.append(head);

    const bylineText = [p.authors, p.domain || p.task].filter(Boolean).join("　·　");
    item.append(el("p", "meta text-small", bylineText));

    const tags = el("div", "tags");
    tags.setAttribute("aria-label", "方法类型");
    for (const t of p.methodTypes || []) {
      tags.append(makeTypeTag(t, false));
    }
    item.append(tags);

    const methodText = p.method || p.description || "";
    if (methodText) {
      const points = el("div", "structured-points");
      const pm = el("p");
      pm.append(el("span", "point-label", "研究方法："), document.createTextNode(methodText));
      points.append(pm);
      item.append(points);
    }

    const basis = el("details", "basis text-small");
    const summaryText = `分类依据与论文来源 · P${p.id}${p.venue ? ` · ${p.venue}` : ""}`;
    basis.append(el("summary", "", summaryText));
    if (p.reason) basis.append(el("p", "", p.reason));
    if (p.url) {
      const link = el("a", "", "查看原文 ↗");
      link.href = p.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      basis.append(link);
    }
    item.append(basis);

    entriesNode.append(item);
  }

  const domesticCnt = matches.filter((p) => p.region === "国内").length;
  const intlCnt = matches.filter((p) => p.region === "国外").length;
  methodsCount.textContent = `显示 ${matches.length} / ${allPapers.length} 篇（国内 ${domesticCnt} · 国外 ${intlCnt}）`;
  methodsEmpty.hidden = matches.length !== 0;
}

// ==================== Pi Agent Research Execution (SSE) ====================
function setStepperStage(stage) {
  const order = ["planning", "searching", "synthesizing"];
  const idx = order.indexOf(stage);
  document.querySelectorAll("#agent-stepper .step").forEach((node) => {
    const s = node.dataset.step;
    const sIdx = order.indexOf(s);
    node.classList.remove("is-active", "is-done");
    if (stage === "done") {
      node.classList.add("is-done");
    } else if (idx >= 0) {
      if (sIdx < idx) node.classList.add("is-done");
      else if (sIdx === idx) node.classList.add("is-active");
    }
  });
}

function renderPlanCard(plan) {
  planCard.hidden = false;
  planScope.textContent = plan.scopeSummary || "";

  planKwZh.replaceChildren();
  (plan.keywordsZh || []).forEach((k) => planKwZh.append(el("span", "kw-badge", k)));

  planKwEn.replaceChildren();
  (plan.keywordsEn || []).forEach((k) => planKwEn.append(el("span", "kw-badge", k)));

  if (plan.subDirections?.length) {
    planDirsWrap.hidden = false;
    planDirs.replaceChildren();
    plan.subDirections.forEach((d) => planDirs.append(el("span", "kw-badge", d)));
  } else {
    planDirsWrap.hidden = true;
  }
}

function setRunningUI(running) {
  startBtn.disabled = running;
  startBtn.textContent = running ? "Pi Agent 调研中…" : "启动 Skill 调研";
  stopBtn.hidden = !running;
  agentSpinner.hidden = !running;
}

async function startResearch(e) {
  e.preventDefault();
  const topic = topicInput.value.trim();
  const targetCount = Math.min(Math.max(Number(countInput.value) || 10, 3), 30);
  const yearFrom = Number(yearFromSelect.value) || 2022;
  const regionFocus = regionFocusSelect.value || "both";
  const qualityMode = qualityModeSelect?.value || "high";

  if (!topic) return;

  if (activeController) {
    activeController.abort();
  }
  activeController = new AbortController();

  // Reset progress UI
  agentPanel.hidden = false;
  agentBody.hidden = false;
  toggleAgentLogBtn.textContent = "收起过程";
  planCard.hidden = true;
  toolFeed.replaceChildren();
  agentStreamLog.textContent = "";
  agentStatusText.textContent = "正在启动 Pi Agent…";
  setStepperStage("planning");
  setRunningUI(true);

  const pendingTools = [];

  try {
    const resp = await fetch(apiUrl("api/research"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic, targetCount, yearFrom, regionFocus, qualityMode }),
      signal: activeController.signal,
    });

    if (!resp.ok || !resp.body) {
      const errText = await resp.text().catch(() => resp.statusText);
      throw new Error(`启动失败 (HTTP ${resp.status})：${errText}`);
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const chunks = buffer.split("\n\n");
      buffer = chunks.pop() || "";

      for (const chunk of chunks) {
        const line = chunk
          .split("\n")
          .find((l) => l.startsWith("data:"));
        if (!line) continue;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) continue;

        let ev;
        try {
          ev = JSON.parse(jsonStr);
        } catch {
          continue;
        }

        if (ev.type === "stage") {
          agentStatusText.textContent = ev.message;
          setStepperStage(ev.stage);
        } else if (ev.type === "plan") {
          renderPlanCard(ev.plan);
        } else if (ev.type === "assistant_delta" || ev.type === "thinking_delta") {
          agentStreamLog.textContent += ev.delta;
          agentStreamLog.scrollTop = agentStreamLog.scrollHeight;
        } else if (ev.type === "log") {
          agentStreamLog.textContent += `\n[提示] ${ev.message}\n`;
        } else if (ev.type === "tool_start") {
          const item = el("div", "tool-item");
          const left = el("div", "tool-item-left");
          left.append(el("span", "tool-badge", ev.toolName), el("span", "", ev.label));
          const right = el("span", "tool-item-right", "执行中…");
          item.append(left, right);
          toolFeed.append(item);
          pendingTools.push({ toolName: ev.toolName, right });
        } else if (ev.type === "tool_end") {
          const match = pendingTools.find((t) => t.toolName === ev.toolName && !t.done);
          if (match) {
            match.done = true;
            match.right.textContent = ev.summary;
            if (ev.isError) match.right.style.color = "var(--danger)";
          }
        } else if (ev.type === "result" && ev.report) {
          renderReport(ev.report);
          await loadHistory(ev.report.id);
        } else if (ev.type === "error") {
          agentStatusText.textContent = `调研中断：${ev.message}`;
          const errItem = el("div", "feedback-box is-error", ev.message);
          toolFeed.append(errItem);
        }
      }
    }
  } catch (err) {
    if (err.name === "AbortError") {
      agentStatusText.textContent = "已手动停止调研。";
    } else {
      agentStatusText.textContent = `调研出错：${err.message}`;
      toolFeed.append(el("div", "feedback-box is-error", err.message));
    }
  } finally {
    activeController = null;
    setRunningUI(false);
  }
}

// ==================== Document Evidence Workspace ====================
const documentFileInput = document.getElementById("document-file-input");
const documentUploadZone = document.getElementById("document-upload-zone");
const documentUploadTitle = documentUploadZone.querySelector(".upload-title");
const documentUploadMeta = document.getElementById("document-upload-meta");
const documentNotice = document.getElementById("document-notice");
const documentEditor = document.getElementById("document-editor");
const documentGuidance = document.getElementById("document-guidance");
const documentFileName = document.getElementById("document-file-name");
const documentSentenceCount = document.getElementById("document-sentence-count");
const documentFindEvidence = document.getElementById("document-find-evidence");
const documentSelectAll = document.getElementById("document-select-all");
const documentClearSelection = document.getElementById("document-clear-selection");
const documentSelectionCount = document.getElementById("document-selection-count");
const documentExport = document.getElementById("document-export");
const documentExportFormat = document.getElementById("document-export-format");
const documentAgentStatus = document.getElementById("document-agent-status");
const documentAgentSpinner = document.getElementById("document-agent-spinner");
const documentAgentStatusText = document.getElementById("document-agent-status-text");
const documentStop = document.getElementById("document-stop");
const documentPreviewBadge = document.getElementById("document-preview-badge");
const documentPreview = document.getElementById("document-preview");
const documentStreamDetails = document.getElementById("document-stream-details");
const documentStream = document.getElementById("document-stream");

function showDocumentNotice(message, type = "success") {
  documentNotice.hidden = !message;
  documentNotice.className = `feedback-box ${type === "error" ? "is-error" : "is-success"}`;
  documentNotice.textContent = message;
}

function setDocumentBusy(busy, label = "") {
  documentBusy = busy;
  documentAgentStatus.hidden = !busy && !label;
  documentAgentSpinner.hidden = !busy;
  documentAgentStatusText.textContent = label;
  documentStop.hidden = !busy;
  updateDocumentSelection();
}

function fileToLoad(file) {
  const name = file.name.toLowerCase();
  if (!/\.(?:md|markdown|docx)$/.test(name)) {
    showDocumentNotice("仅支持 .md、.markdown 和 .docx 文件，不支持旧版 .doc。", "error");
    return;
  }
  void loadDocument(file);
}

async function loadDocument(file) {
  if (documentController) documentController.abort();
  if (documentLoadController) documentLoadController.abort();
  documentLoadController = new AbortController();
  const controller = documentLoadController;
  showDocumentNotice("");
  documentEditor.hidden = true;
  documentUploadZone.classList.add("has-document");
  documentUploadTitle.textContent = "正在载入文档…";
  documentUploadMeta.textContent = file.name;
  documentFindEvidence.disabled = true;
  documentExport.disabled = true;
  try {
    const form = new FormData();
    form.append("document", file);
    const response = await fetch(apiUrl("api/documents/parse"), { method: "POST", body: form, signal: controller.signal });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || `HTTP ${response.status}`);
    const previousSessionId = documentData?.sessionId;
    if (!Array.isArray(data.sentences)) throw new Error("当前服务尚未加载逐句选择功能，请重启服务后重新上传。");
    documentData = { ...data, selectedSentenceIds: new Set() };
    if (previousSessionId) void fetch(apiUrl(`api/documents/${previousSessionId}/close`), { method: "POST", keepalive: true });
    documentResults = [];
    documentFileName.textContent = data.fileName;
    documentSentenceCount.textContent = `${data.sentences.length} 个可选句子`;
    documentUploadTitle.textContent = data.fileName;
    documentUploadMeta.textContent = `${formatFileSize(file.size)} · 点击可更换文件`;
    documentStreamDetails.hidden = true;
    documentStreamDetails.open = false;
    documentStream.textContent = "";
    documentEditor.hidden = false;
    renderDocumentPreview();
    setDocumentBusy(false);
    if (data.warnings?.length) showDocumentNotice(`已载入文档。解析提示：${data.warnings.join("；")}`, "error");
  } catch (error) {
    if (error.name !== "AbortError") {
      showDocumentNotice(`载入失败：${error.message}`, "error");
      if (documentData) {
        documentEditor.hidden = false;
        updateDocumentSelection();
        documentUploadTitle.textContent = documentData.fileName;
        documentUploadMeta.textContent = "当前文档仍可使用 · 点击更换文件";
      } else {
        documentUploadTitle.textContent = "选择 Word 或 Markdown 文档";
        documentUploadMeta.textContent = "将文件拖到此处，或点击浏览。支持 .docx、.md，最大 10 MB。";
        documentUploadZone.classList.remove("has-document");
      }
    }
  } finally {
    if (documentLoadController === controller) documentLoadController = null;
  }
}

function formatFileSize(bytes) {
  if (!bytes) return "空文件";
  return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function getDocumentTaskResult(taskId) {
  return documentResults.find((result) => result.taskId === taskId);
}

function isDocumentTaskComplete(taskId) {
  const result = getDocumentTaskResult(taskId);
  return Boolean(result && !result.note?.startsWith("检索失败："));
}

function hasCompletedDocumentTasks() {
  return documentResults.some((result) => !result.note?.startsWith("检索失败："));
}

function updateDocumentSelection() {
  if (!documentData) return;
  const selected = documentData.selectedSentenceIds;
  const pendingCount = [...selected].filter((id) => !isDocumentTaskComplete(id)).length;
  documentSelectionCount.textContent = `已选 ${selected.size} 句${selected.size !== pendingCount ? ` · ${pendingCount} 句待检索` : ""}`;
  documentFindEvidence.disabled = documentBusy || !pendingCount;
  documentSelectAll.disabled = documentBusy || !documentData.sentences.length;
  documentClearSelection.disabled = documentBusy || !selected.size;
  documentExport.disabled = documentBusy || !hasCompletedDocumentTasks();
  for (const [id, fragments] of documentData.sentenceElements ?? []) {
    for (const fragment of fragments) {
      fragment.classList.toggle("is-selected", selected.has(id));
      fragment.classList.toggle("is-searching", documentData.activeTaskId === id);
      if (fragment.hasAttribute("aria-pressed")) {
        fragment.setAttribute("aria-pressed", String(selected.has(id)));
        fragment.setAttribute("aria-disabled", String(documentBusy));
      }
    }
  }
}

function renderDocumentPreview() {
  if (!documentData) return;
  documentPreview.dataset.format = documentData.format;
  const focused = document.activeElement;
  const focusedId = documentPreview.contains(focused) ? focused.dataset.sentenceId : undefined;
  const referenceCount = documentData.references?.length || 0;
  documentPreviewBadge.textContent = referenceCount ? `${referenceCount} 篇引用` : "";
  documentPreview.innerHTML = documentData.resultHtml || documentData.html;
  const sentenceElements = new Map();
  for (const fragment of documentPreview.querySelectorAll("[data-sentence-id]")) {
    const id = fragment.dataset.sentenceId;
    if (!sentenceElements.has(id)) sentenceElements.set(id, []);
    sentenceElements.get(id).push(fragment);
  }
  documentData.sentenceElements = sentenceElements;
  updateDocumentSelection();
  if (focusedId) sentenceElements.get(focusedId)?.[0]?.focus({ preventScroll: true });
}

function toggleDocumentSentence(id) {
  if (!documentData || documentBusy) return;
  const selected = documentData.selectedSentenceIds;
  if (selected.has(id)) selected.delete(id);
  else if (selected.size < MAX_DOCUMENT_SELECTION) selected.add(id);
  else {
    showDocumentNotice(`每批最多提交 ${MAX_DOCUMENT_SELECTION} 句。`, "error");
    return;
  }
  updateDocumentSelection();
}

async function readEventStream(response, onEvent) {
  if (!response.ok || !response.body) {
    const errorText = await response.text().catch(() => response.statusText);
    throw new Error(`请求失败 (HTTP ${response.status})：${errorText}`);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() || "";
    for (const chunk of chunks) {
      const line = chunk.split("\n").find((part) => part.startsWith("data:"));
      if (!line) continue;
      try {
        const eventData = JSON.parse(line.slice(5).trim());
        if (eventData.type === "error") throw new Error(eventData.message || "Agent 请求失败。");
        onEvent(eventData);
      } catch (error) {
        if (error instanceof SyntaxError) continue;
        throw error;
      }
    }
  }
  if (buffer.trim()) {
    const line = buffer.split("\n").find((part) => part.startsWith("data:"));
    if (line) {
      const eventData = JSON.parse(line.slice(5).trim());
      if (eventData.type === "error") throw new Error(eventData.message || "Agent 请求失败。");
      onEvent(eventData);
    }
  }
}

async function findDocumentEvidence() {
  if (!documentData || documentBusy) return;
  const taskIds = [...documentData.selectedSentenceIds].filter((id) => !isDocumentTaskComplete(id));
  if (!taskIds.length) return;
  documentController = new AbortController();
  const controller = documentController;
  const sessionId = documentData.sessionId;
  documentData.activeTaskId = null;
  showDocumentNotice("");
  documentStreamDetails.hidden = false;
  documentStream.textContent = "";
  setDocumentBusy(true, `准备检索 ${taskIds.length} 句…`);
  let finished = false;
  let status = "";
  try {
    await readEventStream(await fetch(apiUrl("api/documents/search"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, taskIds, guidance: documentGuidance.value.trim() }),
      signal: controller.signal,
    }), (eventData) => {
      if (documentData?.sessionId !== sessionId) return;
      if (eventData.type === "stage") {
        documentStream.textContent += `${eventData.message}\n`;
      } else if (eventData.type === "task_start") {
        documentData.activeTaskId = eventData.taskId;
        documentAgentStatusText.textContent = `正在检索第 ${eventData.index} / ${eventData.total} 句`;
        updateDocumentSelection();
      } else if (eventData.type === "text_delta" || eventData.type === "thinking_delta") {
        documentStream.textContent += eventData.delta;
      } else if (eventData.type === "task_done") {
        const existingIndex = documentResults.findIndex((result) => result.taskId === eventData.taskId);
        if (existingIndex >= 0) documentResults[existingIndex] = eventData.result;
        else documentResults.push(eventData.result);
        documentData.activeTaskId = null;
        documentData.resultHtml = eventData.html || "";
        documentData.references = eventData.references || [];
        documentAgentStatusText.textContent = `已处理 ${eventData.index} / ${eventData.total} 句`;
        if (eventData.isError) documentStream.textContent += `\n${eventData.result.note}\n`;
        renderDocumentPreview();
      } else if (eventData.type === "done") {
        documentResults = eventData.results || [];
        finished = true;
      }
    });
    if (documentData?.sessionId !== sessionId) return;
    if (!finished) throw new Error("检索连接提前关闭，请重新提交待检索句子。");
    const completed = taskIds.filter(isDocumentTaskComplete).length;
    const failed = taskIds.length - completed;
    status = `已完成 ${completed} / ${taskIds.length} 句${failed ? `，${failed} 句可重试` : ""}。`;
  } catch (error) {
    if (documentData?.sessionId === sessionId) {
      status = error.name === "AbortError" ? "检索已停止。" : `检索失败：${error.message}`;
    }
  } finally {
    if (documentController === controller) documentController = null;
    if (documentData?.sessionId === sessionId) {
      documentData.activeTaskId = null;
      setDocumentBusy(false, status);
    }
  }
}

async function exportEvidenceDocument() {
  if (!documentData) return;
  const output = documentExportFormat.value || "word";
  documentExport.disabled = true;
  try {
    const response = await fetch(apiUrl("api/documents/export"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: documentData.sessionId,
        output,
      }),
    });
    if (!response.ok) {
      const details = await response.json().catch(() => ({}));
      throw new Error(details.error || `HTTP ${response.status}`);
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    const safeName = documentData.fileName.replace(/\.[^.]+$/, "");
    anchor.download = `${safeName}-论据版.${output === "markdown" ? "md" : "docx"}`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showDocumentNotice(`已导出添加论据的 ${output === "markdown" ? "Markdown" : "Word"} 文档。`);
  } catch (error) { showDocumentNotice(`导出失败：${error.message}`, "error"); }
  finally { documentExport.disabled = !hasCompletedDocumentTasks(); }
}

// ==================== Introduction Generator (IMRaD Skill) ====================
function renderIntroductionParagraphs(text, language) {
  introArticle.replaceChildren();
  introArticle.classList.toggle("is-en", language === "en");
  const blocks = String(text || "")
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  for (const block of blocks) {
    // Handle bullet / numbered list blocks cleanly
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    const isList = lines.length > 1 && lines.every((l) => /^([-*•]|\(\d+\)|\d+[.)])\s+/.test(l));
    if (isList) {
      const ul = el("ul");
      for (const l of lines) {
        const clean = l.replace(/^[-*•]\s+/, "").replace(/\*\*(.+?)\*\*/g, "$1");
        ul.append(el("li", "", clean));
      }
      introArticle.append(ul);
    } else {
      const cleanPara = block
        .replace(/^#{1,4}\s+/, "")
        .replace(/\*\*(.+?)\*\*/g, "$1")
        .replace(/\n/g, " ");
      introArticle.append(el("p", "", cleanPara));
    }
  }
}

function renderSavedIntroduction(intro) {
  if (!intro || !intro.content) {
    introResultWrap.hidden = true;
    return;
  }
  introResultWrap.hidden = false;
  const venueLabel =
    intro.venueStyle === "conference"
      ? "顶会论文"
      : intro.venueStyle === "broad"
        ? "综合顶刊"
        : "标准期刊";
  const langLabel = intro.language === "en" ? "English" : "中文";
  introMetaLabel.textContent = `体裁：${venueLabel} · 语言：${langLabel}${intro.modelUsed ? ` · 模型：${intro.modelUsed}` : ""}`;
  renderIntroductionParagraphs(intro.content, intro.language);

  introRefsList.replaceChildren();
  if (Array.isArray(intro.references) && intro.references.length > 0) {
    introRefsWrap.hidden = false;
    for (const ref of intro.references) {
      const li = el("li");
      const urlMatch = ref.match(/(https?:\/\/\S+)$/);
      if (urlMatch) {
        const prefix = ref.slice(0, urlMatch.index);
        li.append(document.createTextNode(prefix));
        const a = el("a", "", urlMatch[1]);
        a.href = urlMatch[1];
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        li.append(a);
      } else {
        li.textContent = ref;
      }
      introRefsList.append(li);
    }
  } else {
    introRefsWrap.hidden = true;
  }
}

function syncIntroPanelWithReport(report) {
  if (report?.introduction?.content) {
    introLangSelect.value = report.introduction.language || "zh";
    introVenueSelect.value = report.introduction.venueStyle || "journal";
    introCiteSelect.value = report.introduction.citationStyle || "numeric";
    introIdeaInput.value = report.introduction.myStudyIdea || "";
    renderSavedIntroduction(report.introduction);
  } else {
    introResultWrap.hidden = true;
    introStatusBar.hidden = true;
    introThinkingDetails.hidden = true;
  }
}

function setIntroRunningUI(running) {
  introGenerateBtn.disabled = running;
  introGenerateBtn.textContent = running ? "引言生成中…" : "按当前文献生成引言";
  introStopBtn.hidden = !running;
  introSpinner.hidden = !running;
}

async function toggleSkillPreview() {
  if (!skillPreviewBox.hidden && skillPreviewBox.open) {
    skillPreviewBox.hidden = true;
    return;
  }
  skillPreviewBox.hidden = false;
  skillPreviewBox.open = true;
  if (cachedSkillText) {
    skillPreviewContent.textContent = cachedSkillText;
    return;
  }
  skillPreviewContent.textContent = "加载 Skill 中…";
  try {
    const res = await fetch(apiUrl("api/skills/introduction"));
    const data = await res.json();
    if (data.ok && data.skill?.content) {
      cachedSkillText = data.skill.content;
      skillPreviewContent.textContent = cachedSkillText;
    } else {
      skillPreviewContent.textContent = "无法读取 Skill 文件。";
    }
  } catch (err) {
    skillPreviewContent.textContent = `加载失败：${err.message}`;
  }
}

async function generateIntroduction() {
  if (!currentReport || !currentReport.papers?.length) {
    alert("当前没有可用于生成引言的文献，请先完成一次调研或选择历史记录。");
    return;
  }

  if (introController) introController.abort();
  introController = new AbortController();

  introPanel.hidden = false;
  introStatusBar.hidden = false;
  introStatusText.textContent = "正在加载 IMRaD 引言撰写 Skill 并启动 Pi Agent…";
  introThinkingLog.textContent = "";
  introThinkingDetails.hidden = true;
  introResultWrap.hidden = false;
  introMetaLabel.textContent = "正在流式生成中…";
  introArticle.replaceChildren();
  introRefsWrap.hidden = true;
  setIntroRunningUI(true);

  const language = introLangSelect.value || "zh";
  const venueStyle = introVenueSelect.value || "journal";
  const citationStyle = introCiteSelect.value || "numeric";
  const myStudyIdea = introIdeaInput.value.trim();

  let streamedText = "";

  try {
    const resp = await fetch(apiUrl("api/introduction/generate"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        report: currentReport,
        language,
        venueStyle,
        citationStyle,
        myStudyIdea,
      }),
      signal: introController.signal,
    });

    if (!resp.ok || !resp.body) {
      const errText = await resp.text().catch(() => resp.statusText);
      throw new Error(`启动失败 (HTTP ${resp.status})：${errText}`);
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const chunks = buffer.split("\n\n");
      buffer = chunks.pop() || "";

      for (const chunk of chunks) {
        const line = chunk.split("\n").find((l) => l.startsWith("data:"));
        if (!line) continue;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) continue;

        let ev;
        try {
          ev = JSON.parse(jsonStr);
        } catch {
          continue;
        }

        if (ev.type === "stage") {
          introStatusText.textContent = ev.message;
        } else if (ev.type === "thinking_delta") {
          introThinkingDetails.hidden = false;
          introThinkingLog.textContent += ev.delta;
          introThinkingLog.scrollTop = introThinkingLog.scrollHeight;
        } else if (ev.type === "text_delta") {
          streamedText += ev.delta;
          renderIntroductionParagraphs(streamedText, language);
        } else if (ev.type === "done" && ev.introduction) {
          currentReport.introduction = ev.introduction;
          renderSavedIntroduction(ev.introduction);
          introStatusText.textContent = `引言生成完成（已依据 Skill「${ev.introduction.skillName}」并自动保存至当前调研记录）。`;
          // Update local history cache
          const idx = historyList.findIndex((r) => r.id === currentReport.id);
          if (idx >= 0) historyList[idx] = { ...historyList[idx], introduction: ev.introduction };
        } else if (ev.type === "error") {
          introStatusText.textContent = `生成失败：${ev.message}`;
        }
      }
    }
  } catch (err) {
    if (err.name === "AbortError") {
      introStatusText.textContent = "已手动停止引言生成。";
    } else {
      introStatusText.textContent = `生成出错：${err.message}`;
    }
  } finally {
    introController = null;
    setIntroRunningUI(false);
  }
}

function buildIntroductionPlainMarkdown() {
  const intro = currentReport?.introduction;
  if (!intro?.content) return "";
  const heading = intro.language === "en" ? "# Introduction" : `# 引言：${currentReport.topic}`;
  const refTitle = intro.language === "en" ? "## References" : "## 参考文献";
  const refs = (intro.references || []).join("\n\n");
  return [heading, "", intro.content, "", refTitle, "", refs].join("\n");
}

async function copyIntroduction() {
  const md = buildIntroductionPlainMarkdown();
  if (!md) return;
  try {
    await navigator.clipboard.writeText(md);
    const old = copyIntroBtn.textContent;
    copyIntroBtn.textContent = "已复制 ✓";
    setTimeout(() => { copyIntroBtn.textContent = old; }, 1600);
  } catch {
    alert("浏览器不允许自动剪贴板写入，请直接导出 Markdown。");
  }
}

function exportIntroductionMarkdown() {
  const md = buildIntroductionPlainMarkdown();
  if (!md) return;
  const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${(currentReport.topic || "论文引言").replace(/[\\/:*?"<>|]/g, "_")}-引言.md`;
  a.click();
  URL.revokeObjectURL(url);
}

// ==================== Exports ====================
async function exportStandaloneHtml() {
  if (!currentReport) return;
  try {
    const resp = await fetch(apiUrl("api/export/html"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ report: currentReport }),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(currentReport.topic || "文献时间轴").replace(/[\\/:*?"<>|]/g, "_")}-时间轴.html`;
    a.click();
    URL.revokeObjectURL(url);
  } catch (err) {
    alert(`导出 HTML 失败：${err.message}`);
  }
}

function exportMarkdown() {
  if (!currentReport) return;
  const lines = [
    `# ${currentReport.title}`,
    "",
    `> 调研主题：${currentReport.topic} | 时间跨度：${currentReport.yearSpan} | 文献数：${currentReport.papers.length} 篇`,
    "",
    "| 时间 | 地区 | 论文/方法 | 期刊/会议（等级） | 作者 | 领域 | 方法类型 | 研究方法 | 原文链接 |",
    "|---|---|---|---|---|---|---|---|---|",
  ];
  for (const p of currentReport.papers || []) {
    const clean = (s) => String(s || "").replace(/\|/g, "／").replace(/\r?\n/g, " ");
    const venueCol = [p.venue, p.venueTier ? `[${p.venueTier}]` : "", p.citedByCount ? `被引${p.citedByCount}` : ""]
      .filter(Boolean)
      .join(" ");
    lines.push(
      `| ${clean(p.date)} | ${clean(p.region)} | ${clean(p.name)} | ${clean(venueCol || "-")} | ${clean(p.authors)} | ${clean(p.domain || p.task)} | ${clean((p.methodTypes || []).join("、"))} | ${clean(p.method || p.description)} | ${p.url ? `[链接](${p.url})` : "-"} |`
    );
  }
  lines.push("", `**趋势小结**：${currentReport.footerSynthesis || ""}`);
  const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${(currentReport.topic || "文献综述").replace(/[\\/:*?"<>|]/g, "_")}-时间轴.md`;
  a.click();
  URL.revokeObjectURL(url);
}

function exportJson() {
  if (!currentReport) return;
  const blob = new Blob([JSON.stringify(currentReport, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${(currentReport.topic || "文献时间轴").replace(/[\\/:*?"<>|]/g, "_")}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

// ==================== Event Wiring ====================
function bindEvents() {
  tabResearch.addEventListener("click", () => switchPage("research"));
  tabDocument.addEventListener("click", () => switchPage("document"));
  openConfigBtn.addEventListener("click", () => configDialog.showModal());
  closeConfigBtn.addEventListener("click", () => configDialog.close());

  // Sync slider & number input for target count
  countRange.addEventListener("input", () => {
    countInput.value = countRange.value;
    syncCountPresetChips(Number(countRange.value));
  });
  countInput.addEventListener("input", () => {
    const val = Math.min(Math.max(Number(countInput.value) || 10, 3), 30);
    countRange.value = String(Math.min(Math.max(val, 5), 30));
    syncCountPresetChips(val);
  });

  function syncCountPresetChips(val) {
    document.querySelectorAll(".count-presets .chip-btn").forEach((btn) => {
      btn.classList.toggle("is-selected", Number(btn.dataset.count) === val);
    });
  }

  document.querySelectorAll(".topic-presets .chip-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      topicInput.value = btn.dataset.topic || "";
      topicInput.focus();
    });
  });

  document.querySelectorAll(".count-presets .chip-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const c = Number(btn.dataset.count) || 10;
      countInput.value = String(c);
      countRange.value = String(c);
      syncCountPresetChips(c);
    });
  });

  historySelect.addEventListener("change", () => {
    const found = historyList.find((r) => r.id === historySelect.value);
    if (found) renderReport(found);
  });

  researchForm.addEventListener("submit", startResearch);
  stopBtn.addEventListener("click", () => {
    if (activeController) activeController.abort();
  });

  toggleAgentLogBtn.addEventListener("click", () => {
    agentBody.hidden = !agentBody.hidden;
    toggleAgentLogBtn.textContent = agentBody.hidden ? "展开过程" : "收起过程";
  });

  // Timeline filters
  methodsRegion.addEventListener("change", renderTimelineItems);
  methodsCategory.addEventListener("change", renderTimelineItems);
  methodsKeyword.addEventListener("input", renderTimelineItems);

  // Introduction generator events
  openIntroBtn.addEventListener("click", () => {
    introPanel.hidden = !introPanel.hidden;
    if (!introPanel.hidden) {
      introPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  });
  closeIntroBtn.addEventListener("click", () => {
    introPanel.hidden = true;
  });
  viewSkillBtn.addEventListener("click", toggleSkillPreview);
  introGenerateBtn.addEventListener("click", generateIntroduction);
  introStopBtn.addEventListener("click", () => {
    if (introController) introController.abort();
  });
  copyIntroBtn.addEventListener("click", copyIntroduction);
  exportIntroMdBtn.addEventListener("click", exportIntroductionMarkdown);

  // Exports
  exportHtmlBtn.addEventListener("click", exportStandaloneHtml);
  exportMdBtn.addEventListener("click", exportMarkdown);
  exportJsonBtn.addEventListener("click", exportJson);

  // Config dialog events
  document.getElementById("preset-local-ollama").addEventListener("click", () => {
    cfgBaseUrl.value = "http://127.0.0.1:11434/v1";
    if (!cfgApiKey.value) cfgApiKey.value = "ollama";
  });
  document.getElementById("preset-lan-ollama").addEventListener("click", () => {
    cfgBaseUrl.value = "http://192.168.1.100:11434/v1";
    if (!cfgApiKey.value) cfgApiKey.value = "ollama";
    cfgBaseUrl.focus();
  });
  fetchModelsBtn.addEventListener("click", fetchAvailableModels);
  testConfigBtn.addEventListener("click", testConnection);
  saveConfigBtn.addEventListener("click", saveConfigForm);
  configForm.addEventListener("submit", saveConfigForm);

  documentFileInput.addEventListener("change", () => {
    const [file] = documentFileInput.files || [];
    if (file) fileToLoad(file);
    documentFileInput.value = "";
  });
  for (const eventName of ["dragenter", "dragover"]) {
    documentUploadZone.addEventListener(eventName, (event) => {
      event.preventDefault();
      documentUploadZone.classList.add("is-dragging");
    });
  }
  for (const eventName of ["dragleave", "drop"]) {
    documentUploadZone.addEventListener(eventName, (event) => {
      event.preventDefault();
      documentUploadZone.classList.remove("is-dragging");
    });
  }
  documentUploadZone.addEventListener("drop", (event) => {
    const [file] = event.dataTransfer?.files || [];
    if (file) fileToLoad(file);
  });
  documentUploadZone.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      documentFileInput.click();
    }
  });
  documentSelectAll.addEventListener("click", () => {
    if (!documentData || documentBusy) return;
    documentData.selectedSentenceIds = new Set(documentData.sentences.slice(0, MAX_DOCUMENT_SELECTION));
    updateDocumentSelection();
    if (documentData.sentences.length > MAX_DOCUMENT_SELECTION) {
      showDocumentNotice(`已选前 ${MAX_DOCUMENT_SELECTION} 句，达到单批上限。`);
    }
  });
  documentClearSelection.addEventListener("click", () => {
    if (!documentData || documentBusy) return;
    documentData.selectedSentenceIds.clear();
    updateDocumentSelection();
  });
  documentPreview.addEventListener("click", (event) => {
    const fragment = event.target.closest("[data-sentence-id]");
    if (!fragment || event.ctrlKey || event.metaKey || !window.getSelection()?.isCollapsed) return;
    event.preventDefault();
    toggleDocumentSentence(fragment.dataset.sentenceId);
  });
  documentPreview.addEventListener("keydown", (event) => {
    if (!event.target.matches("[data-sentence-id][aria-pressed]") || !["Enter", " "].includes(event.key)) return;
    event.preventDefault();
    if (!event.repeat) toggleDocumentSentence(event.target.dataset.sentenceId);
  });
  documentPreview.addEventListener("pointerover", (event) => {
    const fragment = event.target.closest("[data-sentence-id]");
    for (const part of documentData?.sentenceElements?.get(fragment?.dataset.sentenceId) ?? []) part.classList.add("is-hovered");
  });
  documentPreview.addEventListener("pointerout", (event) => {
    const fragment = event.target.closest("[data-sentence-id]");
    for (const part of documentData?.sentenceElements?.get(fragment?.dataset.sentenceId) ?? []) part.classList.remove("is-hovered");
  });
  documentFindEvidence.addEventListener("click", findDocumentEvidence);
  documentExport.addEventListener("click", exportEvidenceDocument);
  documentStop.addEventListener("click", () => documentController?.abort());
  window.addEventListener("beforeunload", () => {
    if (documentData?.sessionId) navigator.sendBeacon(apiUrl(`api/documents/${documentData.sessionId}/close`), new Blob([], { type: "application/json" }));
  });
}

// Init
initTheme();
bindEvents();
loadConfig();
loadHistory();
