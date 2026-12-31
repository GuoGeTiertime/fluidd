<template>
  <v-dialog
    :value="true"
    :max-width="wide ? 720 : 500"
    :persistent="busy"
    :transition="false"
    overlay-color="#000"
    :overlay-opacity="0.725"
    @input="!$event && close()"
  >
    <section
      class="tt-pad tt-action-dialog"
      :class="{ 'action-wide': wide, 'action-danger': danger }"
      role="alertdialog"
      :aria-label="title"
      aria-modal="true"
      @keydown.esc.stop="close"
    >
      <h2>{{ title }}</h2>
      <div class="action-message">{{ message }}</div>
      <slot />
      <div
        v-if="cancel || accept"
        class="action-buttons"
      >
        <button
          v-if="cancel"
          type="button"
          class="action-cancel"
          @click="close"
          >{{ cancel }}</button
        >
        <button
          v-if="accept"
          type="button"
          class="action-accept"
          :disabled="busy || disabled"
          @click="$emit('accept')"
          >{{ accept }}</button
        >
      </div>
    </section>
  </v-dialog>
</template>
<script lang="ts">
import { Component, Prop, Vue } from 'vue-property-decorator'

@Component
export default class PanelActionDialog extends Vue {
  @Prop({ type: String, required: true }) readonly title!: string
  @Prop({ type: String, required: true }) readonly message!: string
  @Prop({ type: String, default: '' }) readonly cancel!: string
  @Prop({ type: String, default: '' }) readonly accept!: string
  @Prop(Boolean) readonly wide!: boolean
  @Prop(Boolean) readonly danger!: boolean
  @Prop(Boolean) readonly busy!: boolean
  @Prop(Boolean) readonly disabled!: boolean
  close() {
    if (!this.busy) this.$emit('close')
  }
}
</script>
<style scoped lang="scss">
.tt-pad.tt-action-dialog {
  border-radius: 20px;
  border: 1px solid var(--border);
  color: var(--text);
  background: var(--surface);
  padding: 23px;
  text-align: left;
  font-family: 'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif;
  overflow-wrap: anywhere;
  h2 {
    font-size: clamp(22px, 4.67vw, 28px);
    line-height: 1.43;
  }
  .action-message {
    color: var(--muted);
    white-space: pre-wrap;
    margin-top: 16px;
    max-height: min(330px, 30vh);
    overflow: auto;
    font-size: clamp(16px, 3.34vw, 20px);
    line-height: 1.95;
  }
  .action-buttons {
    margin-top: 40px;
    display: grid;
    gap: 16px;
  }
  &.action-wide .action-buttons {
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
  }
  button {
    min-height: clamp(58px, 9vh, 80px);
    touch-action: manipulation;
    border-radius: 12px;
    border: 1px solid var(--border);
    color: var(--text);
    font-size: clamp(17px, 3.67vw, 22px);
    line-height: 1.15;
    &:active {
      background: var(--raised);
    }
    &:disabled {
      opacity: 0.42;
    }
  }
  .action-accept {
    background: var(--blue);
    border-color: var(--blue);
    color: var(--on-blue, #071e33);
    font-weight: 700;
    &:active {
      background: var(--blue-down, #4298e9);
    }
  }
  &.action-danger {
    .action-message {
      color: var(--red);
    }
    .action-accept {
      background: var(--danger-bg, #35242c);
      color: var(--red);
      font-weight: 400;
      border-color: var(--red);
      &:active {
        background: var(--danger-down, #55313c);
      }
    }
  }
}
@media (max-height: 700px) {
  .tt-pad.tt-action-dialog .action-buttons {
    margin-top: 16px;
  }
  .tt-pad.tt-action-dialog .action-message {
    line-height: 1.45;
  }
}
</style>
