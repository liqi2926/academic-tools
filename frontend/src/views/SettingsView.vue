<template>
  <div>
    <!-- Settings Hero Header (Reference Style) -->
    <section class="intro">
      <div>
        <div class="eyebrow">AGENT CONFIGURATION <span>/</span> 模型与技能</div>
        <h1>Pi Agent <span>配置中心</span></h1>
        <p>配置本地或局域网推理服务连接参数，并统一管理项目专用 Skill。保存后对新启动的任务立即生效。</p>
      </div>
      <div style="display: flex; align-items: center; gap: 10px;">
        <button type="button" class="nav-link" @click="$emit('back')">← 返回调研工作台</button>
      </div>
    </section>

    <!-- Upper 2-Column Config Grid (Reference settings.html Layout) -->
    <div class="config-grid">
      <section class="panel config-panel">
        <div class="panel-heading">
          <div>
            <span class="section-index">01 / MODEL</span>
            <h2>模型连接配置</h2>
          </div>
          <span class="icon-box">⚙</span>
        </div>

        <div class="chip-row" style="margin-top: 16px;">
          <span style="font-size: 11.5px; color: var(--ink-soft); align-self: center;">快速填充：</span>
          <button type="button" class="chip" @click="fillPreset('http://127.0.0.1:11434/v1')">
            本机 Ollama (127.0.0.1:11434)
          </button>
          <button type="button" class="chip" @click="fillPreset('http://192.168.1.100:11434/v1')">
            局域网 Ollama 示例 (192.168.1.100:11434)
          </button>
        </div>

        <form style="margin-top: 18px;" @submit.prevent="saveConfig">
          <label class="field-label" for="cfg-base-url">
            <span>OpenAI 兼容接口地址 <em>*</em></span>
            <span class="hint">自动补全 /v1</span>
          </label>
          <div class="input-with-btn">
            <input
              id="cfg-base-url"
              v-model="form.baseUrl"
              class="input"
              type="text"
              required
              placeholder="例如：http://192.168.1.100:11434/v1"
            />
            <button type="button" class="quiet" :disabled="fetchingModels" @click="fetchModels">
              {{ fetchingModels ? '拉取中…' : '拉取模型列表' }}
            </button>
          </div>
          <p class="field-help">支持局域网 Ollama、vLLM、LM Studio、DeepSeek 等 OpenAI 兼容端点。</p>

          <label class="field-label" for="cfg-model-id">
            <span>模型名称（Model ID）<em>*</em></span>
            <span class="hint">推荐支持工具调用的模型</span>
          </label>
          <input
            id="cfg-model-id"
            v-model="form.modelId"
            class="input"
            type="text"
            required
            placeholder="例如：qwq:32b、qwen3:8b 或 qwen2.5:14b"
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
            <span class="hint">选填 · Ollama 留空自动填 ollama</span>
          </label>
          <input
            id="cfg-api-key"
            v-model="form.apiKey"
            class="input"
            type="password"
            placeholder="局域网 Ollama 填 ollama 即可"
          />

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

          <div
            v-if="feedback.text"
            class="feedback-banner"
            :class="feedback.type === 'error' ? 'is-error' : 'is-success'"
            role="status"
          >
            {{ feedback.text }}
          </div>

          <div class="config-btn-row">
            <button type="button" class="quiet" :disabled="testing" @click="testConfig">
              {{ testing ? '测试中…' : '测试连接与模型' }}
            </button>
            <button type="submit" class="primary" :disabled="saving">
              <span>{{ saving ? '保存中…' : '保存模型配置' }}</span>
              <span>↗</span>
            </button>
          </div>
        </form>
      </section>

      <aside class="panel config-panel">
        <span class="section-index">02 / RUNTIME &amp; TOOLS</span>
        <h2 style="font-size: 18px; margin: 6px 0 0;">运行环境与说明</h2>

        <div class="settings-box" style="margin-top: 18px;">
          <div class="row">
            <span>后端服务</span>
            <strong>Flask (Python)</strong>
          </div>
          <div class="row">
            <span>Pi Agent CLI</span>
            <strong>{{ health.piInstalled ? `已安装 v${health.piVersion}` : '未检测到' }}</strong>
          </div>
          <div class="row">
            <span>学术检索源</span>
            <strong>OpenAlex · arXiv · Crossref</strong>
          </div>
          <div class="row">
            <span>项目 Skills</span>
            <strong>{{ skills.length }} 个（含 {{ customSkillCount }} 个自定义）</strong>
          </div>
          <div class="row">
            <span>配置文件</span>
            <strong>data/config.json</strong>
          </div>
        </div>

        <p class="field-help">
          <strong>局域网 Ollama 配置提示：</strong>
        </p>
        <ol class="tips-list">
          <li>在部署 Ollama 的宿主机上设置 <code>OLLAMA_HOST=0.0.0.0:11434</code> 并重启服务。</li>
          <li>确认宿主机防火墙放行 TCP <code>11434</code> 端口。</li>
          <li>在左侧填入 <code>http://宿主机IP:11434</code>，点击「拉取模型列表」自动读取已下载模型。</li>
          <li>点击「测试连接与模型」验证通过后保存即可。</li>
        </ol>
      </aside>
    </div>

    <!-- Lower Full-Width Section: Project-Specific Skill Management -->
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

