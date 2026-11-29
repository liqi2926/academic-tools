<template>
  <div>
    <!-- Settings Hero Header -->
    <section class="intro">
      <div>
        <div class="eyebrow">AGENT CONFIGURATION <span>/</span> 多供应商与技能</div>
        <h1>Pi Agent <span>配置中心</span></h1>
        <p>支持保存多个模型供应商配置（本地 Ollama、DeepSeek、硅基流动、阿里百炼、OpenAI 等）并随时一键切换或删除，同时管理项目专用 Skill。</p>
      </div>
      <div style="display: flex; align-items: center; gap: 10px;">
        <button type="button" class="nav-link" @click="$emit('back')">← 返回调研工作台</button>
      </div>
    </section>

    <!-- 01 / Multi-Provider Management -->
    <section class="panel providers-section">
      <div class="panel-heading">
        <div>
          <span class="section-index">01 / PROVIDERS &amp; MODELS</span>
          <h2>模型供应商配置管理</h2>
        </div>
        <div style="display: flex; gap: 8px; align-items: center;">
          <button type="button" class="quiet is-accent" @click="startCreateMode">
            ＋ 新增供应商
          </button>
        </div>
      </div>

      <p class="field-help" style="margin-top: 8px;">
        下方为已保存的全部供应商配置，点击卡片可编辑参数，卡片上可直接「启用」或「删除」，顶部状态栏亦可随时切换。
      </p>

      <div class="providers-layout">
        <!-- Left: Saved Provider Profiles -->
        <div class="providers-list">
          <div
            v-for="prov in providers"
            :key="prov.id"
            class="provider-card"
            :class="{ 'is-editing': !creating && selectedId === prov.id }"
            role="button"
            tabindex="0"
            @click="selectProvider(prov)"
            @keydown.enter.prevent="selectProvider(prov)"
          >
            <div class="provider-card-top">
              <span class="provider-card-name" :title="prov.name">{{ prov.name }}</span>
              <span
                v-if="prov.id === activeProviderId"
                class="provider-badge-active"
              >
                当前启用
              </span>
              <span v-else class="provider-badge-idle">已保存</span>
            </div>

            <div class="provider-card-model" :title="prov.modelId">
              {{ prov.modelId }}
            </div>

            <div class="provider-card-bottom">
              <span class="provider-card-host" :title="prov.baseUrl">
                {{ formatHost(prov.baseUrl) }}
              </span>

              <div class="provider-card-actions" @click.stop>
                <template v-if="confirmDeleteId === prov.id">
                  <button
                    type="button"
                    class="quiet is-danger provider-activate-btn"
                    :disabled="deletingId === prov.id"
                    @click="confirmRemoveProvider(prov)"
                  >
                    {{ deletingId === prov.id ? '删除中…' : '确认删除' }}
                  </button>
                  <button
                    type="button"
                    class="quiet provider-activate-btn"
                    :disabled="deletingId === prov.id"
                    @click="confirmDeleteId = ''"
                  >
                    取消
                  </button>
                </template>
                <template v-else>
                  <button
                    v-if="prov.id !== activeProviderId"
                    type="button"
                    class="quiet is-accent provider-activate-btn"
                    :disabled="activatingId === prov.id || Boolean(deletingId)"
                    @click="activateProvider(prov)"
                  >
                    {{ activatingId === prov.id ? '切换中…' : '启用' }}
                  </button>
                  <button
                    type="button"
                    class="quiet is-danger provider-activate-btn"
                    :disabled="Boolean(deletingId)"
                    @click="requestRemoveProvider(prov)"
                  >
                    删除
                  </button>
                </template>
              </div>
            </div>
          </div>

          <div v-if="!providers.length" class="provider-empty-card">
            <strong>暂无已保存的供应商</strong>
            <p class="field-help" style="margin-top: 4px;">
              请在右侧（手机端在下方）填写供应商信息并保存，保存后即可用于全部调研与翻译任务。
            </p>
          </div>
        </div>

        <!-- Right: Provider Editor / Creator -->
        <div class="provider-editor-box">
          <div class="skill-editor-head">
            <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
              <h3>{{ creating ? '新增模型供应商' : `编辑供应商：${selectedProvider?.name || ''}` }}</h3>
              <span
                v-if="!creating && selectedProvider && selectedProvider.id === activeProviderId"
                class="provider-badge-active"
              >
                当前启用
              </span>
              <span v-else-if="creating" class="skill-badge-custom">新建配置</span>
            </div>
            <span v-if="!creating && selectedProvider" class="skill-path-chip">
              ID: {{ selectedProvider.id }}
            </span>
          </div>

          <div class="chip-row" style="margin-top: 14px;">
            <span style="font-size: 11.5px; color: var(--ink-soft); align-self: center;">快速填充模板：</span>
            <button
              v-for="preset in PROVIDER_PRESETS"
              :key="preset.label"
              type="button"
              class="chip"
              @click="applyPreset(preset)"
            >
              {{ preset.label }}
            </button>
          </div>

          <form style="margin-top: 16px;" @submit.prevent="submitForm">
            <label class="field-label" for="cfg-provider-name">
              <span>供应商名称 <em>*</em></span>
              <span class="hint">便于区分不同平台或机器</span>
            </label>
            <input
              id="cfg-provider-name"
              v-model="form.name"
              class="input"
              type="text"
              required
              maxlength="60"
              placeholder="例如：DeepSeek 官方、实验室 Ollama、阿里百炼"
            />

            <label class="field-label" for="cfg-base-url">
              <span>OpenAI 兼容接口地址 <em>*</em></span>
              <span class="hint">支持自动补全 /v1，保留 /v3、/v4 等版本路径</span>
            </label>
            <div class="input-with-btn">
              <input
                id="cfg-base-url"
                v-model="form.baseUrl"
                class="input"
                type="text"
                required
                placeholder="例如：https://api.deepseek.com/v1 或 http://192.168.1.100:11434"
              />
              <button type="button" class="quiet" :disabled="fetchingModels" @click="fetchModels">
                {{ fetchingModels ? '拉取中…' : '拉取模型列表' }}
              </button>
            </div>
            <p class="field-help">支持 Ollama、vLLM、LM Studio、DeepSeek、硅基流动、阿里百炼、智谱、OpenRouter、OpenAI 等端点。</p>

            <label class="field-label" for="cfg-model-id">
              <span>模型名称（Model ID）<em>*</em></span>
              <span class="hint">推荐支持工具调用（Function Calling）的模型</span>
            </label>
            <input
              id="cfg-model-id"
              v-model="form.modelId"
              class="input"
              type="text"
              required
              placeholder="例如：deepseek-chat、qwen-plus、qwen3:8b"
            />

            <div v-if="discoveredModels.length" style="margin-top: 8px;">
              <span style="font-size: 11px; color: var(--ink-soft);">已发现可用模型（点击选用）：</span>
              <div class="chip-row">
                <button
                  v-for="m in discoveredModels"
                  :key="m.id"
                  type="button"
                  class="chip"
                  :class="{ 'is-selected': form.modelId.trim() === m.id }"
                  @click="form.modelId = m.id"
                >
                  {{ m.size ? `${m.id} (${m.size})` : m.id }}
                </button>
              </div>
            </div>

            <label class="field-label" for="cfg-api-key">
              <span>API Key</span>
              <span class="hint">选填 · 本地 Ollama 留空自动填 ollama</span>
            </label>
            <div class="input-with-btn is-keep-inline">
              <input
                id="cfg-api-key"
                v-model="form.apiKey"
                class="input"
                :type="showApiKey ? 'text' : 'password'"
                autocomplete="off"
                placeholder="云端供应商填 sk-...，局域网 Ollama 留空即可"
              />
              <button type="button" class="quiet" @click="showApiKey = !showApiKey">
                {{ showApiKey ? '隐藏' : '显示' }}
              </button>
            </div>

            <div class="three-col-row" style="margin-top: 14px;">
              <div>
                <label class="field-label" for="cfg-context"><span>上下文窗口</span></label>
                <input
                  id="cfg-context"
                  v-model.number="form.contextWindow"
                  class="input"
                  type="number"
                  min="1024"
                  max="2000000"
                  step="1024"
                />
              </div>
              <div>
                <label class="field-label" for="cfg-max-tokens"><span>最大输出</span></label>
                <input
                  id="cfg-max-tokens"
                  v-model.number="form.maxTokens"
                  class="input"
                  type="number"
                  min="256"
                  max="131072"
                  step="256"
                />
              </div>
              <div>
                <label class="field-label" for="cfg-temp"><span>采样温度</span></label>
                <input
                  id="cfg-temp"
                  v-model.number="form.temperature"
                  class="input"
                  type="number"
                  min="0"
                  max="2"
                  step="0.1"
                />
              </div>
            </div>

            <label v-if="creating" class="provider-checkbox">
              <input v-model="activateOnCreate" type="checkbox" />
              <span>保存后立即设为当前启用的供应商</span>
            </label>

            <div
              v-if="feedback.text"
              class="feedback-banner"
              :class="feedback.type === 'error' ? 'is-error' : 'is-success'"
              role="status"
            >
              {{ feedback.text }}
            </div>

            <div class="config-btn-row">
              <div class="config-btn-group">
                <button type="button" class="quiet" :disabled="testing || saving" @click="testConfig">
                  {{ testing ? '测试中…' : '测试连接与模型' }}
                </button>
                <button
                  v-if="creating && providers.length > 0"
                  type="button"
                  class="quiet"
                  :disabled="saving"
                  @click="cancelCreate"
                >
                  取消新建
                </button>
                <template v-else-if="!creating && selectedProvider">
                  <button
                    v-if="selectedProvider.id !== activeProviderId"
                    type="button"
                    class="quiet is-accent"
                    :disabled="saving || activatingId === selectedProvider.id"
                    @click="activateProvider(selectedProvider)"
                  >
                    {{ activatingId === selectedProvider.id ? '切换中…' : '设为当前启用' }}
                  </button>
                  <template v-if="confirmDeleteId === selectedProvider.id">
                    <button
                      type="button"
                      class="quiet is-danger"
                      :disabled="saving || Boolean(deletingId)"
                      @click="confirmRemoveProvider(selectedProvider)"
                    >
                      {{ deletingId === selectedProvider.id ? '删除中…' : '确认删除' }}
                    </button>
                    <button
                      type="button"
                      class="quiet"
                      :disabled="Boolean(deletingId)"
                      @click="confirmDeleteId = ''"
                    >
                      取消
                    </button>
                  </template>
                  <button
                    v-else
                    type="button"
                    class="quiet is-danger"
                    :disabled="saving || Boolean(deletingId)"
                    @click="requestRemoveProvider(selectedProvider)"
                  >
                    删除此供应商
                  </button>
                </template>
              </div>

              <button type="submit" class="primary is-inline" :disabled="saving">
                <span>
                  {{ saving ? '保存中…' : (creating ? '保存新供应商' : '保存供应商修改') }}
                </span>
                <span>↗</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </section>

    <!-- 02 / Runtime & Tips -->
    <section class="panel runtime-section">
      <div class="panel-heading">
        <div>
          <span class="section-index">02 / RUNTIME &amp; TOOLS</span>
          <h2>运行环境与说明</h2>
        </div>
        <span class="icon-box">⚙</span>
      </div>

      <div class="runtime-grid">
        <div class="settings-box" style="margin: 0;">
          <div class="row">
            <span>当前启用供应商</span>
            <strong>{{ config.activeProviderName || (config.baseUrl ? config.providerName : '未配置') }}</strong>
          </div>
          <div class="row">
            <span>当前生效模型</span>
            <strong>{{ config.modelId || '未配置' }}</strong>
          </div>
          <div class="row">
            <span>已保存供应商数</span>
            <strong>{{ providers.length }} 个</strong>
          </div>
          <div class="row">
            <span>Pi Agent CLI</span>
            <strong>{{ health.piInstalled ? `已安装 v${health.piVersion}` : '未检测到' }}</strong>
          </div>
          <div class="row">
            <span>项目 Skills</span>
            <strong>{{ skills.length }} 个（含 {{ customSkillCount }} 个自定义）</strong>
          </div>
          <div class="row">
            <span>持久化配置文件</span>
            <strong>data/config.json</strong>
          </div>
        </div>

        <div>
          <p class="field-help" style="margin-top: 0;">
            <strong>多供应商配置与切换说明：</strong>
          </p>
          <ol class="tips-list">
            <li>可同时保存本地 / 局域网 Ollama 与多家云端 OpenAI 兼容 API（如 DeepSeek、硅基流动、阿里百炼、OpenAI 等），不需要的供应商可随时删除。</li>
            <li>切换供应商后会立即更新当前生效配置，对新启动的主题调研、论据检索、引言撰写与学术翻译任务立刻生效。</li>
            <li>当保存了 2 个及以上供应商时，页面右上角状态栏可直接下拉切换，无需反复进入配置页。</li>
            <li>局域网 Ollama 需在宿主机配置 <code>OLLAMA_HOST=0.0.0.0:11434</code> 并放行 TCP <code>11434</code> 端口。</li>
          </ol>
        </div>
      </div>
    </section>

    <!-- 03 / Project-Specific Skill Management -->
    <SkillManagerPanel
      :skills="skills"
      @refresh="$emit('skills-updated')"
    />
  </div>
