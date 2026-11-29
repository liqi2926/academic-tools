<template>
  <section v-if="report" class="panel timeline-panel">
    <header class="timeline-head">
      <div class="timeline-head-title">
        <span class="section-index">{{ kickerText }}</span>
        <h2>{{ report.title || `${report.topic}：国内外研究方法时间轴` }}</h2>
        <p>{{ report.subtitle || '每篇聚焦三件事：作者与领域、方法类型、研究方法（一句话直白说明用什么创新方法解决什么问题）。' }}</p>
      </div>

      <div class="timeline-actions">
        <button
          type="button"
          class="quiet is-accent"
          title="按 IMRaD 引言撰写 Skill 将当前文献整理为论文引言"
          @click="$emit('toggle-intro')"
        >
          ✦ {{ introOpen ? '收起引言' : '生成引言' }}
        </button>
        <button type="button" class="quiet" @click="exportStandaloneHtml">
          导出独立 HTML
        </button>
        <button type="button" class="quiet" @click="exportMarkdown">
          导出 Markdown
        </button>
        <button type="button" class="quiet" @click="exportJson">
          JSON
        </button>
      </div>
    </header>

    <!-- Search Plan Recap -->
    <details
      v-if="report.searchPlan && (report.searchPlan.keywordsZh?.length || report.searchPlan.keywordsEn?.length)"
      class="guide-details"
    >
      <summary>本次调研的关键词与搜索范围规划</summary>
      <p v-if="report.searchPlan.scopeSummary">搜索范围：{{ report.searchPlan.scopeSummary }}</p>
      <div v-if="report.searchPlan.keywordsZh?.length" class="plan-tags-row" style="margin-top: 8px;">
        <span style="color: #7c9082; font-weight: 600;">中文关键词：</span>
        <span v-for="k in report.searchPlan.keywordsZh" :key="`rzh-${k}`" class="kw-badge">{{ k }}</span>
      </div>
      <div v-if="report.searchPlan.keywordsEn?.length" class="plan-tags-row">
        <span style="color: #7c9082; font-weight: 600;">英文关键词：</span>
        <span v-for="k in report.searchPlan.keywordsEn" :key="`ren-${k}`" class="kw-badge">{{ k }}</span>
      </div>
    </details>

    <!-- Filter Bar -->
    <div class="timeline-filters">
      <label class="filter-inline">
        <span>地区</span>
        <select v-model="regionFilter" class="select">
          <option value="">全部地区</option>
          <option value="国内">国内</option>
          <option value="国外">国外</option>
        </select>
      </label>

      <label class="filter-inline">
        <span>方法类型</span>
        <select v-model="categoryFilter" class="select">
          <option value="">全部类型</option>
          <option v-for="t in typeList" :key="t" :value="t">{{ t }}</option>
        </select>
      </label>

      <div class="filter-search">
        <input
          v-model="keywordFilter"
          type="search"
          class="input"
          placeholder="筛选作者、领域或研究方法…"
        />
      </div>

      <span class="filter-count">
        显示 {{ filteredPapers.length }} / {{ (report.papers || []).length }} 篇
        （国内 {{ domesticCount }} · 国外 {{ intlCount }}）
      </span>
    </div>

    <!-- Classification Guide -->
    <details v-if="report.classificationGuide?.paragraphs?.length" class="guide-details">
      <summary>{{ report.classificationGuide.summaryTitle || '分类口径说明' }}</summary>
      <p v-for="(para, idx) in report.classificationGuide.paragraphs" :key="idx">{{ para }}</p>
    </details>

    <!-- Interactive Method Type Legend -->
    <div v-if="typeList.length" class="legend-bar" role="group" aria-label="方法类型图例">
      <span class="legend-label">方法类型图例</span>
      <button
        v-for="t in typeList"
        :key="t"
        type="button"
        class="type-tag"
        :class="{ 'is-active': categoryFilter === t }"
        :style="{ '--type-color': `var(${typeColorMap.get(t)})` }"
        @click="categoryFilter = categoryFilter === t ? '' : t"
      >
        {{ t }}
      </button>
    </div>

    <!-- Chronological Timeline Axis -->
    <ol v-if="groupedMonths.length" class="axis-list">
      <li v-for="group in groupedMonths" :key="group.date" class="axis-month">
        <time class="axis-time" :datetime="group.date.replace('.', '-')">{{ group.date }}</time>
        <div class="axis-entries">
          <article v-for="p in group.papers" :key="p.id" class="paper-card">
            <div class="paper-head">
              <h3 class="paper-title">{{ p.name }}</h3>
              <div class="paper-badges">
                <span v-if="p.venueTier" class="pill pill-tier">{{ p.venueTier }}</span>
                <span v-if="typeof p.citedByCount === 'number' && p.citedByCount > 0" class="pill pill-cite">
                  被引 {{ p.citedByCount }}
                </span>
                <span
                  class="pill"
                  :class="p.region === '国内' ? 'pill-domestic' : 'pill-intl'"
                >
                  {{ p.region }}
                </span>
              </div>
            </div>

            <p class="paper-meta">
              {{ [p.authors, p.domain || p.task].filter(Boolean).join('　·　') }}
            </p>

            <div v-if="p.methodTypes?.length" class="paper-tags">
              <span
                v-for="t in p.methodTypes"
                :key="t"
                class="type-tag"
                :style="{ '--type-color': `var(${typeColorMap.get(t) || '--viz-series-1'})` }"
              >
                {{ t }}
              </span>
            </div>

            <p v-if="p.method || p.description" class="paper-method">
              <strong>研究方法：</strong>{{ p.method || p.description }}
            </p>

            <details class="paper-basis">
              <summary>
                分类依据与论文来源 · P{{ p.id }}{{ p.venue ? ` · ${p.venue}` : '' }}
              </summary>
              <p v-if="p.reason">{{ p.reason }}</p>
              <a
                v-if="p.url"
                :href="p.url"
                target="_blank"
                rel="noopener noreferrer"
              >
                查看原文 ↗
              </a>
            </details>
          </article>
        </div>
      </li>
    </ol>

    <p v-else class="field-help" style="text-align: center; padding: 28px 0;">
      没有符合当前筛选条件的文献，可切换地区、方法类型或清空关键词。
    </p>

    <footer class="timeline-foot">
      <p>
        <strong>研究趋势与国内外对比小结：</strong>
        {{ report.footerSynthesis || '' }}
      </p>
      <p class="footnote">
        {{ report.footnote || '日期优先取正式发表月；预印本取首发月。国内外按署名机构所在地划分。' }}
        <template v-if="report.modelUsed">　·　整理模型：{{ report.modelUsed }}</template>
      </p>
    </footer>
  </section>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { apiUrl } from "../api/client";

