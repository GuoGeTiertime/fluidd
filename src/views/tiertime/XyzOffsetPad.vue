<template>
  <calibration-pad
    :key="axis"
    :title="title"
    :context="hint"
    :initial="initial"
    :min="axis === 'z' ? -20 : -50"
    :max="axis === 'z' ? 40 : 50"
    kind="offset"
    :wide="wide"
    :action="axis === 'x' ? words.next : words.write"
    @apply="apply"
    @close="$emit('close')"
  />
</template>
<script lang="ts">
import { Component, Prop, Vue } from 'vue-property-decorator'
import CalibrationPad from './CalibrationPad.vue'
import { languageId } from './settingsLabels'
import locales from './xyzLocales.json'
import type { OffsetDraft } from './xyzOffset'

@Component({ components: { CalibrationPad } })
export default class XyzOffsetPad extends Vue {
  @Prop({ type: Object, required: true }) readonly draft!: OffsetDraft
  @Prop(Boolean) readonly wide!: boolean
  x: number | null = null
  get words() {
    return locales[languageId(this.$i18n.locale)]
  }
  get axis() {
    return this.draft.mode === 'writeZ' ? 'z' : this.x === null ? 'x' : 'y'
  }
  get title() {
    return this.axis === 'x'
      ? this.words.writeXTitle
      : this.axis === 'y'
        ? this.words.writeYTitle
        : this.words.writeZTitle
  }
  get hint() {
    return this.axis === 'x'
      ? this.words.hintX
      : this.axis === 'y'
        ? this.words.hintY.replace('%1', this.x?.toFixed(2) ?? '')
        : this.words.hintZ
  }
  get initial() {
    return Number(this.draft[this.axis].toFixed(3))
  }
  apply(value: number) {
    if (this.axis === 'x') {
      this.x = Math.round(value * 100) / 100
      return
    }
    this.$emit('save', { ...this.draft, x: this.x ?? this.draft.x, [this.axis]: value })
  }
}
</script>
