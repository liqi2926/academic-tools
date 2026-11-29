<template>
  <div>
    <section class="intro">
      <div>
        <div class="eyebrow">EVIDENCE AGENT <span>/</span> 论据核验工作台</div>
        <h1>逐句核验论文论据，<br />自动匹配<span>可信学术来源。</span></h1>
        <p>导入 Word（.docx）或 Markdown 稿件，在正文预览中点选需要文献支撑的句子，由 Pi Agent 检索并插入规范引文。</p>
      </div>
      <div class="intro-note">
        <span>DOCUMENT SESSION</span>
        <strong>
          {{ docData ? docData.sentences.length : 0 }} <small>句可选</small>
        </strong>
        <p>{{ docData ? `${referencesCount} 篇已匹配引文 · ${docData.fileName}` : '支持 .docx / .md · 最大 10 MB' }}</p>
      </div>
    </section>

    <section class="panel doc-panel">
      <div class="panel-heading">
        <div>
          <span class="section-index">01 / DOCUMENT EVIDENCE</span>
          <h2>稿件导入与逐句检索</h2>
        </div>
        <span class="icon-box">✎</span>
      </div>

      <!-- Upload Dropzone -->
      <label
        class="upload-zone"
        :class="{ 'has-doc': Boolean(docData), 'is-dragging': dragging }"
        tabindex="0"
        @dragenter.prevent="dragging = true"
        @dragover.prevent="dragging = true"
        @dragleave.prevent="dragging = false"
        @drop.prevent="onDrop"
        @keydown.enter.prevent="fileInputRef?.click()"
        @keydown.space.prevent="fileInputRef?.click()"
      >
        <input
          ref="fileInputRef"
          type="file"
          accept=".docx,.md,.markdown,text/markdown,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          hidden
          @change="onFileChange"
        />
        <span class="upload-icon" aria-hidden="true">↑</span>
        <div :style="docData ? { minWidth: 0 } : { textAlign: 'center' }">
          <strong style="display: block; font-size: 13.5px; color: var(--ink);">
            {{ uploadTitle }}
          </strong>
          <span style="display: block; font-size: 12px; color: var(--ink-soft); margin-top: 2px;">
            {{ uploadMeta }}
          </span>
        </div>
      </label>

      <div
        v-if="notice.text"
        class="feedback-banner"
        :class="notice.type === 'error' ? 'is-error' : 'is-success'"
        role="status"
      >
        {{ notice.text }}
      </div>

      <!-- Loaded Document Editor -->
      <div v-if="docData">
        <div class="doc-toolbar">
          <div style="min-width: 0;">
            <strong style="display: block; font-size: 14px;">{{ docData.fileName }}</strong>
            <span style="font-size: 12px; color: var(--ink-soft);">
              {{ docData.sentences.length }} 个可选句子
              <template v-if="referencesCount"> · 已插入 {{ referencesCount }} 篇参考文献</template>
            </span>
          </div>

          <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px;">
            <button type="button" class="quiet" :disabled="busy || !docData.sentences.length" @click="selectAll">
              全选句子
            </button>
            <button type="button" class="quiet" :disabled="busy || selectedIds.size === 0" @click="clearSelection">
              清空选择
            </button>
            <select v-model="exportFormat" class="select" style="width: auto; padding: 6px 10px; font-size: 12px;">
              <option value="word">Word (.docx)</option>
              <option value="markdown">Markdown (.md)</option>
            </select>
            <button
              type="button"
              class="quiet is-accent"
              :disabled="busy || !hasCompletedTasks"
              @click="exportDoc"
            >
              导出文档 ↗
            </button>
          </div>
        </div>

        <div style="margin-top: 14px;">
          <label class="field-label" for="doc-guidance">
            <span>检索偏好</span>
            <span class="hint">选填 · 约束年份、样本或出版类型</span>
          </label>
          <textarea
            id="doc-guidance"
            v-model="guidance"
            class="textarea"
            rows="2"
            maxlength="1000"
            style="min-height: 62px;"
            placeholder="例如：优先 2019 年后同行评审论文；仅关注中国中小学样本；暂不引用预印本"
          ></textarea>
        </div>

        <!-- Paper Preview -->
        <div class="doc-preview-frame">
          <div
            style="max-width: 50rem; margin: 0 auto 10px; display: flex; justify-content: space-between; align-items: baseline; gap: 12px; flex-wrap: wrap;"
          >
            <div>
              <strong style="font-size: 13px; color: var(--ink-2);">文档预览</strong>
              <span v-if="referencesCount" class="live-badge done">{{ referencesCount }} 篇引用</span>
            </div>
            <span style="font-size: 11.5px; color: var(--ink-soft);">点击正文中的句子选中或取消选中</span>
          </div>

          <div
            ref="previewRef"
            class="doc-paper"
            :data-format="docData.format"
            @click="onPreviewClick"
            @keydown="onPreviewKeydown"
            @pointerover="onPreviewPointerOver"
            @pointerout="onPreviewPointerOut"
          ></div>

          <div class="doc-sticky-bar">
            <div style="display: flex; align-items: center; gap: 8px; min-width: 0; font-size: 12px; color: #546e5e;">
              <span v-if="busy" class="spinner"></span>
              <span v-if="agentStatusText">{{ agentStatusText }}</span>
              <span v-else style="color: var(--ink-soft);">选择需要补充文献引用的句子后提交检索</span>
              <button v-if="busy" type="button" class="quiet is-danger" @click="stopSearch">停止</button>
            </div>

            <div style="display: flex; align-items: center; gap: 10px; margin-left: auto;">
              <span style="font-size: 12px; color: var(--ink-soft); font-variant-numeric: tabular-nums;">
                已选 {{ selectedIds.size }} 句
                <template v-if="selectedIds.size !== pendingCount"> · {{ pendingCount }} 句待检索</template>
              </span>
              <button
                type="button"
                class="primary is-inline"
                :disabled="busy || pendingCount === 0"
                @click="findEvidence"
              >
                <span>提交选中句子</span>
                <span>↗</span>
              </button>
            </div>
          </div>
        </div>

        <details v-if="streamLog" class="trace-details">
          <summary>查看 Pi Agent 执行记录</summary>
          <pre>{{ streamLog }}</pre>
        </details>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import { apiUrl, readSSE } from "../api/client";