const SERIES_VARS = [
  "--viz-series-1",
  "--viz-series-2",
  "--viz-series-3",
  "--viz-series-4",
  "--viz-series-5",
  "--viz-series-6",
];

const props = defineProps({
  report: { type: Object, default: null },
  introOpen: { type: Boolean, default: false },
});

defineEmits(["toggle-intro"]);

const regionFilter = ref("");
const categoryFilter = ref("");
const keywordFilter = ref("");

watch(
  () => props.report?.id,
  () => {
    regionFilter.value = "";
    categoryFilter.value = "";
    keywordFilter.value = "";
  }
);

const typeColorMap = computed(() => {
  const map = new Map();
  const r = props.report;
  if (!r) return map;
  (r.methodTypes || []).forEach((m, idx) => {
    const name = typeof m === "string" ? m : m?.name;
    const colorVar = (typeof m === "object" && m?.colorVar) || SERIES_VARS[idx % SERIES_VARS.length];
    if (name) map.set(name, colorVar);
  });
  for (const p of r.papers || []) {
    for (const t of p.methodTypes || []) {
      if (t && !map.has(t)) {
        map.set(t, SERIES_VARS[map.size % SERIES_VARS.length]);
      }
    }
  }
  return map;
});

const typeList = computed(() => [...typeColorMap.value.keys()]);

const kickerText = computed(() => {
  const r = props.report;
  if (!r) return "";
  const total = (r.papers || []).length;
  return `04 / TIMELINE · ${r.yearSpan || "近年"} · ${total} 篇${r.isDemo ? " · 示例模板" : ""}`;
});

const filteredPapers = computed(() => {
  const all = props.report?.papers || [];
  const kw = keywordFilter.value.trim().toLowerCase();
  return all.filter((p) => {
    if (regionFilter.value && p.region !== regionFilter.value) return false;
    if (categoryFilter.value && !(p.methodTypes || []).includes(categoryFilter.value)) return false;
    if (kw) {
      const hay = [p.name, p.authors, p.domain, p.task, p.method, p.reason, p.venue]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });
});

const domesticCount = computed(() => filteredPapers.value.filter((p) => p.region === "国内").length);
const intlCount = computed(() => filteredPapers.value.filter((p) => p.region === "国外").length);

const groupedMonths = computed(() => {
  const groups = [];
  let current = null;
  for (const p of filteredPapers.value) {
    const date = p.date || "未知时间";
    if (!current || current.date !== date) {
      current = { date, papers: [] };
      groups.push(current);
    }
    current.papers.push(p);
  }
  return groups;
});

async function exportStandaloneHtml() {
  if (!props.report) return;
  try {
    const resp = await fetch(apiUrl("api/export/html"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ report: props.report }),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const blob = await resp.blob();
    downloadBlob(blob, `${safeFileName(props.report.topic)}-时间轴.html`);
  } catch (err) {
    alert(`导出 HTML 失败：${err.message}`);
  }
}

function exportMarkdown() {
  const r = props.report;
  if (!r) return;
  const lines = [
    `# ${r.title}`,
    "",
    `> 调研主题：${r.topic} | 时间跨度：${r.yearSpan} | 文献数：${(r.papers || []).length} 篇`,
    "",
    "| 时间 | 地区 | 论文/方法 | 期刊/会议（等级） | 作者 | 领域 | 方法类型 | 研究方法 | 原文链接 |",
    "|---|---|---|---|---|---|---|---|---|",
  ];
  const clean = (s) => String(s || "").replace(/\|/g, "／").replace(/\r?\n/g, " ");
  for (const p of r.papers || []) {
    const venueCol = [p.venue, p.venueTier ? `[${p.venueTier}]` : "", p.citedByCount ? `被引${p.citedByCount}` : ""]
      .filter(Boolean)
      .join(" ");
    lines.push(
      `| ${clean(p.date)} | ${clean(p.region)} | ${clean(p.name)} | ${clean(venueCol || "-")} | ${clean(p.authors)} | ${clean(p.domain || p.task)} | ${clean((p.methodTypes || []).join("、"))} | ${clean(p.method || p.description)} | ${p.url ? `[链接](${p.url})` : "-"} |`
    );
  }
  lines.push("", `**趋势小结**：${r.footerSynthesis || ""}`);
  downloadBlob(new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" }), `${safeFileName(r.topic)}-时间轴.md`);
}

function exportJson() {
  if (!props.report) return;
  downloadBlob(
    new Blob([JSON.stringify(props.report, null, 2)], { type: "application/json;charset=utf-8" }),
    `${safeFileName(props.report.topic)}.json`
  );
}

function safeFileName(text) {
  return String(text || "文献时间轴").replace(/[\\/:*?"<>|]/g, "_").slice(0, 48);
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
</script>
