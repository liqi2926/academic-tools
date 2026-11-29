<template>
  <div>
    <!-- Hero Header -->
    <section class="intro">
      <div>
        <div class="eyebrow">ACADEMIC TRANSLATION <span>/</span> NATURE-SKILLS 中译英</div>
        <h1>将中文学术稿件，<br />精译为 <span>Nature 风格英文。</span></h1>
        <p>上传中文 Word、Markdown 或文本稿件，右侧实时生成结构一致的英文译稿，点击或悬停任意句即可双屏逐句联动核对。</p>
      </div>
      <div class="intro-note">
        <span>TRANSLATION PROGRESS</span>
        <strong>
          {{ translatedCount }} <small>/ {{ units.length }} 句</small>
        </strong>
        <p>{{ session ? `${session.fileName} · nature-academic-translator` : '支持 .docx / .md / .txt · 逐句对齐' }}</p>
      </div>
    </section>

    <!-- Top Control Panel -->
    <section class="panel trans-controls-panel">
      <div class="panel-heading">
        <div>
          <span class="section-index">01 / MANUSCRIPT &amp; NATURE-SKILLS</span>
          <h2>
            中文稿件导入与翻译配置
            <span class="live-badge done" style="font-family: var(--font-mono);">nature-academic-translator</span>
          </h2>
        </div>
        <button type="button" class="quiet" @click="toggleSkillPreview">
          {{ showSkillPreview ? '隐藏 Skill 规范' : '查看翻译 Skill' }}
        </button>
      </div>

      <details v-if="showSkillPreview" class="trace-details" open>
        <summary>已加载的 Skill 规范（skills/nature-academic-translator/SKILL.md）</summary>
        <pre>{{ skillPreviewText }}</pre>
      </details>

      <!-- Upload Dropzone -->
      <label
        class="upload-zone"
        :class="{ 'has-doc': Boolean(session), 'is-dragging': dragging }"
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
          accept=".docx,.md,.markdown,.txt,text/markdown,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          hidden
          @change="onFileChange"
        />
        <span class="upload-icon" aria-hidden="true">↑</span>
        <div :style="session ? { minWidth: 0 } : { textAlign: 'center' }">
          <strong style="display: block; font-size: 13.5px; color: var(--ink);">
            {{ uploadTitle }}
          </strong>
          <span style="display: block; font-size: 12px; color: var(--ink-soft); margin-top: 2px;">
            {{ uploadMeta }}
          </span>
        </div>
      </label>

      <!-- Settings Row -->
      <div class="trans-options-grid">
        <div>
          <label class="field-label" for="trans-style">
            <span>目标期刊风格</span>
          </label>
          <select id="trans-style" v-model="journalStyle" class="select">
            <option value="nature-bre">Nature / 子刊（英式拼写 BrE）</option>
            <option value="top-ame">国际顶刊通用（美式拼写 AmE）</option>
            <option value="ieee-ame">IEEE / 工程顶会（美式拼写 AmE）</option>
          </select>
        </div>

        <div>
          <label class="field-label" for="trans-glossary">
            <span>专业术语表 / 不翻译词</span>
            <span class="hint">选填</span>
          </label>
          <input
            id="trans-glossary"
            v-model="glossary"
            class="input"
            type="text"
            placeholder="例如：大模型=LLM；知识图谱=knowledge graph；保留不译：LightRAG"
          />
        </div>

        <div>
          <label class="field-label" for="trans-instructions">
            <span>附加翻译要求</span>
            <span class="hint">选填</span>
          </label>
          <input
            id="trans-instructions"
            v-model="instructions"
            class="input"
            type="text"
            placeholder="例如：面向生物医学审稿人；Methods 部分采用过去时"
          />
        </div>
      </div>

      <div
        v-if="notice.text"
        class="feedback-banner"
        :class="notice.type === 'error' ? 'is-error' : 'is-success'"
        role="status"
      >
        {{ notice.text }}
      </div>

      <!-- Action Bar once manuscript loaded -->
      <div v-if="session" class="trans-action-bar">
        <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
          <div class="view-mode-switch" role="tablist" aria-label="核对视图切换">
            <button
              type="button"
              class="view-mode-btn"
              :class="{ 'is-active': viewMode === 'split' }"
              @click="viewMode = 'split'"
            >
              双文档左右对照
            </button>
            <button
              type="button"
              class="view-mode-btn"
              :class="{ 'is-active': viewMode === 'list' }"
              @click="viewMode = 'list'"
            >
              逐句列表核对
            </button>
          </div>
          <span style="font-size: 12px; color: var(--ink-soft);">
            共 {{ units.length }} 句（已译 {{ translatedCount }} 句）
          </span>
        </div>

        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
          <button
            v-if="translating"
            type="button"
            class="quiet is-danger"
            @click="stopTranslation"
          >
            停止翻译
          </button>
          <button
            v-if="!translating && translatedCount > 0 && translatedCount < units.length"
            type="button"
            class="quiet is-accent"
            @click="startTranslation({ onlyPending: true })"
          >
            继续翻译剩余 {{ units.length - translatedCount }} 句
          </button>
          <button
            type="button"
            class="primary is-inline"
            :disabled="translating || !units.length"
            @click="startTranslation({ onlyPending: false })"
          >
            <span>{{ translating ? 'Nature 翻译中…' : translatedCount > 0 ? '重新翻译全文' : '开始学术翻译' }}</span>
            <span>↗</span>
          </button>

          <select
            v-model="exportPreset"
            class="select"
            style="width: auto; padding: 7px 10px; font-size: 12px;"
            aria-label="选择导出格式"
          >
            <option value="english:word">英文译稿 Word (.docx)</option>
            <option value="english:markdown">英文译稿 Markdown (.md)</option>
            <option value="bilingual:word">中英对照 Word (.docx)</option>
            <option value="bilingual:markdown">中英对照 Markdown (.md)</option>
          </select>
          <button
            type="button"
            class="quiet"
            :disabled="translating || translatedCount === 0"
            @click="exportTranslated"
          >
            导出译稿 ↗
          </button>
        </div>
      </div>

      <!-- Progress Bar -->
      <div v-if="session && (translating || statusMessage)" class="progress-card" style="margin-top: 14px;">
        <div class="progress-top">
          <div style="display: flex; align-items: center; gap: 8px; min-width: 0;">
            <span v-if="translating" class="spinner"></span>
            <div style="min-width: 0;">
              <span>翻译进度</span>
              <strong>{{ statusMessage || '准备就绪' }}</strong>
            </div>
          </div>
          <div class="progress-right">
            <strong>{{ progressPercent }}%</strong>
            <span>{{ translatedCount }} / {{ units.length }}</span>
          </div>
        </div>
        <div class="track" style="margin-bottom: 0;">
          <div :style="{ width: `${progressPercent}%` }"></div>
        </div>
      </div>
    </section>

    <!-- Main Comparison Workspace -->
    <div v-if="session" class="trans-workspace">
      <!-- Active Sentence Proofreading & Inline Edit Inspector -->
      <section v-if="activeUnit" class="panel trans-inspector">
        <div class="trans-inspector-head">
          <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
            <span class="trans-seq-num">#{{ activeUnitIndex + 1 }} / {{ units.length }}</span>
            <span class="live-badge" :class="activeUnit.status === 'done' ? 'done' : activeUnit.status === 'error' ? 'error' : ''">
              {{ activeUnit.kind === 'heading' ? '章节标题' : '正文句' }} · {{ activeUnit.id }}
            </span>
            <span v-if="activeUnit.note" style="font-size: 12px; color: #537460;">
              💡 {{ activeUnit.note }}
            </span>
          </div>

          <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
            <button
              type="button"
              class="quiet"
              :disabled="activeUnitIndex <= 0"
              @click="stepActiveUnit(-1)"
            >
              ← 上一句
            </button>
            <button
              type="button"
              class="quiet"
              :disabled="activeUnitIndex >= units.length - 1"
              @click="stepActiveUnit(1)"
            >
              下一句 →
            </button>
            <button
              type="button"
              class="quiet is-accent"
              :disabled="translating"
              @click="retranslateSingle(activeUnit.id)"
            >
              ↻ 重译此句
            </button>
            <button
              type="button"
              class="quiet"
              @click="activeUnitId = ''"
            >
              收起核对条
            </button>
          </div>
        </div>

        <div class="trans-inspector-grid">
          <div>
            <div class="field-label" style="margin-top: 0;">
              <span>中文原文</span>
            </div>
            <div class="trans-source-quote">{{ activeUnit.source }}</div>
          </div>

          <div>
            <div class="field-label" style="margin-top: 0;">
              <span>Nature 风格英文译文（支持直接微调）</span>
              <span class="hint">{{ inspectorDirty ? '有未保存微调' : '已同步至右侧文档' }}</span>
            </div>
            <textarea
              v-model="inspectorDraft"
              class="textarea"
              rows="3"
              style="min-height: 86px; font-family: Georgia, 'Times New Roman', serif; font-size: 14px;"
              placeholder="尚未翻译或在此直接输入/微调英文译文…"
            ></textarea>
            <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px;">
              <button
                type="button"
                class="quiet"
                :disabled="!inspectorDirty || savingUnit"
                @click="inspectorDraft = activeUnit.translation || ''"
              >
                撤销
              </button>
              <button
                type="button"
                class="primary is-inline"
                style="padding: 7px 14px; font-size: 12px;"
                :disabled="!inspectorDirty || savingUnit"
                @click="saveInspectorEdit"
              >
                <span>{{ savingUnit ? '保存中…' : '保存微调至译稿' }}</span>
                <span>✓</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- Mode A: Side-by-Side Dual Document View -->
      <div v-if="viewMode === 'split'" class="trans-split-grid">
        <!-- Left Pane: Original Chinese Manuscript -->
        <article class="panel trans-doc-pane">
          <header class="trans-pane-header">
            <div>
              <span class="section-index">SOURCE · ORIGINAL</span>
              <h3>中文原文稿件</h3>
            </div>
            <span style="font-size: 11.5px; color: var(--ink-soft);">点击任意句联动定位右侧译文</span>
          </header>
          <div ref="sourcePaneRef" class="trans-pane-scroll">
            <div
              ref="sourceBodyRef"
              class="trans-paper-body"
              @click="onPaneClick('source', $event)"
              @pointerover="onPaneHover(true, $event)"
              @pointerout="onPaneHover(false, $event)"
            ></div>
          </div>
        </article>

        <!-- Right Pane: Translated Nature-Style English Manuscript -->
        <article class="panel trans-doc-pane">
          <header class="trans-pane-header">
            <div>
              <span class="section-index">TARGET · NATURE ENGLISH</span>
              <h3>英文学术译稿（逐句对应）</h3>
            </div>
            <span style="font-size: 11.5px; color: var(--ink-soft);">点击译句即可逐句核对或微调</span>
          </header>
          <div ref="targetPaneRef" class="trans-pane-scroll">
            <div
              ref="targetBodyRef"
              class="trans-paper-body is-english"
              @click="onPaneClick('target', $event)"
              @pointerover="onPaneHover(true, $event)"
              @pointerout="onPaneHover(false, $event)"
            ></div>
          </div>
        </article>
      </div>

      <!-- Mode B: Sentence-by-Sentence Aligned Proofreading List -->
      <div v-else class="trans-aligned-list">
        <div
          v-for="(u, idx) in units"
          :key="u.id"
          class="trans-aligned-row"
          :class="{ 'is-active': activeUnitId === u.id }"
          @click="selectUnit(u.id)"
        >
          <div class="trans-seq-col">
            <span class="trans-seq-num">#{{ idx + 1 }}</span>
            <span class="trans-kind-tag">{{ u.kind === 'heading' ? '标题' : '正文' }}</span>
          </div>

          <div style="font-size: 14px; line-height: 1.75; color: var(--ink);">
            {{ u.source }}
          </div>

          <div>
            <textarea
              :value="u.translation"
              class="textarea"
              rows="2"
              style="min-height: 64px; font-family: Georgia, 'Times New Roman', serif; font-size: 14px;"
              :placeholder="u.status === 'translating' ? '正在翻译…' : '等待翻译或直接编辑…'"
              @change="saveInlineUnit(u.id, $event.target.value)"
            ></textarea>
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-top: 6px;">
              <span style="font-size: 11.5px; color: #678270;">
                <template v-if="u.note">{{ u.note }}</template>
                <template v-else-if="u.status === 'translating'">正在生成 Nature 风格英文…</template>
                <template v-else-if="u.status === 'error'">翻译失败，可点击右侧重试</template>
              </span>
              <button
                type="button"
                class="quiet"
                style="padding: 4px 9px; font-size: 11px;"
                :disabled="translating"
                @click.stop="retranslateSingle(u.id)"
              >
                ↻ 重译
              </button>
            </div>
          </div>
        </div>
      </div>

      <details v-if="streamLog" class="trace-details">
        <summary>查看 Pi Agent 实时翻译输出日志</summary>
        <pre>{{ streamLog }}</pre>
      </details>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { apiJson, apiUrl, readSSE } from "../api/client";

