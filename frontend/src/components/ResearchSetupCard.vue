<template>
  <aside class="panel setup-card">
    <div class="panel-heading">
      <div>
        <span class="section-index">01 / SETUP</span>
        <h2>调研参数配置</h2>
      </div>
      <button type="button" class="quiet" :disabled="running" @click="resetForm">
        重置参数
      </button>
    </div>

    <form class="setup-form" @submit.prevent="onSubmit">
      <!-- 1. Research Topic -->
      <label class="field-label" for="topic-input">
        <span>研究主题 <em>*</em></span>
        <span class="hint">必填</span>
      </label>
      <input
        id="topic-input"
        v-model="form.topic"
        class="input"
        type="text"
        maxlength="200"
        required
        placeholder="例如：大模型文本摘要、多模态RAG、低空无人机路径规划…"
      />
      <div class="chip-row" aria-label="推荐研究主题">
        <button
          v-for="preset in topicPresets"
          :key="preset.value"
          type="button"
          class="chip"
          :class="{ 'is-selected': form.topic === preset.value }"
          @click="form.topic = preset.value"
        >
          {{ preset.label }}
        </button>
      </div>

      <div class="form-group-divider"></div>

      <!-- 2. Paper Count -->
      <label class="field-label" for="count-input">
        <span>目标文献数量</span>
        <span class="hint">3–30 篇</span>
      </label>
      <div class="count-slider-row">
        <input
          v-model.number="sliderCount"
          type="range"
          min="5"
          max="30"
          step="1"
          aria-label="目标文献数量滑块"
        />
        <div class="count-num-box">
          <input
            id="count-input"
            v-model.number="form.targetCount"
            type="number"
            min="3"
            max="30"
          />
          <span>篇</span>
        </div>
      </div>
      <div class="chip-row" aria-label="快捷文献篇数">
        <button
          v-for="cnt in countPresets"
          :key="cnt"
          type="button"
          class="chip"
          :class="{ 'is-selected': Number(form.targetCount) === cnt }"
          @click="form.targetCount = cnt"
        >
          {{ cnt }} 篇
        </button>
      </div>

      <div class="form-group-divider"></div>

      <!-- 3. Search Filters (Consolidated in one card) -->
      <div class="two-col-row">
        <div>
          <label class="field-label" for="year-from-select">
            <span>起始年份</span>
          </label>
          <select id="year-from-select" v-model.number="form.yearFrom" class="select">
            <option :value="2020">2020 年起</option>
            <option :value="2022">2022 年起</option>
            <option :value="2024">2024 年起</option>
            <option :value="2025">2025 年起</option>
          </select>
        </div>

        <div>
          <label class="field-label" for="region-focus-select">
            <span>国内外侧重</span>
          </label>
          <select id="region-focus-select" v-model="form.regionFocus" class="select">
            <option value="both">国内外均衡</option>
            <option value="domestic">侧重国内现状</option>
            <option value="international">侧重国外前沿</option>
          </select>
        </div>
      </div>

      <label class="field-label" for="quality-mode-select">
        <span>文献质量策略</span>
        <span class="hint">OpenAlex · 顶会/核心重排</span>
      </label>
      <select id="quality-mode-select" v-model="form.qualityMode" class="select">
        <option value="high">高质量优先（顶会 / 核心 + 高被引）</option>
        <option value="strict">仅顶会与核心期刊</option>
        <option value="broad">广泛收录（含最新预印本）</option>
      </select>

      <!-- Optional custom project skills selector -->
      <template v-if="customSkills.length > 0">
        <label class="field-label">
          <span>附加自定义 Skill</span>
          <span class="hint">选填 · 可多选</span>
        </label>
        <div class="chip-row">
          <button
            v-for="skill in customSkills"
            :key="skill.name"
            type="button"
            class="chip"
            :class="{ 'is-selected': form.extraSkills.includes(skill.name) }"
            :title="skill.description || skill.name"
            @click="toggleExtraSkill(skill.name)"
          >
            {{ form.extraSkills.includes(skill.name) ? '✓ ' : '＋ ' }}{{ skill.name }}
          </button>
        </div>
      </template>

      <!-- 4. Consolidated Config Summary Box -->
      <div class="settings-box">
        <div class="row">
          <span>检索规模</span>
          <strong>{{ clampedCount }} 篇 · {{ form.yearFrom }} 年起</strong>
        </div>
        <div class="row">
          <span>筛选口径</span>
          <strong>{{ regionLabel }} · {{ qualityLabel }}</strong>
        </div>
        <div class="row">
          <span>Pi 模型</span>
          <strong>{{ activeModelLabel }}</strong>
        </div>
        <div class="row">
          <span>生效 Skill</span>
          <strong>literature-research{{ form.extraSkills.length ? ` +${form.extraSkills.length}` : '' }}</strong>
        </div>
      </div>

      <div class="action-stack">
        <button type="submit" class="primary" :disabled="running || !form.topic.trim()">
          <span>{{ running ? 'Pi Agent 调研中…' : '启动 Pi Agent 调研' }}</span>
          <span>{{ running ? '⋯' : '↗' }}</span>
        </button>
        <button
          v-if="running"
          type="button"
          class="quiet is-danger"
          style="width: 100%; padding: 9px;"
          @click="$emit('stop')"
        >
          停止当前调研
        </button>
      </div>
    </form>

    <div class="setup-foot">
      <span class="spark">✧</span>
      由项目本地 Pi Agent CLI 驱动，自动调用 OpenAlex、arXiv 与 Crossref 检索真实学术文献。
    </div>
  </aside>
