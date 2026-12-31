<template>
  <div
    :inert="!active ? '' : null"
    :aria-hidden="!active"
    class="tool-readings"
    :class="{ 'tool-wide': sheet.landscape }"
    @scroll.passive="scrolled = true"
  >
    <div
      v-if="!sheet.landscape && sheet.tab === 0"
      class="tool-limits"
    >
      <small>{{ ui.endstops }}</small>
      <div
        v-for="axis in sheet.axes"
        :key="axis.label"
        ><span>{{ axis.label }}</span><small>{{ axis.value }}</small></div
      >
    </div>
    <div
      v-if="!sheet.landscape && sheet.tab === 2 && sheet.feeders.length"
      class="tool-feeders"
    >
      <section
        v-for="feeder in sheet.feeders"
        :key="feeder.key"
      >
        <h3>{{ feeder.title }}</h3>
        <div
          v-for="line in feeder.lines"
          :key="line[0]"
          ><small>{{ line[0] }}</small><span>{{ line[1] }}</span></div
        >
      </section>
    </div>
    <div
      v-else-if="sheet.count"
      class="tool-grid"
      :style="
        sheet.landscape
          ? { maxHeight: Math.ceil(Math.min(sheet.pageSize, sheet.count) / 2) * 160 + 24 + 'px' }
          : undefined
      "
    >
      <button
        v-for="row in sheet.visibleRows"
        :key="row.key"
        type="button"
        :data-reading="row.key"
        :aria-label="row.label + ' · ' + row.value"
        @click="active && $emit('read', row)"
      >
        <small>{{ row.label }}</small><span>{{ row.value }}</span>
      </button>
    </div>
    <small
      v-else-if="sheet.landscape || sheet.tab !== 0"
      class="no-tool-data"
      >{{ ui.noReadings }}</small
    >
    <panel-pager
      v-if="sheet.landscape && sheet.count > sheet.pageSize"
      :value="sheet.pageIndex"
      :count="sheet.count"
      :size="sheet.pageSize"
      @input="active && $emit('page', $event)"
    />
    <button
      v-if="sheet.canTare"
      type="button"
      class="tare-probe"
      :disabled="!sheet.ready"
      @click="active && $emit('tare')"
      >{{ ui.tareProbe }}</button
    >
  </div>
</template>
<script lang="ts">
import { Component, Prop, Vue, Watch } from 'vue-property-decorator'
import { panelLabels } from './panelLabels'
import PanelPager from './PanelPager.vue'

export type Reading = { key: string; label: string; value: string }
export type SensorSheet = {
  tab: number
  landscape: boolean
  count: number
  pageSize: number
  pageIndex: number
  axes: Reading[]
  feeders: { key: string; title: string; lines: string[][] }[]
  visibleRows: Reading[]
  canTare: boolean
  ready: boolean
}
@Component({ components: { PanelPager } })
export default class ToolReadings extends Vue {
  @Prop({ type: Object, required: true }) readonly sheet!: SensorSheet
  @Prop({ type: Boolean, required: true }) readonly active!: boolean
  get ui() {
    return panelLabels(this.$i18n.locale)
  }
  scrolled = false
  @Watch('active')
  @Watch('sheet.tab')
  resetScroll() {
    if (!this.scrolled) return
    this.scrolled = false
    this.$el.scrollTop = 0
  }
}
</script>
