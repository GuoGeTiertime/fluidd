<template>
  <button
    class="home-card"
    type="button"
    :class="{ alert: warning, compact }"
    :disabled="disabled"
    @click="$emit('open')"
  >
    <screen-icon
      v-if="icon"
      :src="icon"
    />
    <span class="parts">
      <span class="heading"
        ><strong>{{ heading }}</strong><small v-if="badge">{{ badge }}</small></span
      >
      <span
        class="readout"
        :class="{ 'has-color': !!color }"
      >
        <i
          v-if="color"
          :style="{ backgroundColor: color }"
        />
        <span :title="value">{{ value }}</span>
      </span>
      <span
        v-if="detail"
        class="detail"
        :title="detail"
        >{{ detail }}</span
      >
      <span
        v-if="note"
        class="note"
        :title="note"
        >{{ note }}</span
      >
    </span>
  </button>
</template>
<script lang="ts">
import { Component, Prop, Vue } from 'vue-property-decorator'
import ScreenIcon from './ScreenIcon.vue'

@Component({ components: { ScreenIcon } })
export default class HomeCard extends Vue {
  @Prop({ type: String, required: true }) readonly heading!: string
  @Prop({ type: String, required: true }) readonly value!: string
  @Prop(String) readonly detail?: string
  @Prop(String) readonly note?: string
  @Prop(String) readonly badge?: string
  @Prop(String) readonly color?: string
  @Prop(String) readonly icon?: string
  @Prop(Boolean) readonly warning!: boolean
  @Prop(Boolean) readonly compact!: boolean
  @Prop(Boolean) readonly disabled!: boolean
}
</script>
<style scoped lang="scss">
.home-card {
  min-width: 0;
  min-height: 0;
  display: flex;
  gap: 8px;
  padding: 8px;
  border-radius: 12px;
  background: var(--panel);
  border: 1px solid var(--border);
  text-align: left;
  color: var(--text);
  &:enabled:hover {
    border-color: var(--blue);
  }
  &:enabled:active {
    background: var(--raised);
  }
  .tt-symbol {
    width: 24px;
    height: 24px;
    color: var(--blue);
    align-self: center;
  }
}
.parts {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  justify-content: space-between;
  gap: 2px;
}
.heading,
.readout {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.heading strong,
.readout span,
.detail,
.note {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.heading strong {
  font-size: clamp(17px, 2.1cqw, 21px);
  font-weight: 600;
}
.heading small {
  font-size: 14px;
  color: var(--blue);
  margin-left: auto;
  white-space: nowrap;
}
.alert .heading small,
.print-grid .alert .readout {
  color: var(--amber);
}
.readout {
  font-size: clamp(21px, 3.13cqw, 32px);
  line-height: 1.15;
}
.has-color {
  font-size: 18px;
}
.readout i {
  height: 18px;
  width: 18px;
  border-radius: 4px;
  flex: none;
  border: 1px solid var(--muted);
}
.detail,
.note {
  color: var(--muted);
  font-size: 15px;
}
.note {
  font-size: 14px;
}
.alert .note {
  color: var(--amber);
}
.compact {
  padding: 6px;
  .heading strong {
    font-size: 14px;
  }
  .readout {
    font-size: 18px;
  }
  .detail {
    font-size: 14px;
  }
}
@container (max-width:940px) or (max-height:540px) {
  .home-card {
    padding: 6px;
  }
  .detail,
  .note,
  .compact .detail,
  .heading small {
    font-size: 13px;
  }
  .readout {
    font-size: 22px;
  }
  .compact .readout {
    font-size: 16px;
  }
}
@container (max-width:1000px) {
  .print-grid .home-card .tt-symbol {
    width: 18px;
    height: 18px;
  }
  .print-grid .compact .readout {
    font-size: 15px;
  }
}
</style>
