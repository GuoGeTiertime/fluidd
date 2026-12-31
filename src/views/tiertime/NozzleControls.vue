<template>
  <section class="nozzle-controls">
    <div class="nozzle-readings">
      <div
        class="nozzle-tiles"
        :class="{ dense: landscape && tools.length > size }"
      >
        <heat-tile
          v-for="item in visibleRows"
          :key="item.key"
          :tile="item"
          :caption="heatCaption(item, landscape)"
          :enabled="safe && !pending"
          :live="live"
          :printer-key="printerKey"
          @apply="applyHeat"
        />
      </div>
      <panel-pager
        v-if="landscape && tools.length > size"
        v-model="page"
        :size="size"
        :count="tools.length"
      />
    </div>
    <div class="feed-controls">
      <div class="feed-line">
        <button
          v-if="tools.length > 1 && !multiple"
          type="button"
          class="tool-select"
          :disabled="pending || singleTool"
          @click="nextTool"
          >{{ landscape ? ui.nozzle : ui.viewNozzle }} T{{ tool }} ▾</button
        >
        <div
          class="feed-notice"
          role="status"
        >
          {{
            problem(tool) ||
            (macro ? ui.operationHint : ui.minExtrude + ' · ' + minExtrusion(tool) + ' °C')
          }}
          <button
            v-if="canSetup"
            type="button"
            @click="$emit('setup')"
            >{{ ui.materialTemp }} ›</button
          >
        </div>
      </div>
      <div class="feed-steps">
        <button
          v-for="step in lengths"
          :key="step"
          type="button"
          :aria-pressed="step === length"
          :disabled="pending || step > limit(tool)"
          @click="length = step"
          >{{ step }} mm</button
        >
      </div>
      <div class="feed-actions">
        <template v-if="multiple">
          <button
            v-for="(index, i) in tools"
            :key="index"
            type="button"
            :class="{ 'main-key': i === 0 }"
            :disabled="!command(index, false)"
            @click="move(index, false)"
            >{{ ui.load }} {{ index + 1 }}</button
          >
        </template>
        <template v-else>
          <button
            type="button"
            class="main-key"
            :disabled="!command(tool, false)"
            @click="move(tool, false)"
            >{{ ui.load }} T{{ tool }}</button
          >
          <button
            v-if="!buffered"
            type="button"
            :disabled="!command(tool, true)"
            @click="move(tool, true)"
            >{{ ui.unload }} T{{ tool }}</button
          >
        </template>
      </div>
    </div>
  </section>
</template>
<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import ControlMixin from './ControlMixin'
import { feedLengths, hardwareLimit, integer, numberValue, record, toolKey } from './controls'
import { bufferRows, feedMacro, routeReady } from './feeds'
import HeatTile from './HeatTile.vue'

import PanelPager from './PanelPager.vue'
import { visiblePage } from './thermalLayout'

@Component({ components: { HeatTile, PanelPager } })
export default class NozzleControls extends ControlMixin {
  @Prop({ type: Number, required: true }) readonly tool!: number
  @Prop({ type: Boolean, required: true }) readonly landscape!: boolean
  @Prop({ type: Object, required: true }) readonly localTemperatures!: Record<
    number,
    number | undefined
  >
  private resize?: ResizeObserver
  page = 0
  short = false
  get multiple() {
    return !this.landscape && this.buffered && this.tools.length === 2
  }
  get size() {
    return this.short ? 1 : 2
  }
  get visibleTools() {
    if (!this.landscape) return this.tools
    const start = visiblePage(this.tools.length, this.size, this.page) * this.size
    return this.tools.slice(start, start + this.size)
  }
  get visibleRows() {
    return this.visibleTools.flatMap(index =>
      this.heatRows.filter(item => item.key === toolKey(index))
    )
  }
  get canSetup() {
    return this.feedAllowed && (this.macro || this.buffered) && !!this.problem(this.tool)
  }
  mounted() {
    this.resize = new ResizeObserver(() => {
      this.short = this.$el.clientHeight < 360
    })
    this.resize.observe(this.$el)
    this.followTool()
  }
  beforeDestroy() {
    this.resize?.disconnect()
  }
  @Watch('tool')
  @Watch('size')
  @Watch('printerKey')
  followTool() {
    this.page = Math.floor(Math.max(0, this.tools.indexOf(this.tool)) / this.size)
  }
  nextTool() {
    if (!this.pending && !this.singleTool) {
      this.$emit('select', this.tools[(this.tools.indexOf(this.tool) + 1) % this.tools.length])
    }
  }

  readonly toolKey = toolKey
  readonly lengths = feedLengths
  length = 50

