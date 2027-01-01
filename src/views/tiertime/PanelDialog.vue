<template>
  <v-dialog
    :value="true"
    :max-width="variant ? 500 : width"
    :content-class="isConfirmation ? 'tt-confirm-panel' : ''"
    :overlay-color="isConfirmation ? '#000' : variant ? '#101923' : undefined"
    :transition="false"
    :overlay-opacity="variant === 'reading' ? 0.9 : 0.5"
    @input="!$event && $emit('close')"
  >
    <section
      class="tt-pad tt-prompt"
      :class="{
        'tt-operation': variant,
        'tt-sensor-state': sensorState,
        'tt-confirm': isConfirmation
      }"
      role="alertdialog"
      aria-modal="true"
      :aria-label="title"
      @keydown.esc.stop="$emit('close')"
    >
      <h2>{{ title }}</h2>
      <p v-if="message">{{ message }}</p>
      <slot />
      <footer>
        <button
          v-if="cancel"
          type="button"
          @click="$emit('close')"
          >{{ cancel }}</button
        >
        <button
          type="button"
          :class="{ 'main-key': variant !== 'reading' }"
          :disabled="disabled"
          @click="$emit('accept')"
          >{{ accept }}</button
        >
      </footer>
    </section>
  </v-dialog>
</template>
<script lang="ts">
import { Component, Prop, Vue } from 'vue-property-decorator'

@Component
export default class PanelDialog extends Vue {
  @Prop({ type: String, required: true }) readonly title!: string
  @Prop({ type: String, required: true }) readonly accept!: string
  @Prop({ type: String, default: '' }) readonly cancel!: string
  @Prop({ type: String, default: '' }) readonly message!: string
  @Prop({ type: Number, default: 480 }) readonly width!: number
  @Prop(Boolean) readonly sensorState!: boolean
  @Prop(Boolean) readonly disabled!: boolean
  @Prop({ type: String, default: '' }) readonly variant!: '' | 'reading' | 'operation' | 'confirm'

  // Settings, maintenance and printer actions use the same touch confirmation.
  get isConfirmation() {
    return this.variant === 'operation' || this.variant === 'confirm'
  }
}
</script>
<style scoped lang="scss">
.tt-pad.tt-prompt {
  display: grid;
  gap: 20px;
  padding: 20px;
  text-align: center;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--surface);
  font-family: 'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif;
  overflow-wrap: anywhere;
  h2 {
    font-size: 22px;
  }
  p {
    font-size: 18px;
    line-height: 1.5;
    white-space: pre-line;
    text-wrap: balance;
    margin: 0;
  }
  footer {
    display: flex;
    gap: 12px;
  }
  footer button {
    flex: 1;
    min-height: clamp(48px, 7vh, 64px);
    font-size: 20px;
    transition: none;
  }
}
.tt-pad.tt-prompt.tt-operation {
  gap: 12px;
  padding: 23px;
  border-radius: 20px;
  text-align: left;
  h2 {
    font-size: 28px;
  }
  p {
    font-size: 20px;
    color: var(--muted);
    line-height: 1.4;
    text-wrap: wrap;
    max-height: min(420px, 40vh);
    overflow: auto;
  }
  footer button {
    height: 80px;
    min-height: 80px;
    font-weight: 400;
    font-size: 22px;
  }
  footer .main-key {
    font-weight: 600;
  }
  @media (orientation: portrait) and (min-height: 648px) {
    footer {
      flex-direction: column;
    }
    footer button {
      flex: none;
      width: 100%;
    }
  }
}
.tt-pad.tt-operation.tt-sensor-state {
  min-height: min(320px, calc(100dvh - 48px));
  grid-template-rows: auto 1fr auto;
  p {
    line-height: 2;
    white-space: pre-wrap;
  }
}
@media (max-width: 480px), (max-height: 530px) {
  .tt-pad.tt-prompt {
    gap: 12px;
    padding: 14px;
    p,
    footer button {
      font-size: 16px;
    }
  }
}
.tt-pad.tt-prompt.tt-confirm {
  grid-template-columns: minmax(0, 1fr);
  padding: clamp(15px, 4vw, 24px);
  border: none;
  outline: 1px solid var(--border);
  outline-offset: -1px;
  h2 {
    font-size: clamp(21px, 4.67vw, 28px);
    line-height: 1.42857;
    max-height: 80px;
    overflow: auto;
    letter-spacing: -0.025em;
  }
  p {
    font-size: clamp(16px, 3.34vw, 20px);
    line-height: 2.03;
    word-break: break-all;
    max-height: clamp(48px, 100dvh - 316px, 180px);
    overscroll-behavior: contain;
  }
  footer button {
    font-size: clamp(17px, 3.67vw, 22px);
    min-height: clamp(56px, 13.34dvh, 80px);
    height: auto;
    border-radius: 12px;
  }
  @media (orientation: portrait) and (min-height: 648px) {
    h2 {
      max-height: 120px;
    }
    p {
      max-height: clamp(80px, 100dvh - 484px, 420px);
    }
  }
}
</style>
