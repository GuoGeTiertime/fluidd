<template>
  <div
    class="dashboard-overlay"
    @keydown.esc.prevent.stop="$emit('close')"
  >
    <section
      ref="panel"
      class="dashboard-dialog"
      role="dialog"
      :aria-label="title"
      aria-modal="true"
      tabindex="-1"
    >
      <h2>{{ title }}</h2>
      <div
        class="dashboard-scroll"
        :class="{ 'dashboard-log': !!messages }"
      >
        <div
          v-for="(line, i) in messages"
          :key="i"
          >{{ line }}</div
        >
        <slot />
      </div>
      <button
        v-if="action"
        type="button"
        class="dashboard-action"
        :class="{ compact: compactAction }"
        :disabled="disabled"
        @click="$emit('action')"
        >{{ action }}</button
      >
      <button
        type="button"
        class="dashboard-back"
        @click="$emit('close')"
        >{{ back }}</button
      >
      <button
        v-if="danger"
        type="button"
        class="dashboard-danger"
        :disabled="disabled"
        @click="$emit('danger')"
        >{{ danger }}</button
      >
    </section>
  </div>
</template>
<script lang="ts">
import { Component, Prop, Vue } from 'vue-property-decorator'

@Component
export default class DashboardDialog extends Vue {
  @Prop({ type: String, required: true }) readonly title!: string
  @Prop({ type: String, required: true }) readonly back!: string
  @Prop({ type: String, default: '' }) readonly danger!: string
  @Prop({ type: String, default: '' }) readonly action!: string
  @Prop(Boolean) readonly disabled!: boolean
  @Prop(Boolean) readonly compactAction!: boolean
  @Prop(Array) readonly messages?: string[]
  mounted() {
    ;(this.$refs.panel as HTMLElement).focus({ preventScroll: true })
  }
}
</script>
<style scoped lang="scss">
.dashboard-overlay {
  grid-area: page;
  min-height: 0;
  min-width: 0;
  z-index: 3;
  display: grid;
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
  place-items: center;
  overflow: hidden;
  background: #030a11d9;
  contain: layout paint;
  transform: translateZ(0);
}
.dashboard-dialog {
  width: min(500px, 100% - 32px);
  max-height: calc(100% - 32px);
  min-width: 0;
  border-radius: 20px;
  border: 1px solid var(--border);
  padding: clamp(15px, 4cqw, 23px);
  background: var(--surface);
  color: var(--text);
  display: flex;
  flex-direction: column;
  gap: 16px;
  overflow-wrap: anywhere;
  outline: none;
  h2 {
    font-size: clamp(22px, 4.67cqw, 28px);
    line-height: 1.43;
  }
  .dashboard-scroll {
    overflow: auto;
    min-height: 0;
    font-size: clamp(16px, 3.34cqw, 20px);
    color: var(--muted);
    line-height: 1.45;
    white-space: pre-wrap;
    &:not(.dashboard-log) {
      word-break: break-all;
    }
    &.dashboard-log {
      height: 300px;
      contain: layout paint;
    }
    > div + div {
      margin-top: 12px;
    }
  }
  button {
    border-radius: 12px;
    background: var(--blue);
    color: var(--on-blue);
    font-size: clamp(17px, 3.67cqw, 22px);
    font-weight: 700;
    min-height: clamp(52px, 13.34cqh, 80px);
    flex-shrink: 0;
    &.dashboard-action {
      &.compact {
        min-height: 64px;
      }
      background: var(--surface);
      color: var(--text);
      border: 1px solid var(--border);
      font-weight: 400;
      &:disabled {
        opacity: 0.45;
      }
      &:active {
        background: var(--raised);
      }
    }
    &.dashboard-danger {
      color: var(--red);
      border: 1px solid var(--red);
      background: var(--danger-bg, #35242c);
      font-weight: 400;
      &:disabled {
        opacity: 0.42;
      }
      &:active {
        background: var(--danger-down, #55313c);
      }
    }
    &:active {
      background: var(--blue-down, #4298e9);
    }
  }
}
@container (max-height:420px) {
  .tt-phone.tt-landscape .dashboard-dialog {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: auto minmax(0, 1fr) auto;
    width: min(500px, 100% - 16px);
    max-height: calc(100% - 12px);
    padding: 10px 12px;
    gap: 6px;
    h2,
    .dashboard-scroll,
    button:only-of-type {
      grid-column: 1/-1;
    }
    h2 {
      font-size: 18px;
      line-height: 24px;
    }
    .dashboard-scroll {
      font-size: 15px;
      line-height: 1.35;
      word-break: normal;
      &.dashboard-log {
        height: auto;
      }
    }
    button,
    button.dashboard-action.compact {
      min-height: 42px;
      font-size: 15px;
      line-height: 1.2;
      padding: 4px;
    }
  }
}
@container (max-height:500px) and (max-width:370px) {
  .tt-phone.tt-portrait .dashboard-dialog {
    padding: 12px;
    gap: 8px;
    .dashboard-scroll {
      word-break: normal;
    }
    button {
      min-height: 48px;
    }
  }
}
</style>
