<template>
  <panel-number
    :wide="wide"
    :title="heading"
    :message="message"
    :accept="capture ? words.apply : words.ok"
    :min="min"
    :max="max"
    :off="off"
    :initial="initial"
    @apply="$emit('apply', $event)"
    @close="$emit('close')"
  />
</template>
<script lang="ts">
import { Component, Prop, Vue, Watch } from 'vue-property-decorator'
import { dryerKey, roomKey } from './controls'
import locales from './numberLocales.json'
import { panelLabels } from './panelLabels'
import PanelNumber from './PanelNumber.vue'
import { nozzleNumber } from './printer'
import { languageId } from './settingsLabels'

@Component({ components: { PanelNumber } })
export default class NumberPad extends Vue {
  @Prop({ required: true, type: String }) readonly title!: string
  @Prop({ required: true, type: Number }) readonly max!: number
  @Prop({ type: Number, default: 0 }) readonly min!: number
  @Prop({ type: Number, default: 0 }) readonly initial!: number
  @Prop({ type: String, default: '' }) readonly heater!: string
  @Prop(String) readonly timer?: 'bed' | 'chamber' | 'duration'
  @Prop(String) readonly capture?: 'interval' | 'duration'
  @Prop(Boolean) readonly off!: boolean
  @Prop(Boolean) readonly wide!: boolean
  get words() {
    return locales[languageId(this.$i18n.locale)]
  }
  get heading() {
    const w = this.words
    if (this.capture) return this.capture === 'interval' ? w.interval : w.captureTime
    if (this.wide && this.timer === 'duration') return w.shortTime
    if (this.timer) return w[this.timer]
    const nozzle = nozzleNumber(this.heater)
    if (nozzle) return (this.wide ? 'T' + (nozzle - 1) + ' · ' : '') + w.hotend
    if (this.heater === 'heater_bed') return w.bedHeat
    if (this.heater === roomKey) return w.chamberHeat
    if (this.heater === dryerKey) return w.dryerHeat
    return this.title
  }
  get message() {
    if (this.capture) return this.capture === 'interval' ? this.words.seconds : this.words.minutes
    if (this.off && this.max < this.min) return panelLabels(this.$i18n.locale).noHeat
    if (this.off && this.min > 1) return panelLabels(this.$i18n.locale).off + ' · 0'
    return this.words.range + (this.off ? 0 : this.min) + ' ~ ' + this.max
  }
  @Watch('max')
  @Watch('min')
  @Watch('initial')
  @Watch('heater')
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
