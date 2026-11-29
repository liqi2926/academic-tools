<template>
  <section class="panel skills-section">
    <div class="panel-heading">
      <div>
        <span class="section-index">03 / PROJECT SKILLS</span>
        <h2>项目专用 Skill 管理</h2>
      </div>
      <div style="display: flex; gap: 8px; align-items: center;">
        <button type="button" class="quiet" @click="$emit('refresh')">↻ 刷新列表</button>
        <button type="button" class="quiet is-accent" @click="startCreateMode">
          ＋ 新建 Skill
        </button>
      </div>
    </div>

    <p class="field-help" style="margin-top: 8px;">
      统一管理项目目录 <code>skills/&lt;skill-name&gt;/SKILL.md</code> 中的专用技能规范。核心内置 Skill 可直接编辑调优，自定义 Skill 支持自由新增、修改与删除，并在调研时按需挂载。
    </p>

    <div class="skills-layout">
      <!-- Left Skill List -->
      <div class="skills-list">
        <button
          v-for="skill in skills"
          :key="skill.name"
          type="button"
          class="skill-item"
          :class="{ 'is-active': !creating && selectedName === skill.name }"
          @click="selectSkill(skill)"
        >
          <div class="skill-item-top">
            <strong>{{ skill.name }}</strong>
            <span :class="skill.isCore ? 'skill-badge-core' : 'skill-badge-custom'">
              {{ skill.isCore ? '内置核心' : '自定义' }}
            </span>
          </div>
          <p>{{ skill.description || '暂无简介描述' }}</p>
        </button>

        <p v-if="!skills.length" class="field-help">当前项目尚未发现 Skill。</p>
      </div>

      <!-- Right Editor / Creator -->
      <div class="skill-editor-box">
        <template v-if="creating">
          <div class="skill-editor-head">
            <h3>新建项目专用 Skill</h3>
            <span class="skill-path-chip">
              skills/{{ draft.name.trim() || 'your-skill-name' }}/SKILL.md
            </span>
          </div>

          <form @submit.prevent="submitCreate">
            <div class="two-col-row" style="margin-top: 14px;">
              <div>
                <label class="field-label" for="new-skill-name">
                  <span>Skill 标识（目录名）<em>*</em></span>
                </label>
                <input
                  id="new-skill-name"
                  v-model="draft.name"
                  class="input"
                  style="font-family: var(--font-mono);"
                  placeholder="例如：domain-review-helper"
                  required
                />
                <p class="field-help">2–64 位小写字母、数字、连字符(-)或下划线(_)。</p>
              </div>
              <div>
                <label class="field-label" for="new-skill-desc">
                  <span>Skill 简介（description）</span>
                </label>
                <input
                  id="new-skill-desc"
                  v-model="draft.description"
                  class="input"
                  placeholder="简述此 Skill 的适用场景与目标"
                />
                <p class="field-help">保存时会自动同步写入 YAML frontmatter。</p>
              </div>
            </div>

            <label class="field-label" for="new-skill-content">
              <span>SKILL.md 完整规范内容 <em>*</em></span>
              <span class="hint">Markdown 格式</span>
            </label>
            <textarea
              id="new-skill-content"
              v-model="draft.content"
              class="textarea skill-md-editor"
              spellcheck="false"
              required
            ></textarea>

            <div
              v-if="feedback.text"
              class="feedback-banner"
              :class="feedback.type === 'error' ? 'is-error' : 'is-success'"
            >
              {{ feedback.text }}
            </div>

            <div class="skill-editor-footer">
              <button type="button" class="quiet" @click="cancelCreate">取消新建</button>
              <button type="submit" class="primary is-inline" :disabled="saving">
                <span>{{ saving ? '创建中…' : '创建并保存 Skill' }}</span>
                <span>↗</span>
              </button>
            </div>
          </form>
        </template>

        <template v-else-if="selectedSkill">
          <div class="skill-editor-head">
            <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
              <h3 style="font-family: var(--font-mono);">{{ selectedSkill.name }}</h3>
              <span :class="selectedSkill.isCore ? 'skill-badge-core' : 'skill-badge-custom'">
                {{ selectedSkill.isCore ? '内置核心（可编辑）' : '自定义 Skill' }}
              </span>
            </div>
            <span class="skill-path-chip">{{ selectedSkill.relativePath }}</span>
          </div>

          <form @submit.prevent="submitUpdate">
            <label class="field-label" for="edit-skill-desc" style="margin-top: 14px;">
              <span>Skill 简介（description）</span>
              <span class="hint">同步更新 frontmatter</span>
            </label>
            <input
              id="edit-skill-desc"
              v-model="draft.description"
              class="input"
              placeholder="简述该 Skill 的用途与触发条件"
            />

            <label class="field-label" for="edit-skill-content">
              <span>SKILL.md 正文内容</span>
              <span class="hint">{{ isDirty ? '有未保存的修改' : '已与本地文件同步' }}</span>
            </label>
            <textarea
              id="edit-skill-content"
              v-model="draft.content"
              class="textarea skill-md-editor"
              spellcheck="false"
              required
            ></textarea>

            <div
              v-if="feedback.text"
              class="feedback-banner"
              :class="feedback.type === 'error' ? 'is-error' : 'is-success'"
            >
              {{ feedback.text }}
            </div>

            <div class="skill-editor-footer">
              <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                <button
                  type="button"
                  class="quiet"
                  :disabled="!isDirty || saving"
                  @click="revertEdit"
                >
                  撤销修改
                </button>
                <button
                  v-if="!selectedSkill.isCore"
                  type="button"
                  class="quiet is-danger"
                  :disabled="saving"
                  @click="removeSkill"
                >
                  删除此 Skill
                </button>
                <span v-else class="field-help" style="margin: 0; align-self: center;">
                  核心内置 Skill 受保护不可删除，可直接编辑保存
                </span>
              </div>

              <button type="submit" class="primary is-inline" :disabled="saving || !isDirty">
                <span>{{ saving ? '保存中…' : '保存 Skill 修改' }}</span>
                <span>↗</span>
              </button>
            </div>
          </form>
        </template>

        <template v-else>
          <p class="field-help" style="text-align: center; padding: 60px 12px;">
            从左侧选择一个 Skill 查看或修改，或点击右上角「＋ 新建 Skill」。
          </p>
        </template>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, reactive, ref, watch } from "vue";