</template>

<script setup>
import { computed, reactive, ref, watch } from "vue";
import { apiJson } from "../api/client";
import SkillManagerPanel from "../components/SkillManagerPanel.vue";

const PROVIDER_PRESETS = [
  {
    label: "本机 Ollama",
    name: "本机 Ollama",
    baseUrl: "http://127.0.0.1:11434/v1",
    modelId: "qwen3:8b",
    apiKey: "ollama",
    contextWindow: 32768,
    maxTokens: 4096,
  },
  {
    label: "局域网 Ollama",
    name: "局域网 Ollama",
    baseUrl: "http://192.168.1.100:11434/v1",
    modelId: "qwen3:8b",
    apiKey: "ollama",
    contextWindow: 32768,
    maxTokens: 4096,
  },
  {
    label: "DeepSeek",
    name: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    modelId: "deepseek-chat",
    apiKey: "",
    contextWindow: 65536,
    maxTokens: 8192,
  },
  {
    label: "硅基流动",
    name: "硅基流动 SiliconFlow",
    baseUrl: "https://api.siliconflow.cn/v1",
    modelId: "Qwen/Qwen2.5-72B-Instruct",
    apiKey: "",
    contextWindow: 65536,
    maxTokens: 4096,
  },
  {
    label: "阿里百炼",
    name: "阿里百炼 DashScope",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    modelId: "qwen-plus",
    apiKey: "",
    contextWindow: 131072,
    maxTokens: 8192,
  },
  {
    label: "OpenAI",
    name: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    modelId: "gpt-4o-mini",
    apiKey: "",
    contextWindow: 128000,
    maxTokens: 8192,
  },
];

