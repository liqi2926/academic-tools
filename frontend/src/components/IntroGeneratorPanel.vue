<template>
  <section v-if="open" class="panel intro-gen-panel">
    <div class="panel-heading">
      <div>
        <span class="section-index">IMRAD SKILL / 论文引言生成</span>
        <h2>
          论文引言生成
          <span class="live-badge done" style="font-family: var(--font-mono);">imrad-introduction-writer</span>
        </h2>
      </div>
      <div style="display: flex; gap: 8px; align-items: center;">
        <button type="button" class="quiet" @click="toggleSkillPreview">
          {{ showSkillPreview ? '隐藏 Skill 规范' : '查看撰写 Skill' }}
        </button>
        <button type="button" class="quiet" @click="$emit('close')">收起</button>
      </div>
    </div>

    <details v-if="showSkillPreview" class="trace-details" open>
      <summary>已加载的 Skill 规范（skills/imrad-introduction-writer/SKILL.md）</summary>
      <pre>{{ skillPreviewText }}</pre>
    </details>

    <div class="intro-controls-box">
      <div class="three-col-row">
        <div>
          <label class="field-label" for="intro-lang"><span>输出语言</span></label>
          <select id="intro-lang" v-model="language" class="select">
            <option value="zh">中文学术引言</option>
            <option value="en">English (IMRaD)</option>
          </select>
        </div>
        <div>
          <label class="field-label" for="intro-venue"><span>目标体裁</span></label>
          <select id="intro-venue" v-model="venueStyle" class="select">
            <option value="journal">标准期刊 / 中文核心</option>
            <option value="conference">顶会论文（含贡献列表）</option>
            <option value="broad">综合顶刊（Nature/Science）</option>
          </select>
        </div>
        <div>
          <label class="field-label" for="intro-cite"><span>引文格式</span></label>
          <select id="intro-cite" v-model="citationStyle" class="select">
            <option value="numeric">数字编号 [1][2]</option>
            <option value="author-year">作者年份 (Author, 2025)</option>
          </select>
        </div>
      </div>

      <div>
        <label class="field-label" for="intro-idea">
          <span>本文研究思路</span>
          <span class="hint">选填 · 留空则依据文献空白凝练</span>
        </label>
        <div class="input-with-btn">
          <input
            id="intro-idea"
            v-model="myStudyIdea"
            class="input"
            type="text"
            placeholder="输入你拟提出的方法或研究目标，用于定制末段“本文研究”…"
          />
          <button
            v-if="running"
            type="button"
            class="quiet is-danger"
            @click="stopGeneration"
          >
            停止生成
          </button>
          <button
            type="button"
            class="primary is-inline"
            :disabled="running || !report?.papers?.length"
            @click="generate"
          >
            <span>{{ running ? '生成中…' : '按当前文献生成引言' }}</span>
            <span>↗</span>
          </button>
        </div>
      </div>
    </div>

    <div
      v-if="statusText"
      style="display: flex; align-items: center; gap: 8px; margin-top: 12px; font-size: 12px; color: #60776a;"
    >
      <span v-if="running" class="spinner"></span>
      <span>{{ statusText }}</span>
    </div>

    <details v-if="thinkingLog" class="trace-details">
      <summary>查看模型思考过程（Reasoning）</summary>
      <pre>{{ thinkingLog }}</pre>
    </details>

    <div v-if="displayBlocks.length" style="margin-top: 14px;">
      <div
        style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; padding-top: 10px; border-top: 1px solid var(--border-subtle);"
      >
        <span style="font-size: 12px; color: #7e9285;">{{ metaLabel }}</span>
        <div style="display: flex; gap: 7px;">
          <button type="button" class="quiet" @click="copyIntro">
            {{ copied ? '已复制 ✓' : '复制引言全文' }}
          </button>
          <button type="button" class="quiet" @click="exportIntroMd">
            导出 Markdown
          </button>
        </div>
      </div>

      <article class="intro-article" :class="{ 'is-en': activeLanguage === 'en' }">
        <template v-for="(block, i) in displayBlocks" :key="i">
          <ul v-if="block.type === 'list'">
            <li v-for="(li, j) in block.items" :key="j">{{ li }}</li>
          </ul>
          <p v-else>{{ block.text }}</p>
        </template>
      </article>

      <div v-if="savedIntro?.references?.length" class="intro-refs">
        <h3>参考文献（与正文引文一一对应）</h3>
        <ol>
          <li v-for="(refLine, i) in savedIntro.references" :key="i">
            <template v-if="splitRefUrl(refLine).url">
              {{ splitRefUrl(refLine).prefix }}
              <a :href="splitRefUrl(refLine).url" target="_blank" rel="noopener noreferrer">
                {{ splitRefUrl(refLine).url }}
              </a>
            </template>
            <template v-else>{{ refLine }}</template>
          </li>
        </ol>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { apiJson, readSSE } from "../api/client";

const props = defineProps({
  open: { type: Boolean, default: false },
  report: { type: Object, default: null },
});

const emit = defineEmits(["close", "intro-saved"]);

const language = ref("zh");
const venueStyle = ref("journal");
const citationStyle = ref("numeric");
const myStudyIdea = ref("");

const running = ref(false);
const statusText = ref("");
const thinkingLog = ref("");
const streamedContent = ref("");
const savedIntro = ref(null);
const copied = ref(false);

