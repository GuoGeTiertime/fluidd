<template>
  <v-dialog
    :value="true"
    fullscreen
    hide-overlay
    :transition="false"
    @input="!$event && $emit('close')"
  >
    <section
      class="tt-pad panel-choice"
      :class="{ 'choice-wide': wide, 'choice-local': local, 'choice-large': large }"
      role="dialog"
      aria-modal="true"
      :aria-label="title"
    >
      <h2>{{ title }}</h2>
      <div
        v-if="message"
        class="choice-message"
        >{{ message }}</div
      >
      <div class="choice-options">
        <button
          v-for="(option, index) in options"
          :key="index"
          type="button"
          :aria-pressed="selected === index"
          @click="$emit('choose', index)"
          >{{ option }}</button
        >
      </div>
      <button
        class="choice-cancel"
        type="button"
        @click="$emit('close')"
        >{{ cancel }}</button
      >
    </section>
  </v-dialog>
</template>
<script lang="ts">
import { Component, Prop, Vue } from 'vue-property-decorator'
import { isPanel } from './panelSession'

@Component
export default class PanelChoice extends Vue {
  @Prop({ type: String, required: true }) readonly title!: string
  @Prop({ type: String, default: '' }) readonly message!: string
  @Prop({ type: Array, required: true }) readonly options!: string[]
  @Prop({ type: String, required: true }) readonly cancel!: string
  @Prop({ type: Number, default: -1 }) readonly selected!: number
  @Prop(Boolean) readonly wide!: boolean
  @Prop(Boolean) readonly large!: boolean
  get local() {
    return isPanel(this.$route.query.panel)
  }
}
</script>
<style scoped lang="scss">
.tt-pad.panel-choice {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: clamp(14px, 4vw, 24px);
  background: var(--overlay, #101923e6);
  gap: 12px;
  font-family: 'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif;
  h2 {
    font-size: clamp(22px, 4.67vw, 28px);
    font-weight: 400;
    line-height: 1.43;
    margin: 0;
  }
  .choice-message {
    font-size: clamp(16px, 3.34vw, 20px);
    line-height: 1.45;
    color: var(--amber);
  }
  button {
    display: block;
    width: 100%;
    min-height: clamp(52px, 10.67vw, 64px);
    background: var(--surface);
    border: 1px solid var(--border);
    font-size: clamp(16px, 3.67vw, 22px);
    border-radius: 12px;
    color: var(--text);
    touch-action: manipulation;
    overflow-wrap: anywhere;
    &:active {
      background: var(--raised);
    }
    &[aria-pressed='true'] {
      background: var(--blue);
      border-color: var(--blue);
      color: var(--on-blue, #071e33);
      font-weight: 700;
    }
  }
  .choice-options {
    flex: 1;
    min-height: 0;
    overflow: auto;
    button {
      max-width: 600px;
    }
    button + button {
      margin-top: 12px;
    }
  }
  &.choice-large .choice-options button {
    min-height: clamp(56px, 13.34vw, 80px);
    font-weight: 400;
  }
  .choice-cancel {
    min-height: clamp(56px, 13.34vw, 80px);
  }
  &.choice-wide .choice-cancel {
    max-width: 224px;
    align-self: flex-end;
  }
  // Keep the stop key accessible above detached Vuetify overlays.
  &.choice-local:not(.choice-wide) .choice-cancel {
    width: calc(100% - 16.667vw);
  }
}
@media (max-width: 599.98px) {
  .tt-pad.panel-choice:not(.choice-local) .choice-cancel {
    width: calc(100% - 50px);
    align-self: flex-end;
  }
}
</style>