  temperature(tool: number) {
    const slot = this.activeSlot(tool)
    if (slot == null) return
    return this.materials.supported
      ? numberValue(record(this.materials.profiles[slot]).extrude)
      : this.localTemperatures[tool]
  }
  get macro() {
    return this.supports('UI_EXTRUDE') || this.supports('UI_WITHDRAW')
  }
  limit(tool: number) {
    return numberValue(this.toolConfig(tool).max_extrude_only_distance) ?? 50
  }
  maximum(tool: number) {
    return hardwareLimit(toolKey(tool), this.toolConfig(tool))
  }
  path(tool: number) {
    return bufferRows(this.machine).find(row => row.tool === tool)
  }
  problem(tool: number) {
    if (!this.feedAllowed || !this.tools.includes(tool)) return this.ui.busy
    if (this.singleTool && tool !== 0) return this.ui.singleMode
    if (
      this.buffered &&
      (!routeReady(bufferRows(this.machine), tool) || this.activeSlot(tool) === undefined)
    ) {
      return this.ui.bufferUnknown
    }
    if (this.macro) {
      if (this.materials.supported && !this.materials.ready) return this.ui.waiting
      if (!integer(this.temperature(tool), this.minExtrusion(tool), this.maximum(tool))) {
        return this.ui.profileMissing
      }
    } else {
      if (tool !== this.activeTool) return this.ui.useActive
      if (!this.extruderReady || this.extruderDisconnected) return this.ui.cold
    }
    return ''
  }
  command(tool: number, retract: boolean) {
    if (
      this.problem(tool) ||
      (retract && this.buffered) ||
      !this.lengths.includes(this.length) ||
      this.length > this.limit(tool)
    ) {
      return
    }
    if (this.macro) {
      const temperature = this.temperature(tool)
      if (!this.supports(retract ? 'UI_WITHDRAW' : 'UI_EXTRUDE') || temperature === undefined) {
        return
      }
      return feedMacro(
        tool,
        temperature,
        this.length,
        retract,
        this.minExtrusion(tool),
        this.maximum(tool)
      )
    }
    const speed = Math.min(5, this.maxExtrudeSpeed)
    if (!Number.isFinite(speed) || speed <= 0 || this.buffered) return
    const amount = this.length * (retract ? -1 : 1)
    return (
      'SAVE_GCODE_STATE NAME=_tt_feed\nM83\nG1 E' +
      amount +
      ' F' +
      speed * 60 +
      '\nRESTORE_GCODE_STATE NAME=_tt_feed'
    )
  }
  move(tool: number, retract: boolean) {
    const identity = () =>
      JSON.stringify([
        this.tool,
        tool,
        this.activeSlot(tool),
        this.path(tool)?.name,
        this.path(tool)?.active
      ])
    const previous = identity()
    const info =
      (retract ? this.ui.unload : this.ui.load) +
      ' T' +
      tool +
      ' · ' +
      this.length +
      ' mm' +
      (this.macro ? ' · ' + this.temperature(tool) + ' °C' : '')
    this.runChecked(
      () => (previous === identity() ? this.command(tool, retract) : undefined),
      info + '\n' + this.ui.feedConfirm
    )
  }
}
</script>
<style scoped lang="scss">
.nozzle-controls {
  flex: 1;
  min-height: 0;
  max-width: 1152px;
  display: grid;
  grid-template-columns: minmax(0, min(40%, 400px)) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  gap: var(--tile-gap);
  padding: var(--inset);
}
.nozzle-readings {
  display: flex;
  flex-direction: column;
  gap: var(--tile-gap);
  min-width: 0;
  overflow: auto;
  scrollbar-width: thin;
}
.nozzle-tiles {
  display: grid;
  gap: var(--tile-gap);
  min-width: 0;
  grid-auto-rows: minmax(104px, 180px);
}
.nozzle-tiles.dense {
  min-height: 104px;
}
.tt-pager {
  flex: 0 0 var(--pager-size);
}
.feed-controls {
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-self: start;
  padding: 12px;
  background: var(--panel);
  border-radius: 12px;
  min-width: 0;
  max-height: 100%;
  overflow: auto;
  scrollbar-width: thin;
  button {
    font-size: 22px;
    font-weight: 400;
    min-height: 0;
    line-height: 1.2;
    padding: 4px;
  }
}
.feed-line {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 80px;
}
.tool-select {
  width: min(40%, 190px);
  height: 64px;
  flex: none;
}
.feed-notice {
  flex: 1;
  font-size: 17px;
  overflow: auto;
  max-height: 88px;
  scrollbar-width: thin;
  color: var(--amber);
  overflow-wrap: anywhere;
  button {
    display: inline-block;
    font-size: 16px;
    border: none;
    color: var(--blue);
    padding: 0 6px;
    background: none;
  }
}
.feed-actions,
.feed-steps {
  display: flex;
  gap: var(--tile-gap);
  height: 64px;
  flex: none;
  button {
    flex: 1;
  }
}
.feed-actions {
  height: 96px;
}
.tt-landscape .feed-steps button[aria-pressed='true'] {
  background: var(--blue);
  color: var(--on-blue);
  font-weight: 600;
}
.tt-portrait .nozzle-controls {
  display: flex;
  flex-direction: column;
  padding-block: 12px;
  .nozzle-readings {
    flex: 1;
    min-height: 80px;
  }
  .nozzle-tiles {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-auto-rows: 128px;
  }
  .feed-controls {
    width: 100%;
    gap: 12px;
    background: transparent;
    padding: 0;
    flex: none;
  }
  .feed-line {
    flex-direction: column;
    align-items: stretch;
    min-height: 48px;
  }
  .feed-notice {
    font-size: 20px;
  }
  .tool-select {
    width: 100%;
  }
  .feed-steps {
    order: 1;
  }
  .feed-actions {
    height: 80px;
  }
}
@container (max-width:519px) or (max-height:540px) {
  .feed-controls button {
    font-size: 17px;
  }
  .feed-controls .feed-notice {
    font-size: 15px;
  }
  .feed-line {
    min-height: 64px;
  }
  .tool-select,
  .feed-steps {
    height: 50px;
  }
  .feed-actions,
  .tt-portrait .nozzle-controls .feed-actions {
    height: 56px;
  }
  .tt-portrait .nozzle-controls {
    .nozzle-tiles {
      grid-auto-rows: 104px;
    }
    .feed-controls,
    .feed-line {
      gap: 8px;
    }
    .feed-notice {
      font-size: 15px;
    }
  }
}
@container (max-width:474px) {
  .tt-portrait .nozzle-controls .nozzle-tiles {
    grid-template-columns: 1fr;
  }
}
</style>
