<template>
  <panel-number
    :wide="wide"
    :title="heading"
    :message="hint"
    :min="min"
    :max="max"
    :initial="Math.max(min, Math.min(initial, max))"
    :accept="kind === 'pid' ? words.start : action"
    :decimals="precision"
    @apply="$emit('apply', $event)"
    @close="close"
  />
</template>
<script lang="ts">
import { Component, Prop, Vue, Watch } from 'vue-property-decorator'
import locales from './numberLocales.json'
import PanelNumber from './PanelNumber.vue'
import { languageId } from './settingsLabels'

type Kind = 'measurement' | 'pid' | 'capacity' | 'jog' | 'height' | 'scan' | 'offset'

@Component({ components: { PanelNumber } })
export default class CalibrationPad extends Vue {
  @Prop({ type: String, required: true }) readonly kind!: Kind
  @Prop({ type: String, default: '' }) readonly title!: string
  @Prop({ type: Number, required: true }) readonly initial!: number
  @Prop({ type: Number, required: true }) readonly min!: number
  @Prop({ type: Number, required: true }) readonly max!: number
  @Prop({ type: String, default: '' }) readonly action!: string
  @Prop({ type: String, default: '' }) readonly context!: string
  @Prop(Boolean) readonly wide!: boolean
  get words() {
    return locales[languageId(this.$i18n.locale)]
  }
  get heading() {
    if (this.kind === 'measurement' || this.kind === 'pid' || this.kind === 'capacity') {
      return this.words[this.kind]
    }
    return this.title
  }
  get precision() {
    if (this.kind === 'pid' || this.kind === 'capacity') return 0
    if (this.kind === 'jog' || this.kind === 'measurement') return 2
    // Keep the third decimal available for existing XYZ scans and measured offsets.
    return 3
  }
  get hint() {
    if (this.kind === 'measurement') return this.words.unit
    if (this.kind === 'jog' || this.kind === 'height' || this.kind === 'scan') {
      return this.words[this.kind]
    }
    if (this.kind === 'offset') return this.context
    return (
      (this.context ? this.context + ' · ' : '') + this.words.range + this.min + ' ~ ' + this.max
    )
  }
  @Watch('min')
  @Watch('max')
  @Watch('initial')
  close() {
    this.$emit('close')
  }
  mounted() {
    document.addEventListener('visibilitychange', this.close)
  }
  beforeDestroy() {
    document.removeEventListener('visibilitychange', this.close)
  }
}
</script>
