<template>
  <section
    class="cal-frame"
    :class="{ 'tool-frame': diagnostics, 'tool-static': fixedHeader }"
  >
    <header
      class="cal-path"
      :inert="$slots.keypad ? '' : null"
    >
      <div>
        <small v-if="!hidePath"
          >{{ ui.maintenance }} / {{ ui.calibrationTitle }} /
          {{ diagnostics ? ui.diagnostics : ui.calibration }}</small
        >
        <h1>{{ title }}</h1>
        <small v-if="subtitle && !fixedHeader">{{ subtitle }}</small>
      </div>
      <button
        type="button"
        :disabled="backDisabled"
        @click="$emit('back')"
        >{{ ui.back }}</button
      >
    </header>
    <small
      v-if="fixedHeader"
      class="tool-subtitle"
      >{{ subtitle }}</small
    >
    <div
      ref="viewport"
      class="cal-viewport"
      :inert="$slots.keypad ? '' : null"
      @scroll.passive="scrolled = true"
    >
      <slot />
    </div>
    <footer
      v-if="$slots.actions"
      class="cal-footer"
      :inert="$slots.keypad ? '' : null"
    >
      <slot name="actions" />
    </footer>
    <slot name="keypad" />
  </section>
</template>

<script lang="ts">
import { Component, Prop, Vue, Watch } from 'vue-property-decorator'
import { panelLabels } from './panelLabels'

@Component
export default class CalibrationFrame extends Vue {
  @Prop({ type: String, required: true }) readonly title!: string
  @Prop({ type: String, default: '' }) readonly subtitle!: string
  @Prop(Boolean) readonly hidePath!: boolean
  @Prop(Boolean) readonly diagnostics!: boolean
  @Prop(Boolean) readonly fixedHeader!: boolean
  @Prop(Boolean) readonly backDisabled!: boolean
  @Prop({ type: Boolean, default: true }) readonly active!: boolean
  scrolled = false
  @Watch('active')
  resetScroll() {
    if (this.active || !this.scrolled) return
    this.scrolled = false
    const viewport = this.$refs.viewport
    if (viewport instanceof HTMLElement) viewport.scrollTop = 0
  }
  get ui() {
    return panelLabels(this.$i18n.locale)
  }
}
</script>