const showSkillPreview = ref(false);
const skillPreviewText = ref("加载 Skill 中…");
let controller = null;

watch(
  () => props.report,
  (nextReport) => {
    const intro = nextReport?.introduction || null;
    savedIntro.value = intro;
    streamedContent.value = intro?.content || "";
    thinkingLog.value = "";
    statusText.value = "";
    if (intro) {
      language.value = intro.language || "zh";
      venueStyle.value = intro.venueStyle || "journal";
      citationStyle.value = intro.citationStyle || "numeric";
      myStudyIdea.value = intro.myStudyIdea || "";
    }
  },
  { immediate: true }
);

const activeLanguage = computed(() => savedIntro.value?.language || language.value);

const metaLabel = computed(() => {
  if (running.value) return "正在流式生成中…";
  const intro = savedIntro.value;
  if (!intro) return "";
  const venueMap = { conference: "顶会论文", broad: "综合顶刊", journal: "标准期刊" };
  const langLabel = intro.language === "en" ? "English" : "中文";
  return `体裁：${venueMap[intro.venueStyle] || "标准期刊"} · 语言：${langLabel}${intro.modelUsed ? ` · 模型：${intro.modelUsed}` : ""}`;
});

const displayBlocks = computed(() => {
  const text = String(streamedContent.value || "").replace(/\r\n/g, "\n").trim();
  if (!text) return [];
  const rawBlocks = text.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  return rawBlocks.map((block) => {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    const isList = lines.length > 1 && lines.every((l) => /^([-*•]|\(\d+\)|\d+[.)])\s+/.test(l));
    if (isList) {
      return {
        type: "list",
        items: lines.map((l) => l.replace(/^[-*•]\s+/, "").replace(/\*\*(.+?)\*\*/g, "$1")),
      };
    }
    return {
      type: "paragraph",
      text: block
        .replace(/^#{1,4}\s+/, "")
        .replace(/\*\*(.+?)\*\*/g, "$1")
        .replace(/\n/g, " "),
    };
  });
});

function splitRefUrl(line) {
  const m = String(line || "").match(/(https?:\/\/\S+)$/);
  if (!m) return { prefix: line, url: "" };
  return { prefix: line.slice(0, m.index), url: m[1] };
}

async function toggleSkillPreview() {
  showSkillPreview.value = !showSkillPreview.value;
  if (!showSkillPreview.value) return;
  skillPreviewText.value = "加载 Skill 中…";
  try {
    const data = await apiJson("api/skills/imrad-introduction-writer");
    skillPreviewText.value = data.skill?.content || "Skill 文件为空。";
  } catch (err) {
    skillPreviewText.value = `加载失败：${err.message}`;
  }
}

function stopGeneration() {
  if (controller) controller.abort();
}

async function generate() {
  if (!props.report?.papers?.length) return;
  if (controller) controller.abort();
  controller = new AbortController();

  running.value = true;
  statusText.value = "正在加载 IMRaD 引言撰写 Skill 并启动 Pi Agent…";
  thinkingLog.value = "";
  streamedContent.value = "";
  savedIntro.value = null;

  try {
    await readSSE(
      "api/introduction/generate",
      {
        report: props.report,
        language: language.value,
        venueStyle: venueStyle.value,
        citationStyle: citationStyle.value,
        myStudyIdea: myStudyIdea.value.trim(),
      },
      {
        signal: controller.signal,
        onEvent(ev) {
          if (ev.type === "stage") {
            statusText.value = ev.message;
          } else if (ev.type === "thinking_delta") {
            thinkingLog.value += ev.delta;
          } else if (ev.type === "text_delta") {
            streamedContent.value += ev.delta;
          } else if (ev.type === "done" && ev.introduction) {
            savedIntro.value = ev.introduction;
            streamedContent.value = ev.introduction.content;
            statusText.value = `引言生成完成（已依据 Skill「${ev.introduction.skillName}」并保存至当前记录）。`;
            emit("intro-saved", ev.introduction);
          } else if (ev.type === "error") {
            statusText.value = `生成失败：${ev.message}`;
          }
        },
      }
    );
  } catch (err) {
    statusText.value = err.name === "AbortError" ? "已手动停止引言生成。" : `生成出错：${err.message}`;
  } finally {
    controller = null;
    running.value = false;
  }
}

function buildMarkdown() {
  const intro = savedIntro.value;
  if (!intro?.content) return "";
  const heading = intro.language === "en" ? "# Introduction" : `# 引言：${props.report?.topic || ""}`;
  const refTitle = intro.language === "en" ? "## References" : "## 参考文献";
  return [heading, "", intro.content, "", refTitle, "", ...(intro.references || [])].join("\n");
}

async function copyIntro() {
  const md = buildMarkdown();
  if (!md) return;
  try {
    await navigator.clipboard.writeText(md);
    copied.value = true;
    setTimeout(() => (copied.value = false), 1600);
  } catch {
    alert("浏览器不允许自动写入剪贴板，请直接导出 Markdown。");
  }
}

function exportIntroMd() {
  const md = buildMarkdown();
  if (!md) return;
  const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${(props.report?.topic || "论文引言").replace(/[\\/:*?"<>|]/g, "_")}-引言.md`;
  a.click();
  URL.revokeObjectURL(url);
}
</script>
