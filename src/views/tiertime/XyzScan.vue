<template>
  <calibration-frame
    class="xyz-page xyz-scan"
    hide-path
    :title="words.scanTitle"
    :subtitle="words.scanHint"
    @back="$emit('back')"
  >
    <div class="scan-fields">
      <button
        v-for="name in names"
        :key="name"
        :data-field="name"
        type="button"
        class="cal-field"
        @click="field = name"
      >
        <small>{{ words[name] }}</small>
        <span>{{ settings[name].toFixed(2) }} mm</span>
      </button>
    </div>
    <template #actions>
      <button
        type="button"
        class="xyz-action main-key"
        :disabled="!ready"
        @click="$emit('start')"
        >{{ words.startScan }}</button
      >
    </template>
    <template
      v-if="field"
      #keypad
    >
      <calibration-pad
        :title="title"
        :initial="settings[field]"
        :min="field === 'interval' ? 0.05 : 0.1"
        :max="field === 'interval' ? 2 : 30"
        :context="field === 'interval' ? '' : words.scanHint"
        :action="words.ok"
        unit="mm"
        decimal
        @apply="apply"
        @close="field = null"
      />
    </template>
  </calibration-frame>
</template>
<script lang="ts">
import { Component, Prop, Vue } from 'vue-property-decorator'
import CalibrationFrame from './CalibrationFrame.vue'
import CalibrationPad from './CalibrationPad.vue'
import { languageId } from './settingsLabels'
import type { Scan } from './xyzCalibration'
import locales from './xyzLocales.json'

const names = ['high', 'low', 'interval'] as const
@Component({ components: { CalibrationFrame, CalibrationPad } })
export default class XyzScan extends Vue {
  @Prop({ type: Object, required: true }) readonly settings!: Scan
  @Prop(Boolean) readonly ready!: boolean
  readonly names = names
  field: (typeof names)[number] | null = null
  get words() {
    return locales[languageId(this.$i18n.locale)]
  }
  get title() {
    return this.field === 'interval'
      ? this.words.intervalTitle
      : this.field === 'high'
        ? this.words.highTitle
        : this.words.lowTitle
  }
  apply(value: number) {
    if (!this.field) return
    this.$emit('change', { ...this.settings, [this.field]: value })
    this.field = null
  }
}
</script>
<style scoped lang="scss">
.scan-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--cal-gap);
}
.tt-portrait .xyz-scan {
  .scan-fields {
    grid-template-columns: minmax(0, 1fr);
  }
  button.xyz-action {
    width: 100%;
  }
}
</style>