const props = defineProps({
  config: { type: Object, required: true },
  health: { type: Object, required: true },
  skills: { type: Array, default: () => [] },
});

const emit = defineEmits(["config-updated", "skills-updated", "back"]);

const creating = ref(false);
const selectedId = ref("");
const activateOnCreate = ref(true);
const showApiKey = ref(false);
const confirmDeleteId = ref("");

const form = reactive({
  name: "",
  baseUrl: "",
  modelId: "",
  apiKey: "",
  contextWindow: 32768,
  maxTokens: 4096,
  temperature: 0.2,
});

const discoveredModels = ref([]);
const fetchingModels = ref(false);
const testing = ref(false);
const saving = ref(false);
const activatingId = ref("");
const deletingId = ref("");
const feedback = ref({ text: "", type: "success" });

const providers = computed(() => {
  if (Array.isArray(props.config?.providers)) {
    return props.config.providers;
  }
  return [];
});

const activeProviderId = computed(
  () => props.config?.activeProviderId || providers.value[0]?.id || ""
);

const selectedProvider = computed(
  () => providers.value.find((p) => p.id === selectedId.value) || null
);

const customSkillCount = computed(
  () => (props.skills || []).filter((s) => !s.isCore).length
);

function formatHost(url) {
  try {
    return new URL(url).host || url;
  } catch {
    return url || "";
  }
}