defineProps({
  config: { type: Object, required: true },
});

const MAX_SELECTION = 500;

const fileInputRef = ref(null);
const previewRef = ref(null);
const dragging = ref(false);
const loadingDoc = ref(false);
const busy = ref(false);
const guidance = ref("");
const exportFormat = ref("word");
const notice = ref({ text: "", type: "success" });
const agentStatusText = ref("");
const streamLog = ref("");

const docData = ref(null);
const docResults = ref([]);
const selectedIds = ref(new Set());
const activeTaskId = ref(null);

let sentenceElements = new Map();
let searchController = null;
let loadController = null;

const uploadTitle = computed(() => {
  if (loadingDoc.value) return "正在载入文档…";
  if (docData.value) return docData.value.fileName;
  return "选择 Word 或 Markdown 文档";
});

const uploadMeta = computed(() => {
  if (loadingDoc.value) return "解析段落与切分句子中";
  if (docData.value) return `${docData.value.fileSizeLabel} · 点击或拖拽可更换文件`;
  return "将文件拖到此处，或点击浏览。支持 .docx、.md，最大 10 MB。";
});

const referencesCount = computed(() => docData.value?.references?.length || 0);

function isTaskComplete(taskId) {
  const res = docResults.value.find((r) => r.taskId === taskId);
  return Boolean(res && !res.note?.startsWith("检索失败："));
}

const hasCompletedTasks = computed(() =>
  docResults.value.some((r) => !r.note?.startsWith("检索失败："))
);

const pendingCount = computed(() => {
  let count = 0;
  for (const id of selectedIds.value) {
    if (!isTaskComplete(id)) count++;
  }
  return count;
});