</template>

<script setup>
import { computed, reactive } from "vue";

const props = defineProps({
  config: { type: Object, required: true },
  skills: { type: Array, default: () => [] },
  running: { type: Boolean, default: false },
});

const emit = defineEmits(["start", "stop"]);

const topicPresets = [
  { label: "大模型文本摘要", value: "大模型文本摘要" },
  { label: "多模态 RAG", value: "多模态检索增强生成 Multimodal RAG" },
  { label: "具身智能 VLA", value: "具身智能视觉语言动作模型 VLA" },
  { label: "联邦学习隐私保护", value: "联邦学习隐私保护" },
];

const countPresets = [8, 10, 15, 20];

const form = reactive({
  topic: "",
  targetCount: 10,
  yearFrom: 2022,
  regionFocus: "both",
  qualityMode: "high",
  extraSkills: [],
});

const clampedCount = computed(() =>
  Math.min(Math.max(Number(form.targetCount) || 10, 3), 30)
);

const sliderCount = computed({
  get: () => Math.min(Math.max(Number(form.targetCount) || 10, 5), 30),
  set: (val) => {
    form.targetCount = Number(val);
  },
});

const customSkills = computed(() =>
  (props.skills || []).filter((s) => !s.isCore)
);

const regionLabel = computed(() => {
  if (form.regionFocus === "domestic") return "侧重国内";
  if (form.regionFocus === "international") return "侧重国外";
  return "国内外均衡";
});

const activeModelLabel = computed(() => {
  const model = props.config?.modelId || "未配置";
  const pname = props.config?.activeProviderName;
  return pname ? `${pname} · ${model}` : model;
});

const qualityLabel = computed(() => {
  if (form.qualityMode === "strict") return "仅顶会核心";
  if (form.qualityMode === "broad") return "广泛收录";
  return "高质量优先";
});

function toggleExtraSkill(name) {
  const idx = form.extraSkills.indexOf(name);
  if (idx >= 0) form.extraSkills.splice(idx, 1);
  else form.extraSkills.push(name);
}

function resetForm() {
  form.topic = "";
  form.targetCount = 10;
  form.yearFrom = 2022;
  form.regionFocus = "both";
  form.qualityMode = "high";
  form.extraSkills = [];
}

function onSubmit() {
  const topic = form.topic.trim();
  if (!topic) return;
  emit("start", {
    topic,
    targetCount: clampedCount.value,
    yearFrom: Number(form.yearFrom) || 2022,
    regionFocus: form.regionFocus,
    qualityMode: form.qualityMode,
    extraSkills: [...form.extraSkills],
  });
}
</script>
