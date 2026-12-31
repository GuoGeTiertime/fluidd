<template>
  <div
    class="tt-busy-shade"
    @keydown.esc.prevent.stop="!locked && $emit('close')"
  >
    <section
      ref="panel"
      class="tt-busy-box"
      :class="{ 'operation-danger': danger }"
      tabindex="-1"
      role="dialog"
      :aria-label="title"
      aria-modal="true"
    >
      <h2>{{ title }}</h2>
      <div
        v-if="message"
        role="status"
        >{{ message }}</div
      >
      <div
        v-if="!error"
        class="wait-wheel"
        aria-hidden="true"
      >
        <span v-if="!retry || locked"
          ><i
            v-for="n in 10"
            :key="n"
            :style="{
              transform: 'rotate(' + n * 36 + 'deg) translateY(-22px)',
              opacity: 0.12 + n * 0.07
            }"
        /></span>
      </div>
      <div
        v-if="cancel || retry || back"
        class="operation-actions"
        :class="{ horizontal: wide }"
      >
        <button
          v-if="cancel || retry"
          :disabled="locked"
          type="button"
          class="cancelAction"
          @click="$emit(retry ? 'retry' : 'close')"
          >{{ retry || cancel }}</button
        >
        <button
          type="button"
          :class="{ primaryAction: primary }"
          :disabled="locked"
          @click="$emit(primary || retry ? 'accept' : 'close')"
          >{{ back }}</button
        >
      </div>
    </section>
  </div>
</template>
<script lang="ts">
import { Component, Prop, Vue } from 'vue-property-decorator'

@Component
export default class PanelWaiting extends Vue {
  @Prop({ type: String, required: true }) readonly title!: string
  @Prop({ type: String, required: true }) readonly message!: string
  @Prop({ type: String, required: true }) readonly back!: string
  @Prop(Boolean) readonly error!: boolean
  @Prop(Boolean) readonly locked!: boolean
  @Prop({ type: String, default: '' }) readonly retry!: string
  @Prop(Boolean) readonly primary!: boolean
  @Prop(Boolean) readonly danger!: boolean
  @Prop(Boolean) readonly wide!: boolean
  @Prop({ type: String, default: '' }) readonly cancel!: string
  mounted() {
    const panel = this.$refs.panel as HTMLElement
    panel.focus({ preventScroll: true })
  }
}
</script>
<style scoped lang="scss">
.tt-busy-shade {
  grid-area: 1/1/-1/-1;
  display: grid;
  place-items: center;
  z-index: 8;
  min-width: 0;
  min-height: 0;
  background: #0008;
  overflow: hidden;
}
.calibration-operation .tt-busy-box {
  h2:lang(en) {
    letter-spacing: -0.025em;
  }
  [role='status'] {
    line-height: 2.025;
    white-space: pre-line;
    word-break: break-all;
  }
  button {
    min-height: clamp(56px, 13.34vh, 80px);
  }
}
.tt-busy-box {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: min(500px, 100% - 48px);
  max-height: calc(100% - 48px);
  overflow: auto;
  overflow-wrap: anywhere;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 20px;
  outline: none;
  padding: clamp(15px, 4cqw, 23px);
  font-size: clamp(16px, 3.34cqw, 20px);
  line-height: 2.05;
  color: var(--muted);
  h2 {
    color: var(--text);
    font-size: clamp(22px, 4.67cqw, 28px);
    line-height: 1.43;
  }
  .operation-actions {
    display: grid;
    gap: 12px;
    flex: none;
    &.horizontal {
      grid-auto-flow: column;
      grid-auto-columns: 1fr;
    }
  }
  button {
    flex: none;
    min-height: clamp(56px, 13.34cqh, 80px);
    border-radius: 12px;
    border: 1px solid var(--border);
    color: var(--text);
    font-size: clamp(18px, 3.67cqw, 22px);
    line-height: 1.15;
  }
  button:disabled {
    opacity: 0.44;
  }
  .primaryAction {
    background: var(--blue);
    border-color: var(--blue);
    color: var(--on-blue, #071e33);
    font-weight: 700;
    &:active {
      background: var(--blue-down, #4298e9);
    }
  }
  &.operation-danger {
    [role='status']:lang(en) {
      letter-spacing: -0.038em;
      word-break: normal;
      overflow-wrap: anywhere;
    }
    h2,
    [role='status'] {
      color: var(--red);
      font-weight: 700;
      word-break: break-all;
    }
    .primaryAction {
      border-color: var(--red);
      background: var(--danger-bg, #35242c);
      color: var(--red);
      font-weight: 400;
      &:active {
        background: var(--danger-down, #55313c);
      }
    }
  }
  .wait-wheel {
    height: 64px;
    flex: none;
    display: grid;
    place-items: center;
    span {
      width: 52px;
      height: 52px;
      position: relative;
      animation: print-wheel 1s steps(10, end) infinite;
    }
    i {
      position: absolute;
      width: 8px;
      height: 8px;
      top: 22px;
      left: 22px;
      border-radius: 50%;
      background: var(--muted);
    }
  }
}
@keyframes print-wheel {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .tt-busy-box .wait-wheel span {
    animation: none;
  }
}
</style>