function formatFileSize(bytes) {
  if (!bytes) return "空文件";
  return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function setNotice(text, type = "success") {
  notice.value = { text, type };
}

function syncSentenceClasses() {
  for (const [id, fragments] of sentenceElements) {
    const isSel = selectedIds.value.has(id);
    const isSearching = activeTaskId.value === id;
    for (const el of fragments) {
      el.classList.toggle("is-selected", isSel);
      el.classList.toggle("is-searching", isSearching);
      if (el.hasAttribute("aria-pressed")) {
        el.setAttribute("aria-pressed", String(isSel));
        el.setAttribute("aria-disabled", String(busy.value));
      }
    }
  }
}

async function renderPreviewHtml() {
  await nextTick();
  const container = previewRef.value;
  if (!container || !docData.value) return;
  container.innerHTML = docData.value.resultHtml || docData.value.html || "";
  const map = new Map();
  for (const frag of container.querySelectorAll("[data-sentence-id]")) {
    const id = frag.dataset.sentenceId;
    if (!map.has(id)) map.set(id, []);
    map.get(id).push(frag);
  }
  sentenceElements = map;
  syncSentenceClasses();
}

function handleFile(file) {
  if (!file) return;
  if (!/\.(?:md|markdown|docx)$/i.test(file.name)) {
    setNotice("仅支持 .md、.markdown 和 .docx 文件，不支持旧版 .doc。", "error");
    return;
  }
  void loadDocument(file);
}

function onFileChange(e) {
  const [file] = e.target.files || [];
  if (file) handleFile(file);
  e.target.value = "";
}

function onDrop(e) {
  dragging.value = false;
  const [file] = e.dataTransfer?.files || [];
  if (file) handleFile(file);
}

async function loadDocument(file) {
  if (searchController) searchController.abort();
  if (loadController) loadController.abort();
  loadController = new AbortController();
  const controller = loadController;

  loadingDoc.value = true;
  setNotice("");
  agentStatusText.value = "";
  streamLog.value = "";

  try {
    const form = new FormData();
    form.append("document", file);
    const resp = await fetch(apiUrl("api/documents/parse"), {
      method: "POST",
      body: form,
      signal: controller.signal,
    });
    const rawText = await resp.text();
    let data = {};
    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error(`服务端返回了非 JSON 响应（HTTP ${resp.status}），请关闭旧窗口并重新运行 start.bat 启动最新后端服务。`);
    }
    if (!resp.ok || !data.ok) throw new Error(data.error || `HTTP ${resp.status}`);

    const prevSession = docData.value?.sessionId;
    if (prevSession) {
      void fetch(apiUrl(`api/documents/${prevSession}/close`), { method: "POST", keepalive: true });
    }

    docData.value = {
      ...data,
      fileSizeLabel: formatFileSize(file.size),
      resultHtml: "",
      references: [],
    };
    docResults.value = [];
    selectedIds.value = new Set();
    activeTaskId.value = null;
    await renderPreviewHtml();

    if (data.warnings?.length) {
      setNotice(`已载入文档。解析提示：${data.warnings.join("；")}`, "error");
    }
  } catch (err) {
    if (err.name !== "AbortError") {
      setNotice(`载入失败：${err.message}`, "error");
    }
  } finally {
    if (loadController === controller) loadController = null;
    loadingDoc.value = false;
  }
}

function toggleSentence(id) {
  if (!docData.value || busy.value) return;
  const next = new Set(selectedIds.value);
  if (next.has(id)) {
    next.delete(id);
  } else if (next.size < MAX_SELECTION) {
    next.add(id);
  } else {
    setNotice(`每批最多提交 ${MAX_SELECTION} 句。`, "error");
    return;
  }
  selectedIds.value = next;
  syncSentenceClasses();
}

function selectAll() {
  if (!docData.value || busy.value) return;
  selectedIds.value = new Set(docData.value.sentences.slice(0, MAX_SELECTION));
  syncSentenceClasses();
  if (docData.value.sentences.length > MAX_SELECTION) {
    setNotice(`已选前 ${MAX_SELECTION} 句，达到单批上限。`);
  }
}

function clearSelection() {
  if (!docData.value || busy.value) return;
  selectedIds.value = new Set();
  syncSentenceClasses();
}

function onPreviewClick(e) {
  const frag = e.target.closest("[data-sentence-id]");
  if (!frag || e.ctrlKey || e.metaKey || !window.getSelection()?.isCollapsed) return;
  e.preventDefault();
  toggleSentence(frag.dataset.sentenceId);
}

function onPreviewKeydown(e) {
  if (!e.target.matches("[data-sentence-id][aria-pressed]") || !["Enter", " "].includes(e.key)) return;
  e.preventDefault();
  if (!e.repeat) toggleSentence(e.target.dataset.sentenceId);
}

function onPreviewPointerOver(e) {
  const frag = e.target.closest("[data-sentence-id]");
  for (const el of sentenceElements.get(frag?.dataset.sentenceId) || []) {
    el.classList.add("is-hovered");
  }
}

