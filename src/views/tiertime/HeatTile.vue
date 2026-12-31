<template>
  <div
    v-if="tile"
    class="heat-wrap"
  >
    <button
      type="button"
      class="temperature-key heat-tile"
      :class="{ readout: !tile.editable }"
      :aria-label="caption"
      :data-heater="tile.key"
      :disabled="!canEdit"
      @click="edit"
    >
      <span class="reading-head">
        <span :title="caption">{{ caption }}</span>
        <small v-if="!tile.editable">{{ tile.linked ? ui.linked : ui.readOnly }}</small>
      </span>
      <span class="reading-value">{{ current }}</span>
      <span class="reading-note"
        >{{ ui.target }} {{ tile.target > 0 ? Math.round(tile.target) + ' °C' : ui.off }}</span
      >
    </button>
    <number-pad
      v-if="editing && canEdit"
      :title="caption"
      :wide="wide"
      :heater="tile.key"
      :min="tile.min"
      :max="tile.max"
      :initial="tile.initial"
      off
      @apply="apply"
      @close="editing = false"
    />
  </div>
</template>
<script lang="ts">
import { Component, Prop, Vue, Watch } from 'vue-property-decorator'
import type { HeatItem } from './controls'
import NumberPad from './NumberPad.vue'
import { panelLabels } from './panelLabels'

@Component({ components: { NumberPad } })
export default class HeatTile extends Vue {
  @Prop({ required: true, type: Object }) readonly tile!: HeatItem
  @Prop({ required: true, type: String }) readonly caption!: string
  @Prop({ required: true, type: String }) readonly printerKey!: string
  @Prop({ type: Boolean, default: false }) readonly autoOpen!: boolean
  @Prop({ type: Object, default: null }) readonly readings!: Record<string, number> | null
  @Prop(Boolean) readonly live!: boolean
  @Prop(Boolean) readonly wide!: boolean
  @Prop(Boolean) readonly enabled!: boolean
  get ui() {
    return panelLabels(this.$i18n.locale)
  }
  get current() {
    const value = this.readings?.[this.tile.key] ?? this.tile.temperature
    return this.live && value != null && Number.isFinite(value) ? value.toFixed(1) + ' °C' : '—'
  }
  editing = false

  get canEdit() {
    return this.enabled && this.tile.editable
  }

  mounted() {
    if (this.autoOpen) {
      this.edit()
      this.$emit('edited')
    }
  }
  @Watch('editing')
  report() {
    this.$emit('editing', this.editing)
  }
  beforeDestroy() {
    if (this.editing) this.$emit('editing', false)
  }
  @Watch('tile.target')
  @Watch('canEdit')
  @Watch('printerKey')
  reset() {
    this.editing = false
  }
  edit() {
    if (this.canEdit) this.editing = true
  }
  apply(value: number) {
    if (!this.editing || !this.canEdit) return
    this.editing = false
    this.$emit('apply', this.tile.key, value)
  }
}
</script>