import { apiJson } from "../api/client";

const props = defineProps({
  skills: { type: Array, default: () => [] },
});

const emit = defineEmits(["refresh"]);

const creating = ref(false);
const selectedName = ref("");
const saving = ref(false);
const feedback = ref({ text: "", type: "success" });

const draft = reactive({
  name: "",
  description: "",
  content: "",
});

const selectedSkill = computed(() =>
  props.skills.find((s) => s.name === selectedName.value) || null
);

const isDirty = computed(() => {
  if (!selectedSkill.value) return false;
  return (
    draft.content !== (selectedSkill.value.content || "") ||
    draft.description !== (selectedSkill.value.description || "")
  );
});

watch(
  () => props.skills,
  (list) => {
    if (!creating.value && list.length > 0) {
      const stillExists = list.find((s) => s.name === selectedName.value);
      if (stillExists) {
        if (!isDirty.value) {
          draft.description = stillExists.description || "";
          draft.content = stillExists.content || "";
        }
      } else {
        selectSkill(list[0]);
      }
    }
  },
  { immediate: true }
);

function selectSkill(skill) {
  creating.value = false;
  selectedName.value = skill.name;
  draft.name = skill.name;
  draft.description = skill.description || "";
  draft.content = skill.content || "";
  feedback.value = { text: "", type: "success" };
}

function startCreateMode() {
  creating.value = true;
  feedback.value = { text: "", type: "success" };
  draft.name = "";
  draft.description = "";
  draft.content = [
    "---",
    "name: custom-academic-skill",
    "description: 在此处说明该 Skill 的适用场景与目标",
    "---",
    "",
    "# 自定义学术 Skill",
    "",
    "## 工作目标",
    "",
    "在此定义 Pi Agent 在执行任务时需要遵循的额外策略、筛选口径或输出格式要求。",
    "",
    "## 执行要求",
    "",
    "1. 优先核验文献来源与发表年份。",
    "2. 严格区分实证结果与综述观点，不得编造数据。",
    "",
  ].join("\n");
}

function cancelCreate() {
  creating.value = false;
  feedback.value = { text: "", type: "success" };
  if (props.skills.length) {
    const target = selectedSkill.value || props.skills[0];
    selectSkill(target);
  }
}

function revertEdit() {
  if (!selectedSkill.value) return;
  draft.description = selectedSkill.value.description || "";
  draft.content = selectedSkill.value.content || "";
  feedback.value = { text: "", type: "success" };
}

async function submitCreate() {
  const name = draft.name.trim();
  if (!name) return;
  saving.value = true;
  feedback.value = { text: "", type: "success" };
  try {
    const data = await apiJson("api/skills", {
      method: "POST",
      body: JSON.stringify({
        name,
        description: draft.description.trim(),
        content: draft.content,
      }),
    });
    creating.value = false;
    selectedName.value = data.skill.name;
    draft.name = data.skill.name;
    draft.description = data.skill.description || "";
    draft.content = data.skill.content || "";
    feedback.value = { text: `已成功创建项目 Skill「${data.skill.name}」。`, type: "success" };
    emit("refresh");
  } catch (err) {
    feedback.value = { text: err.message || "创建 Skill 失败", type: "error" };
  } finally {
    saving.value = false;
  }
}

async function submitUpdate() {
  if (!selectedSkill.value) return;
  saving.value = true;
  feedback.value = { text: "", type: "success" };
  try {
    const data = await apiJson(`api/skills/${encodeURIComponent(selectedSkill.value.name)}`, {
      method: "PUT",
      body: JSON.stringify({
        description: draft.description.trim(),
        content: draft.content,
      }),
    });
    draft.description = data.skill.description || "";
    draft.content = data.skill.content || "";
    feedback.value = {
      text: `Skill「${data.skill.name}」已保存至 ${data.skill.relativePath}，将在下次任务生效。`,
      type: "success",
    };
    emit("refresh");
  } catch (err) {
    feedback.value = { text: err.message || "保存 Skill 失败", type: "error" };
  } finally {
    saving.value = false;
  }
}

async function removeSkill() {
  if (!selectedSkill.value || selectedSkill.value.isCore) return;
  const targetName = selectedSkill.value.name;
  if (!window.confirm(`确定要永久删除自定义 Skill「${targetName}」吗？`)) return;

  saving.value = true;
  feedback.value = { text: "", type: "success" };
  try {
    await apiJson(`api/skills/${encodeURIComponent(targetName)}`, { method: "DELETE" });
    selectedName.value = "";
    feedback.value = { text: `已删除 Skill「${targetName}」。`, type: "success" };
    emit("refresh");
  } catch (err) {
    feedback.value = { text: err.message || "删除 Skill 失败", type: "error" };
  } finally {
    saving.value = false;
  }
}
</script>