function onPreviewPointerOut(e) {
  const frag = e.target.closest("[data-sentence-id]");
  for (const el of sentenceElements.get(frag?.dataset.sentenceId) || []) {
    el.classList.remove("is-hovered");
  }
}

function stopSearch() {
  searchController?.abort();
}

async function findEvidence() {
  if (!docData.value || busy.value) return;
  const taskIds = [...selectedIds.value].filter((id) => !isTaskComplete(id));
  if (!taskIds.length) return;

  searchController = new AbortController();
  const controller = searchController;
  const sessionId = docData.value.sessionId;

  busy.value = true;
  activeTaskId.value = null;
  setNotice("");
  streamLog.value = "";
  agentStatusText.value = `准备检索 ${taskIds.length} 句…`;
  syncSentenceClasses();

  let finished = false;
  try {
    await readSSE(
      "api/documents/search",
      {
        sessionId,
        taskIds,
        guidance: guidance.value.trim(),
      },
      {
        signal: controller.signal,
        async onEvent(ev) {
          if (docData.value?.sessionId !== sessionId) return;
          if (ev.type === "error") {
            throw new Error(ev.message || "论据检索失败");
          } else if (ev.type === "stage") {
            streamLog.value += `${ev.message}\n`;
          } else if (ev.type === "task_start") {
            activeTaskId.value = ev.taskId;
            agentStatusText.value = `正在检索第 ${ev.index} / ${ev.total} 句`;
            syncSentenceClasses();
          } else if (ev.type === "text_delta" || ev.type === "thinking_delta") {
            streamLog.value += ev.delta;
          } else if (ev.type === "task_done") {
            const idx = docResults.value.findIndex((r) => r.taskId === ev.taskId);
            if (idx >= 0) docResults.value[idx] = ev.result;
            else docResults.value.push(ev.result);
            activeTaskId.value = null;
            docData.value = {
              ...docData.value,
              resultHtml: ev.html || "",
              references: ev.references || [],
            };
            agentStatusText.value = `已处理 ${ev.index} / ${ev.total} 句`;
            if (ev.isError) streamLog.value += `\n${ev.result.note}\n`;
            await renderPreviewHtml();
          } else if (ev.type === "done") {
            docResults.value = ev.results || [];
            finished = true;
          }
        },
      }
    );

    if (docData.value?.sessionId === sessionId) {
      if (!finished) throw new Error("检索连接提前关闭，请重新提交待检索句子。");
      const completed = taskIds.filter(isTaskComplete).length;
      const failed = taskIds.length - completed;
      agentStatusText.value = `已完成 ${completed} / ${taskIds.length} 句${failed ? `，${failed} 句可重试` : ""}。`;
    }
  } catch (err) {
    if (docData.value?.sessionId === sessionId) {
      agentStatusText.value = err.name === "AbortError" ? "检索已停止。" : `检索失败：${err.message}`;
    }
  } finally {
    if (searchController === controller) searchController = null;
    busy.value = false;
    activeTaskId.value = null;
    syncSentenceClasses();
  }
}

async function exportDoc() {
  if (!docData.value) return;
  busy.value = true;
  try {
    const resp = await fetch(apiUrl("api/documents/export"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: docData.value.sessionId,
        output: exportFormat.value,
      }),
    });
    if (!resp.ok) {
      const detail = await resp.json().catch(() => ({}));
      throw new Error(detail.error || `HTTP ${resp.status}`);
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const stem = docData.value.fileName.replace(/\.[^.]+$/, "");
    a.download = `${stem}-论据版.${exportFormat.value === "markdown" ? "md" : "docx"}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice(`已导出添加论据的 ${exportFormat.value === "markdown" ? "Markdown" : "Word"} 文档。`);
  } catch (err) {
    setNotice(`导出失败：${err.message}`, "error");
  } finally {
    busy.value = false;
  }
}

function cleanupSession() {
  if (docData.value?.sessionId) {
    navigator.sendBeacon(
      apiUrl(`api/documents/${docData.value.sessionId}/close`),
      new Blob([], { type: "application/json" })
    );
  }
}

onMounted(() => {
  window.addEventListener("beforeunload", cleanupSession);
});

onBeforeUnmount(() => {
  window.removeEventListener("beforeunload", cleanupSession);
});
</script>