function resetCreateForm() {
  form.name = "";
  form.baseUrl = "";
  form.modelId = "";
  form.apiKey = "";
  form.contextWindow = 65536;
  form.maxTokens = 8192;
  form.temperature = 0.2;
}

function fillFormFromProvider(prov) {
  if (!prov) return;
  form.name = prov.name || "";
  form.baseUrl = prov.baseUrl || "http://127.0.0.1:11434/v1";
  form.modelId = prov.modelId || "qwen3:8b";
  form.apiKey = prov.apiKey || "ollama";
  form.contextWindow = prov.contextWindow || 32768;
  form.maxTokens = prov.maxTokens || 4096;
  form.temperature = prov.temperature ?? 0.2;
}

function isFormDirtyAgainstSelected() {
  const cur = selectedProvider.value;
  if (!cur) return false;
  return (
    form.name !== (cur.name || "") ||
    form.baseUrl !== (cur.baseUrl || "") ||
    form.modelId !== (cur.modelId || "") ||
    form.apiKey !== (cur.apiKey || "") ||
    Number(form.contextWindow) !== Number(cur.contextWindow || 32768) ||
    Number(form.maxTokens) !== Number(cur.maxTokens || 4096) ||
    Number(form.temperature) !== Number(cur.temperature ?? 0.2)
  );
}