defineProps({
  config: { type: Object, required: true },
});

const fileInputRef = ref(null);
const sourcePaneRef = ref(null);
const targetPaneRef = ref(null);
const sourceBodyRef = ref(null);
const targetBodyRef = ref(null);

const dragging = ref(false);
const loadingDoc = ref(false);
const translating = ref(false);
const savingUnit = ref(false);

const journalStyle = ref("nature-bre");
const glossary = ref("");
const instructions = ref("");
const viewMode = ref("split");
const exportPreset = ref("english:word");

const notice = ref({ text: "", type: "success" });
const statusMessage = ref("");
const streamLog = ref("");

const showSkillPreview = ref(false);
const skillPreviewText = ref("加载 Skill 中…");

const session = ref(null);
const units = ref([]);
const sourceHtml = ref("");
const targetHtml = ref("");
const activeUnitId = ref("");
const inspectorDraft = ref("");

let hoveredUnitId = "";
let translateController = null;

const translatedCount = computed(() =>
  units.value.filter((u) => Boolean(u.translation && u.translation.trim())).length
);

const progressPercent = computed(() => {
  if (!units.value.length) return 0;
  return Math.round((translatedCount.value / units.value.length) * 100);
});

const uploadTitle = computed(() => {
  if (loadingDoc.value) return "正在解析中文稿件并按句切分…";
  if (session.value) return session.value.fileName;
  return "选择中文 Word、Markdown 或文本稿件";
});

