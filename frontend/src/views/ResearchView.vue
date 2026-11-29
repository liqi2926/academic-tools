<template>
  <div>
    <!-- Editorial Intro Hero (Reference Style) -->
    <section class="intro">
      <div>
        <div class="eyebrow">LITERATURE AGENT <span>/</span> 学术调研工作台</div>
        <h1>从一个主题，<br />到一条<span>国内外方法时间轴。</span></h1>
        <p>在左侧统一配置调研参数，由本地 Pi Agent 自主规划检索并生成结构化文献时间轴与论文引言。</p>
      </div>
      <div class="intro-note">
        <span>CURRENT TIMELINE</span>
        <strong>
          {{ currentReport?.papers?.length || 0 }} <small>篇文献</small>
        </strong>
        <p>{{ currentReport?.yearSpan || '近年' }} · {{ history.length }} 份记录 · {{ skills.length }} 个 Skill</p>
      </div>
    </section>

    <div class="research-workspace">
      <!-- Left Rail: Consolidated Setup Card + History List -->
      <div class="left-rail">
        <ResearchSetupCard
          :config="config"
          :skills="skills"
          :running="running"
          @start="startResearch"
          @stop="stopResearch"
        />

        <HistoryListCard
          :history="history"
          :selected-id="currentReport?.id || ''"
          @select="selectReport"
          @delete="deleteReport"
          @refresh="() => loadHistory(currentReport?.id)"
        />
      </div>

      <!-- Right Stage: Live Activity + IMRaD Intro + Timeline -->
      <div class="right-stage">
        <AgentActivityPanel
          :visible="activityVisible"
          :running="running"
          :stage="activityStage"
          :status-text="activityStatus"
          :plan="activityPlan"
          :events="activityEvents"
          :stream-log="activityStream"
        />

        <IntroGeneratorPanel
          :open="introOpen"
          :report="currentReport"
          @close="introOpen = false"
          @intro-saved="onIntroSaved"
        />

        <TimelinePanel
          :report="currentReport"
          :intro-open="introOpen"
          @toggle-intro="introOpen = !introOpen"
        />
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from "vue";
import { apiJson, readSSE } from "../api/client";
import ResearchSetupCard from "../components/ResearchSetupCard.vue";
import HistoryListCard from "../components/HistoryListCard.vue";
import AgentActivityPanel from "../components/AgentActivityPanel.vue";
import IntroGeneratorPanel from "../components/IntroGeneratorPanel.vue";
import TimelinePanel from "../components/TimelinePanel.vue";

defineProps({
  config: { type: Object, required: true },
  skills: { type: Array, default: () => [] },
});

const history = ref([]);
const currentReport = ref(null);
const introOpen = ref(false);

// Activity state
const running = ref(false);
const activityVisible = ref(false);
const activityStage = ref("idle");
const activityStatus = ref("等待启动调研");
const activityPlan = ref(null);
const activityEvents = ref([]);
const activityStream = ref("");
let activeController = null;

async function loadHistory(selectId) {
  try {
    const data = await apiJson("api/history");
    if (Array.isArray(data.history)) {
      history.value = data.history;
      const target =
        (selectId && history.value.find((r) => r.id === selectId)) ||
        history.value[0] ||
        null;
      if (target) currentReport.value = target;
    }
  } catch (err) {
    console.error("Failed to load history:", err);
  }
}

function selectReport(report) {
  currentReport.value = report;
}

async function deleteReport(id) {
  if (!window.confirm("确定要删除这条历史调研记录吗？")) return;
  try {
    const data = await apiJson(`api/history/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (Array.isArray(data.history)) {
      history.value = data.history;
      if (currentReport.value?.id === id) {
        currentReport.value = history.value[0] || null;
      }
    }
  } catch (err) {
    alert(`删除失败：${err.message}`);
  }
}

function onIntroSaved(intro) {
  if (!currentReport.value) return;
  currentReport.value = { ...currentReport.value, introduction: intro };
  const idx = history.value.findIndex((r) => r.id === currentReport.value.id);
  if (idx >= 0) {
    history.value[idx] = { ...history.value[idx], introduction: intro };
  }
}

function stopResearch() {
  if (activeController) activeController.abort();
}

async function startResearch(payload) {
  if (activeController) activeController.abort();
  activeController = new AbortController();

  running.value = true;
  activityVisible.value = true;
  activityStage.value = "planning";
  activityStatus.value = "正在启动 Pi Agent…";
  activityPlan.value = null;
  activityEvents.value = [];
  activityStream.value = "";

  try {
    await readSSE("api/research", payload, {
      signal: activeController.signal,
      async onEvent(ev) {
        if (ev.type === "stage") {
          activityStatus.value = ev.message;
          activityStage.value = ev.stage || activityStage.value;
        } else if (ev.type === "plan") {
          activityPlan.value = ev.plan;
        } else if (ev.type === "assistant_delta" || ev.type === "thinking_delta") {
          activityStream.value += ev.delta;
        } else if (ev.type === "log") {
          activityStream.value += `\n[提示] ${ev.message}\n`;
        } else if (ev.type === "tool_start") {
          activityEvents.value.push({
            toolName: ev.toolName,
            label: ev.label,
            summary: "执行中…",
            done: false,
            isError: false,
          });
        } else if (ev.type === "tool_end") {
          const match = activityEvents.value.find((e) => e.toolName === ev.toolName && !e.done);
          if (match) {
            match.done = true;
            match.summary = ev.summary;
            match.isError = Boolean(ev.isError);
          }
        } else if (ev.type === "result" && ev.report) {
          currentReport.value = ev.report;
          await loadHistory(ev.report.id);
        } else if (ev.type === "error") {
          activityStage.value = "error";
          activityStatus.value = `调研中断：${ev.message}`;
          activityEvents.value.push({
            toolName: "error",
            label: ev.message,
            summary: "失败",
            done: true,
            isError: true,
          });
        }
      },
    });
  } catch (err) {
    if (err.name === "AbortError") {
      activityStage.value = "error";
      activityStatus.value = "已手动停止调研。";
    } else {
      activityStage.value = "error";
      activityStatus.value = `调研出错：${err.message}`;
      activityEvents.value.push({
        toolName: "error",
        label: err.message,
        summary: "异常",
        done: true,
        isError: true,
      });
    }
  } finally {
    activeController = null;
    running.value = false;
  }
}

onMounted(() => {
  loadHistory();
});
</script>