watch(
  () => props.config,
  () => {
    const list = providers.value;
    if (!list.length) {
      if (!creating.value) {
        creating.value = true;
        selectedId.value = "";
        activateOnCreate.value = true;
        resetCreateForm();
      }
      return;
    }

    if (creating.value) return;

    const currentStillExists = list.find((p) => p.id === selectedId.value);
    if (!currentStillExists) {
      const target = list.find((p) => p.id === activeProviderId.value) || list[0];
      selectedId.value = target.id;
      fillFormFromProvider(target);
      return;
    }

    if (!isFormDirtyAgainstSelected()) {
      fillFormFromProvider(currentStillExists);
    }
  },
  { immediate: true, deep: true }
);

function setFeedback(type, text) {
  feedback.value = { type, text };
}

function selectProvider(prov) {
  creating.value = false;
  confirmDeleteId.value = "";
  selectedId.value = prov.id;
  fillFormFromProvider(prov);
  discoveredModels.value = [];
  showApiKey.value = false;
  setFeedback("success", "");
}

function startCreateMode() {
  creating.value = true;
  confirmDeleteId.value = "";
  activateOnCreate.value = true;
  showApiKey.value = false;
  discoveredModels.value = [];
  setFeedback("success", "");
  resetCreateForm();
}

function cancelCreate() {
  if (!providers.value.length) return;
  creating.value = false;
  confirmDeleteId.value = "";
  discoveredModels.value = [];
  showApiKey.value = false;
  setFeedback("success", "");
  const target =
    providers.value.find((p) => p.id === selectedId.value) ||
    providers.value.find((p) => p.id === activeProviderId.value) ||
    providers.value[0];
  if (target) {
    selectedId.value = target.id;
    fillFormFromProvider(target);
  }
}

function applyPreset(preset) {
  if (creating.value || !form.name.trim()) {
    form.name = preset.name;
  }
  form.baseUrl = preset.baseUrl;
  form.modelId = preset.modelId;
  if (preset.apiKey) {
    form.apiKey = preset.apiKey;
  } else if (form.apiKey === "ollama") {
    form.apiKey = "";
  }
  form.contextWindow = preset.contextWindow;
  form.maxTokens = preset.maxTokens;
  discoveredModels.value = [];
}

async function fetchModels() {
  const baseUrl = form.baseUrl.trim();
  if (!baseUrl) {
    setFeedback("error", "请先输入服务地址，例如 https://api.deepseek.com/v1 或 http://192.168.1.100:11434");
    return;
  }
  fetchingModels.value = true;
  setFeedback("success", "");
  try {
    const data = await apiJson("api/config/models", {
      method: "POST",
      body: JSON.stringify({ baseUrl, apiKey: form.apiKey.trim() || "ollama" }),
    });
    if (data.normalizedBaseUrl) form.baseUrl = data.normalizedBaseUrl;
    discoveredModels.value = data.models || [];
    setFeedback("success", `成功连接服务并发现 ${discoveredModels.value.length} 个可用模型，点击上方标签即可选用。`);
  } catch (err) {
    discoveredModels.value = [];
    setFeedback("error", err.message || "拉取模型列表失败");
  } finally {
    fetchingModels.value = false;
  }
}