const uploadMeta = computed(() => {
  if (loadingDoc.value) return "按中文句号、分号、冒号切分句子结构中";
  if (session.value) return `${session.value.fileSizeLabel} · 共 ${units.value.length} 句 · 点击或拖拽可更换文件`;
  return "将文件拖到此处，或点击浏览。支持 .docx、.md、.txt，最大 10 MB。";
});

const activeUnitIndex = computed(() =>
  units.value.findIndex((u) => u.id === activeUnitId.value)
);

const activeUnit = computed(() =>
  activeUnitIndex.value >= 0 ? units.value[activeUnitIndex.value] : null
);

const inspectorDirty = computed(() => {
  if (!activeUnit.value) return false;
  return inspectorDraft.value.trim() !== String(activeUnit.value.translation || "").trim();
});

watch(activeUnit, (u) => {
  inspectorDraft.value = u?.translation || "";
  syncHighlightClasses();
});

watch(viewMode, async (mode) => {
  if (mode === "split") {
    await renderDualPanes();
  }
});

function formatFileSize(bytes) {
  if (!bytes) return "空文件";
  return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function setNotice(text, type = "success") {
  notice.value = { text, type };
}

async function toggleSkillPreview() {
  showSkillPreview.value = !showSkillPreview.value;
  if (!showSkillPreview.value) return;
  skillPreviewText.value = "加载 Skill 中…";
  try {
    const data = await apiJson("api/skills/nature-academic-translator");
    skillPreviewText.value = data.skill?.content || "Skill 内容为空。";
  } catch (err) {
    skillPreviewText.value = `加载失败：${err.message}`;
  }
}

async function renderDualPanes() {
  await nextTick();
  if (sourceBodyRef.value) sourceBodyRef.value.innerHTML = sourceHtml.value;
  if (targetBodyRef.value) targetBodyRef.value.innerHTML = targetHtml.value;
  syncHighlightClasses();
}

function syncHighlightClasses() {
  for (const container of [sourceBodyRef.value, targetBodyRef.value]) {
    if (!container) continue;
    for (const el of container.querySelectorAll("[data-unit-id]")) {
      const uid = el.dataset.unitId;
      el.classList.toggle("is-active-pair", Boolean(activeUnitId.value) && uid === activeUnitId.value);
      el.classList.toggle("is-hovered", Boolean(hoveredUnitId) && uid === hoveredUnitId);
    }
  }
}

function scrollUnitIntoPane(paneEl, bodyEl, uid) {
  if (!paneEl || !bodyEl || !uid) return;
  const target = bodyEl.querySelector(`[data-unit-id="${CSS.escape(uid)}"]`);
  if (!target) return;
  const paneRect = paneEl.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  const relativeTop = targetRect.top - paneRect.top + paneEl.scrollTop;
  const desiredTop = Math.max(0, relativeTop - paneEl.clientHeight * 0.35);
  paneEl.scrollTo({ top: desiredTop, behavior: "smooth" });
}

function selectUnit(uid, clickedSide = "both") {
  activeUnitId.value = uid;
  syncHighlightClasses();
  if (viewMode.value === "split") {
    if (clickedSide === "source" || clickedSide === "both") {
      scrollUnitIntoPane(targetPaneRef.value, targetBodyRef.value, uid);
    }
    if (clickedSide === "target" || clickedSide === "both") {
      scrollUnitIntoPane(sourcePaneRef.value, sourceBodyRef.value, uid);
    }
  }
}

function stepActiveUnit(delta) {
  const nextIdx = activeUnitIndex.value + delta;
  if (nextIdx >= 0 && nextIdx < units.value.length) {
    selectUnit(units.value[nextIdx].id, "both");
  }
}

function onPaneClick(side, event) {
  const el = event.target.closest("[data-unit-id]");
  if (!el) return;
  selectUnit(el.dataset.unitId, side);
}

function onPaneHover(entering, event) {
  const el = event.target.closest("[data-unit-id]");
  if (!el) return;
  hoveredUnitId = entering ? el.dataset.unitId : "";
  syncHighlightClasses();
}

function handleFile(file) {
  if (!file) return;
  if (!/\.(?:docx|md|markdown|txt)$/i.test(file.name)) {
    setNotice("仅支持 .docx、.md、.markdown 和 .txt 文件，不支持旧版 .doc。", "error");
    return;
  }
  void uploadDocument(file);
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

async function uploadDocument(file) {
  if (translateController) translateController.abort();
  loadingDoc.value = true;
  setNotice("");
  statusMessage.value = "";
  streamLog.value = "";

  try {
    const form = new FormData();
    form.append("document", file);
    const resp = await fetch(apiUrl("api/translate/parse"), { method: "POST", body: form });
    const rawText = await resp.text();
    let data = {};
    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error(`服务端返回了非 JSON 响应（HTTP ${resp.status}），请关闭旧窗口并重新运行 start.bat 启动最新后端服务。`);
    }
    if (!resp.ok || !data.ok) throw new Error(data.error || `HTTP ${resp.status}`);

    const prevId = session.value?.sessionId;
    if (prevId) {
      void fetch(apiUrl(`api/translate/${prevId}/close`), { method: "POST", keepalive: true });
    }

    session.value = {
      sessionId: data.sessionId,
      format: data.format,
      fileName: data.fileName,
      fileSizeLabel: formatFileSize(file.size),
    };
    units.value = data.units || [];
    sourceHtml.value = data.sourceHtml || "";
    targetHtml.value = data.targetHtml || "";
    activeUnitId.value = units.value[0]?.id || "";

    await renderDualPanes();
    if (data.warnings?.length) {
      setNotice(`文档已载入。解析提示：${data.warnings.join("；")}`, "error");
    } else {
      setNotice(`已成功载入「${data.fileName}」，共识别 ${units.value.length} 个可翻译句段，点击「开始学术翻译」即可在右侧生成对应英文稿件。`);
    }
  } catch (err) {
    setNotice(`载入失败：${err.message}`, "error");
  } finally {
    loadingDoc.value = false;
  }
}

function stopTranslation() {
  translateController?.abort();
}

async function startTranslation({ onlyPending = false, unitIds = null } = {}) {
  if (!session.value || translating.value) return;
  if (translateController) translateController.abort();
  translateController = new AbortController();
  const controller = translateController;
  const sid = session.value.sessionId;

  translating.value = true;
  setNotice("");
  streamLog.value = "";
  statusMessage.value = unitIds?.length
    ? `正在使用 nature-academic-translator 重译 ${unitIds.length} 句…`
    : "正在启动 Pi Agent 加载 nature-academic-translator Skill…";

  try {
    await readSSE(
      "api/translate/run",
      {
        sessionId: sid,
        journalStyle: journalStyle.value,
        glossary: glossary.value.trim(),
        instructions: instructions.value.trim(),
        onlyPending,
        unitIds,
        batchSize: 5,
      },
      {
        signal: controller.signal,
        async onEvent(ev) {
          if (session.value?.sessionId !== sid) return;
          if (ev.type === "error") {
            throw new Error(ev.message || "翻译出错");
          } else if (ev.type === "stage") {
            statusMessage.value = ev.message;
          } else if (ev.type === "text_delta" || ev.type === "thinking_delta") {
            streamLog.value += ev.delta;
          } else if (ev.type === "batch_start") {
            const set = new Set(ev.unitIds || []);
            units.value = units.value.map((u) => (set.has(u.id) ? { ...u, status: "translating" } : u));
            statusMessage.value = `正在翻译第 ${ev.startIndex}–${ev.endIndex} 句（共 ${ev.total} 句）…`;
            if (ev.sourceHtml) sourceHtml.value = ev.sourceHtml;
            if (ev.targetHtml) targetHtml.value = ev.targetHtml;
            if (viewMode.value === "split") await renderDualPanes();
          } else if (ev.type === "batch_done") {
            const updMap = new Map((ev.updates || []).map((item) => [item.id, item]));
            units.value = units.value.map((u) => (updMap.has(u.id) ? { ...u, ...updMap.get(u.id) } : u));
            if (activeUnit.value && updMap.has(activeUnit.value.id)) {
              inspectorDraft.value = updMap.get(activeUnit.value.id).translation || "";
            }
            if (ev.sourceHtml) sourceHtml.value = ev.sourceHtml;
            if (ev.targetHtml) targetHtml.value = ev.targetHtml;
            statusMessage.value = `已完成 ${ev.completed} / ${ev.total} 句`;
            if (viewMode.value === "split") await renderDualPanes();
          } else if (ev.type === "done") {
            statusMessage.value = `翻译完成！共处理 ${ev.completed} 句，点击任意句可双屏逐句核对或微调。`;
          }
        },
      }
    );
  } catch (err) {
    if (session.value?.sessionId === sid) {
      statusMessage.value = err.name === "AbortError" ? "已手动停止翻译（已完成的译文已保留）。" : `翻译中断：${err.message}`;
    }
  } finally {
    if (translateController === controller) translateController = null;
    translating.value = false;
  }
}

function retranslateSingle(uid) {
  void startTranslation({ unitIds: [uid] });
}

async function saveInspectorEdit() {
  if (!activeUnit.value) return;
  await saveInlineUnit(activeUnit.value.id, inspectorDraft.value);
}

async function saveInlineUnit(uid, text) {
  if (!session.value) return;
  savingUnit.value = true;
  try {
    const data = await apiJson("api/translate/unit", {
      method: "PUT",
      body: JSON.stringify({
        sessionId: session.value.sessionId,
        unitId: uid,
        translation: text,
      }),
    });
    units.value = units.value.map((u) => (u.id === uid ? { ...u, ...data.unit } : u));
    if (data.sourceHtml) sourceHtml.value = data.sourceHtml;
    if (data.targetHtml) targetHtml.value = data.targetHtml;
    if (viewMode.value === "split") await renderDualPanes();
  } catch (err) {
    setNotice(`保存微调失败：${err.message}`, "error");
  } finally {
    savingUnit.value = false;
  }
}

async function exportTranslated() {
  if (!session.value) return;
  const [mode, output] = exportPreset.value.split(":");
  try {
    const resp = await fetch(apiUrl("api/translate/export"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: session.value.sessionId,
        mode,
        output,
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
    const stem = session.value.fileName.replace(/\.[^.]+$/, "");
    const suffix = mode === "bilingual" ? "中英对照版" : "英文译稿";
    const ext = output === "markdown" ? "md" : "docx";
    a.download = `${stem}-${suffix}.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice(`已导出「${stem}-${suffix}.${ext}」。`);
  } catch (err) {
    setNotice(`导出失败：${err.message}`, "error");
  }
}

function cleanupSession() {
  if (session.value?.sessionId) {
    navigator.sendBeacon(
      apiUrl(`api/translate/${session.value.sessionId}/close`),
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
