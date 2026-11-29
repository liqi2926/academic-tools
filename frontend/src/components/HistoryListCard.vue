<template>
  <section class="panel history-card">
    <div class="panel-heading">
      <div>
        <span class="section-index">02 / HISTORY</span>
        <h2>历史调研记录</h2>
      </div>
      <button type="button" class="quiet" title="刷新历史列表" @click="$emit('refresh')">
        ↻
      </button>
    </div>

    <div v-if="history.length" class="history-list">
      <div
        v-for="item in history"
        :key="item.id"
        class="report-item"
        :class="{ selected: item.id === selectedId }"
      >
        <button
          type="button"
          class="report-open"
          @click="$emit('select', item)"
        >
          <strong>{{ item.topic }}</strong>
          <span>
            {{ (item.papers || []).length }} 篇 · {{ item.yearSpan || '近年' }}
            <template v-if="item.isDemo"> · 示例</template>
          </span>
        </button>
        <button
          v-if="!item.isDemo || history.length > 1"
          type="button"
          class="report-delete"
          title="删除此条记录"
          @click.stop="$emit('delete', item.id)"
        >
          删除
        </button>
      </div>
    </div>
    <p v-else class="field-help" style="margin-top: 12px;">暂无历史调研记录。</p>
  </section>
</template>

<script setup>
defineProps({
  history: { type: Array, default: () => [] },
  selectedId: { type: String, default: "" },
});

defineEmits(["select", "delete", "refresh"]);
</script>
