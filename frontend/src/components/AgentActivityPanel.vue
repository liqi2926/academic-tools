<template>
  <section v-if="visible" class="panel activity-card">
    <div class="panel-heading">
      <div>
        <span class="section-index">03 / LIVE ACTIVITY</span>
        <h2>
          执行过程
          <span class="live-badge" :class="badgeClass">{{ badgeText }}</span>
        </h2>
      </div>
      <button type="button" class="quiet" @click="collapsed = !collapsed">
        {{ collapsed ? '展开过程' : '收起过程' }}
      </button>
    </div>

    <div class="progress-card">
      <div class="progress-top">
        <div style="display: flex; align-items: center; gap: 10px; min-width: 0;">
          <span v-if="running" class="spinner"></span>
          <div style="min-width: 0;">
            <span>当前阶段</span>
            <strong>{{ statusText }}</strong>
          </div>
        </div>
        <div class="progress-right">
          <strong>{{ progressPercent }}%</strong>
          <span>PROGRESS</span>
        </div>
      </div>

      <div class="track">
        <div :style="{ width: `${progressPercent}%` }"></div>
      </div>

      <div class="stepper-row">
        <div
          v-for="(step, idx) in steps"
          :key="step.key"
          class="step-pill"
          :class="stepClass(idx)"
        >
          <span class="step-num">{{ stepDone(idx) ? '✓' : idx + 1 }}</span>
          <span>{{ step.label }}</span>
        </div>
      </div>
    </div>

    <template v-if="!collapsed">
      <!-- Planned Keywords & Scope -->
      <div v-if="plan" class="plan-box">
        <div class="plan-box-title">Pi Agent 检索规划</div>
        <p v-if="plan.scopeSummary" class="plan-scope">{{ plan.scopeSummary }}</p>
        <div v-if="plan.keywordsZh?.length" class="plan-tags-row">
          <span style="color: #7c9082; font-weight: 600;">中文关键词：</span>
          <span v-for="k in plan.keywordsZh" :key="`zh-${k}`" class="kw-badge">{{ k }}</span>
        </div>
        <div v-if="plan.keywordsEn?.length" class="plan-tags-row">
          <span style="color: #7c9082; font-weight: 600;">英文关键词：</span>
          <span v-for="k in plan.keywordsEn" :key="`en-${k}`" class="kw-badge">{{ k }}</span>
        </div>
        <div v-if="plan.subDirections?.length" class="plan-tags-row">
          <span style="color: #7c9082; font-weight: 600;">子方向：</span>
          <span v-for="d in plan.subDirections" :key="`dir-${d}`" class="kw-badge">{{ d }}</span>
        </div>
      </div>

      <!-- Tool Call Events Feed -->
      <div v-if="events.length" class="event-feed">
        <div
          v-for="(ev, idx) in events"
          :key="idx"
          class="event-row"
          :class="{ 'is-error': ev.isError }"
        >
          <span class="event-dot"></span>
          <div class="event-title">
            <span v-if="ev.toolName" class="event-tool-tag">{{ ev.toolName }}</span>
            <span>{{ ev.label }}</span>
          </div>
          <span class="event-summary" :style="ev.isError ? { color: 'var(--danger)' } : null">
            {{ ev.summary }}
          </span>
        </div>
      </div>

      <!-- Raw Stream Output -->
      <details v-if="streamLog" class="trace-details">
        <summary>查看 Pi Agent 实时输出流</summary>
        <pre>{{ streamLog }}</pre>
      </details>
    </template>
  </section>
</template>

<script setup>
import { computed, ref } from "vue";

const props = defineProps({
  visible: { type: Boolean, default: false },
  running: { type: Boolean, default: false },
  stage: { type: String, default: "idle" },
  statusText: { type: String, default: "等待启动调研" },
  plan: { type: Object, default: null },
  events: { type: Array, default: () => [] },
  streamLog: { type: String, default: "" },
});

const collapsed = ref(false);

const steps = [
  { key: "planning", label: "整理关键词与搜索范围" },
  { key: "searching", label: "学术数据库检索国内外文献" },
  { key: "synthesizing", label: "提炼结构化内容并填入时间轴" },
];

const stageOrder = ["planning", "searching", "synthesizing"];

const currentIndex = computed(() => stageOrder.indexOf(props.stage));

function stepDone(idx) {
  if (props.stage === "done") return true;
  return currentIndex.value > idx;
}

function stepClass(idx) {
  if (stepDone(idx)) return "is-done";
  if (currentIndex.value === idx) return "is-active";
  return "";
}

const progressPercent = computed(() => {
  if (props.stage === "done") return 100;
  if (props.stage === "synthesizing") return 84;
  if (props.stage === "searching") {
    const searchCount = props.events.filter((e) => e.toolName === "academic_search").length;
    return Math.min(35 + searchCount * 12, 76);
  }
  if (props.stage === "planning") return 18;
  return 0;
});

const badgeClass = computed(() => {
  if (props.running) return "running";
  if (props.stage === "done") return "done";
  if (props.stage === "error") return "error";
  return "";
});

const badgeText = computed(() => {
  if (props.running) return "执行中";
  if (props.stage === "done") return "已完成";
  if (props.stage === "error") return "已中断";
  return "等待任务";
});
</script>