async function testConfig() {
  if (!form.baseUrl.trim() || !form.modelId.trim()) {
    setFeedback("error", "请先填写接口地址和模型名称后再测试连接。");
    return;
  }
  testing.value = true;
  setFeedback("success", "");
  try {
    const data = await apiJson("api/config/test", {
      method: "POST",
      body: JSON.stringify({
        baseUrl: form.baseUrl.trim(),
        modelId: form.modelId.trim(),
        apiKey: form.apiKey.trim() || "ollama",
      }),
    });
    if (data.normalizedBaseUrl) form.baseUrl = data.normalizedBaseUrl;
    setFeedback(
      "success",
      `连接成功！模型「${data.modelId}」响应正常（耗时 ${data.latencyMs} ms，回复：${data.reply}）。`
    );
  } catch (err) {
    setFeedback("error", err.message || "连接测试失败");
  } finally {
    testing.value = false;
  }
}

async function submitForm() {
  const name = form.name.trim();
  const baseUrl = form.baseUrl.trim();
  const modelId = form.modelId.trim();
  if (!name || !baseUrl || !modelId) {
    setFeedback("error", "请完整填写供应商名称、接口地址和模型名称。");
    return;
  }

  saving.value = true;
  confirmDeleteId.value = "";
  setFeedback("success", "");
  const payload = {
    name,
    baseUrl,
    modelId,
    apiKey: form.apiKey.trim() || "ollama",
    contextWindow: Number(form.contextWindow) || 32768,
    maxTokens: Number(form.maxTokens) || 4096,
    temperature: Number(form.temperature),
  };

  try {
    if (creating.value) {
      const shouldActivate = activateOnCreate.value || providers.value.length === 0;
      const data = await apiJson("api/config/providers", {
        method: "POST",
        body: JSON.stringify({ ...payload, activate: shouldActivate }),
      });
      creating.value = false;
      selectedId.value = data.provider.id;
      fillFormFromProvider(data.provider);
      emit("config-updated", data.config);
      setFeedback(
        "success",
        shouldActivate
          ? `已新增供应商「${data.provider.name}」并设为当前启用（${data.provider.modelId}）。`
          : `已保存新供应商「${data.provider.name}」（${data.provider.modelId}）。`
      );
    } else if (selectedProvider.value) {
      const targetId = selectedProvider.value.id;
      const data = await apiJson(`api/config/providers/${encodeURIComponent(targetId)}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      fillFormFromProvider(data.provider);
      emit("config-updated", data.config);
      setFeedback(
        "success",
        `已更新供应商「${data.provider.name}」（${data.provider.modelId}）。`
      );
    }
  } catch (err) {
    setFeedback("error", err.message || "保存供应商配置失败");
  } finally {
    saving.value = false;
  }
}

async function activateProvider(prov) {
  if (!prov || prov.id === activeProviderId.value) return;
  activatingId.value = prov.id;
  confirmDeleteId.value = "";
  setFeedback("success", "");
  try {
    const data = await apiJson(`api/config/providers/${encodeURIComponent(prov.id)}/activate`, {
      method: "POST",
    });
    emit("config-updated", data.config);
    setFeedback(
      "success",
      `已切换至供应商「${data.provider.name}」(${data.provider.modelId})，新任务将立即使用该配置。`
    );
  } catch (err) {
    setFeedback("error", err.message || "切换供应商失败");
  } finally {
    activatingId.value = "";
  }
}

function requestRemoveProvider(prov) {
  if (!prov) return;
  confirmDeleteId.value = prov.id;
}

async function confirmRemoveProvider(prov) {
  if (!prov) return;
  deletingId.value = prov.id;
  setFeedback("success", "");
  try {
    const data = await apiJson(`api/config/providers/${encodeURIComponent(prov.id)}`, {
      method: "DELETE",
    });
    confirmDeleteId.value = "";
    discoveredModels.value = [];
    const nextList = data.config?.providers || [];
    if (!nextList.length) {
      creating.value = true;
      selectedId.value = "";
      activateOnCreate.value = true;
      resetCreateForm();
      emit("config-updated", data.config);
      setFeedback("success", `已删除供应商「${prov.name}」。当前无已保存供应商，请新增一个新的配置。`);
    } else {
      const nextTarget =
        nextList.find((p) => p.id === data.config?.activeProviderId) || nextList[0];
      creating.value = false;
      selectedId.value = nextTarget.id;
      fillFormFromProvider(nextTarget);
      emit("config-updated", data.config);
      setFeedback("success", `已删除供应商「${prov.name}」。`);
    }
  } catch (err) {
    setFeedback("error", err.message || "删除供应商失败");
  } finally {
    deletingId.value = "";
  }
}
</script>