const props = defineProps({
  config: { type: Object, required: true },
  health: { type: Object, required: true },
  skills: { type: Array, default: () => [] },
});

const emit = defineEmits(["config-updated", "skills-updated", "back"]);

const form = reactive({
  baseUrl: "",
  modelId: "",
  apiKey: "ollama",
  contextWindow: 32768,
  maxTokens: 4096,
  temperature: 0.2,
});

const discoveredModels = ref([]);
const fetchingModels = ref(false);
const testing = ref(false);
const saving = ref(false);
const feedback = ref({ text: "", type: "success" });

const customSkillCount = computed(() => (props.skills || []).filter((s) => !s.isCore).length);

watch(
  () => props.config,
  (cfg) => {
    if (!cfg) return;
    form.baseUrl = cfg.baseUrl || "http://127.0.0.1:11434/v1";
    form.modelId = cfg.modelId || "qwen3:8b";
    form.apiKey = cfg.apiKey || "ollama";
    form.contextWindow = cfg.contextWindow || 32768;
    form.maxTokens = cfg.maxTokens || 4096;
    form.temperature = cfg.temperature ?? 0.2;
  },
  { immediate: true, deep: true }
);

function fillPreset(url) {
  form.baseUrl = url;
  if (!form.apiKey) form.apiKey = "ollama";
}

function setFeedback(type, text) {
  feedback.value = { type, text };
}

async function fetchModels() {
  const baseUrl = form.baseUrl.trim();
  if (!baseUrl) {
    setFeedback("error", "请先输入服务地址，例如 http://192.168.1.100:11434");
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

async function saveConfig() {
  if (!form.baseUrl.trim() || !form.modelId.trim()) {
    setFeedback("error", "请填写服务地址和模型名称。");
    return;
  }
  saving.value = true;
  setFeedback("success", "");
  try {
    const data = await apiJson("api/config", {
      method: "POST",
      body: JSON.stringify({
        baseUrl: form.baseUrl.trim(),
        modelId: form.modelId.trim(),
        apiKey: form.apiKey.trim() || "ollama",
        contextWindow: Number(form.contextWindow) || 32768,
        maxTokens: Number(form.maxTokens) || 4096,
        temperature: Number(form.temperature),
      }),
    });
    emit("config-updated", data.config);
    setFeedback("success", `配置已保存！Pi Agent 当前将使用 ${data.config.modelId} (${data.config.baseUrl})。`);
  } catch (err) {
    setFeedback("error", err.message || "保存配置失败");
  } finally {
    saving.value = false;
  }
}
</script>
