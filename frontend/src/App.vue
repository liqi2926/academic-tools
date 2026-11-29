<template>
  <div class="shell">
    <header class="topbar">
      <div class="brand" @click="navigate('research')">
        <span class="brand-mark">π<span>✦</span></span>
        <div>
          <strong>文献调研时间轴</strong>
          <small>ACADEMIC AGENT WORKBENCH</small>
        </div>
      </div>

      <nav class="topbar-nav" aria-label="主功能导航">
        <button
          type="button"
          class="nav-link"
          :class="{ 'is-active': activeView === 'research' }"
          @click="navigate('research')"
        >
          主题调研与时间轴
        </button>
        <button
          type="button"
          class="nav-link"
          :class="{ 'is-active': activeView === 'document' }"
          @click="navigate('document')"
        >
          论文论据检索
        </button>
        <button
          type="button"
          class="nav-link"
          :class="{ 'is-active': activeView === 'translate' }"
          @click="navigate('translate')"
        >
          学术翻译
        </button>
        <button
          type="button"
          class="nav-link"
          :class="{ 'is-active': activeView === 'settings' }"
          @click="navigate('settings')"
        >
          ⚙ Pi Agent 配置
        </button>
      </nav>

      <div class="top-actions">
        <div
          v-if="providersList.length > 1"
          class="connection"
          :class="{ offline: !health.ok }"
          :title="connectionTitle"
        >
          <span class="dot"></span>
          <select
            class="connection-select"
            aria-label="快速切换当前 Pi Agent 供应商"
            :value="config.activeProviderId"
            :disabled="switchingProvider"
            @change="onQuickSwitchProvider($event.target.value)"
          >
            <option
              v-for="prov in providersList"
              :key="prov.id"
              :value="prov.id"
            >
              {{ prov.name }} · {{ prov.modelId }}
            </option>
          </select>
        </div>
        <div
          v-else
          class="connection is-clickable"
          :class="{ offline: !isProviderReady }"
          :title="connectionTitle"
          @click="navigate('settings')"
        >
          <span class="dot"></span>
          <span class="connection-label">{{ connectionLabel }}</span>
        </div>
      </div>
    </header>

    <main
      class="main-container"
      :class="{ 'is-narrow': activeView === 'settings' || activeView === 'document' }"
    >
      <KeepAlive>
        <ResearchView
          v-if="activeView === 'research'"
          :config="config"
          :skills="skills"
          @open-settings="navigate('settings')"
        />
        <DocumentView
          v-else-if="activeView === 'document'"
          :config="config"
        />
        <TranslateView
          v-else-if="activeView === 'translate'"
          :config="config"
        />
        <SettingsView
          v-else
          :config="config"
          :health="health"
          :skills="skills"
          @config-updated="onConfigUpdated"
          @skills-updated="loadSkills"
          @back="navigate('research')"
        />
      </KeepAlive>
    </main>

    <footer class="app-footer">
      <span>文献调研时间轴 <span class="footer-divider">/</span> Vue + Flask · Pi Agent 工作台</span>
      <span>检索结果与引文均来自学术源，使用前请结合原始文献人工复核</span>
    </footer>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from "vue";
import { apiJson } from "./api/client";
import ResearchView from "./views/ResearchView.vue";
import DocumentView from "./views/DocumentView.vue";
import TranslateView from "./views/TranslateView.vue";
import SettingsView from "./views/SettingsView.vue";

const activeView = ref("research");
const config = ref({
  providerName: "ollama",
  baseUrl: "http://127.0.0.1:11434/v1",
  modelId: "qwen3:8b",
  apiKey: "ollama",
  contextWindow: 32768,
  maxTokens: 4096,
  temperature: 0.2,
  activeProviderId: "",
  activeProviderName: "",
  providers: [],
});
const switchingProvider = ref(false);
const health = ref({
  ok: false,
  piInstalled: false,
  piVersion: "",
  piHome: "",
  skillsCount: 0,
  backend: "flask",
});
const skills = ref([]);

const providersList = computed(() =>
  Array.isArray(config.value.providers) ? config.value.providers : []
);

const connectionLabel = computed(() => {
  if (!health.value.ok) return "服务连接检查中";
  if (!config.value.baseUrl || !config.value.modelId) return "未配置供应商";
  if (config.value.activeProviderName) {
    return `${config.value.activeProviderName} · ${config.value.modelId}`;
  }
  let host = config.value.baseUrl || "";
  try {
    host = new URL(config.value.baseUrl).host;
  } catch {
    // keep raw
  }
  return `${config.value.modelId} @ ${host}`;
});

const isProviderReady = computed(
  () => Boolean(health.value.ok && config.value.baseUrl && config.value.modelId)
);

const connectionTitle = computed(() => {
  if (!health.value.ok) return "正在检测 Flask 后端与 Pi Agent 运行状态";
  if (!config.value.baseUrl || !config.value.modelId) return "尚未配置模型供应商，点击前往添加";
  const pname = config.value.activeProviderName || config.value.providerName || "默认";
  return `Flask 后端正常 · Pi CLI ${health.value.piVersion} · 当前供应商：${pname} (${config.value.modelId})`;
});

function syncViewFromHash() {
  const hash = window.location.hash.replace(/^#\/?/, "");
  if (hash === "document" || hash === "translate" || hash === "settings" || hash === "research") {
    activeView.value = hash;
  }
}

function navigate(view) {
  activeView.value = view;
  window.location.hash = view === "research" ? "" : `#/${view}`;
}

async function loadHealth() {
  try {
    const data = await apiJson("api/health");
    health.value = data;
  } catch {
    health.value = { ...health.value, ok: false };
  }
}

async function loadConfig() {
  try {
    const data = await apiJson("api/config");
    if (data.config) config.value = data.config;
  } catch (err) {
    console.error("Failed to load config:", err);
  }
}

async function loadSkills() {
  try {
    const data = await apiJson("api/skills");
    if (Array.isArray(data.skills)) {
      skills.value = data.skills;
      health.value = { ...health.value, skillsCount: data.skills.length };
    }
  } catch (err) {
    console.error("Failed to load skills:", err);
  }
}

function onConfigUpdated(nextCfg) {
  if (nextCfg) config.value = nextCfg;
}

async function onQuickSwitchProvider(providerId) {
  if (!providerId || providerId === config.value.activeProviderId) return;
  switchingProvider.value = true;
  try {
    const data = await apiJson(`api/config/providers/${encodeURIComponent(providerId)}/activate`, {
      method: "POST",
    });
    if (data.config) config.value = data.config;
  } catch (err) {
    console.error("Failed to switch provider:", err);
  } finally {
    switchingProvider.value = false;
  }
}

onMounted(() => {
  syncViewFromHash();
  window.addEventListener("hashchange", syncViewFromHash);
  loadHealth();
  loadConfig();
  loadSkills();
});
</script>
