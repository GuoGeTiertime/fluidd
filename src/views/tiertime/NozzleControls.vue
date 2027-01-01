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
          :wide="landscape"
          :enabled="present && safe && !pending"
          :live="live"
          :printer-key="printerKey"
          @editing="keypad = $event"
          @apply="setTemperature"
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
          >{{ landscape ? words.nozzle + tool + ' ▾' : words.view + tool + words.change }}</button
        >
        <div
          class="feed-notice"
          role="status"
        >
          {{ availability.message }}
        </div>
      </div>
      <div
        v-if="landscape || buffered || tools.length === 1"
        class="feed-steps"
      >
        <button
          v-for="step in lengths"
          :key="step"
          type="button"
          :aria-pressed="step === length"
          :disabled="pending || step > limit(tool)"
          @click="present && (length = step)"
          >{{ step }} mm</button
        >
      </div>
      <div class="feed-actions">
        <template v-if="multiple">
          <button
            v-for="(index, i) in extrusionTools"
            :key="index"
            type="button"
            :class="{ 'main-key': i === 0 }"
            :disabled="!availability.extrude.includes(index)"
            @click="move(index, false)"
            >{{ i ? words.extrude2 : words.extrude1 }}</button
          >
        </template>
        <template v-else>
          <button
            type="button"
            class="main-key"
            :disabled="!availability.extrude.includes(tool)"
            @click="move(tool, false)"
            >{{ words.extrudeT }}{{ tool }}</button
          >
          <button
            v-if="!buffered"
            type="button"
            :disabled="!availability.withdraw"
            @click="move(tool, true)"
            >{{ words.retractT }}{{ tool }}</button
          >
        </template>
      </div>
    </div>
  </section>
</template>
<script lang="ts">
import { Component, Inject, Prop, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import ControlMixin from './ControlMixin'
import {
  feedLengths,
  hardwareLimit,
  integer,
  numberValue,
  record,
  toolKey,
  type HeatItem
} from './controls'
import { bufferRows, feedMacro } from './feeds'
import HeatTile from './HeatTile.vue'
import { finishCommand, type NozzleProgress } from './nozzleProgress'

import nozzleLocales from './nozzleLocales.json'
import { supplyIssue } from './nozzleSupply'
import PanelPager from './PanelPager.vue'
import { languageId } from './settingsLabels'
import { visiblePage } from './thermalLayout'

@Component({ components: { HeatTile, PanelPager } })
export default class NozzleControls extends ControlMixin {
  @Prop({ type: Boolean, required: true }) readonly active!: boolean
  @Prop({ type: Number, required: true }) readonly tool!: number
  @Prop({ type: Boolean, required: true }) readonly landscape!: boolean
  @Prop({ type: Object, required: true }) readonly localTemperatures!: Record<
    number,
    number | undefined
  >
  @Inject('nozzleProgress') readonly progress!: NozzleProgress
  private resize?: ResizeObserver
  page = 0
  short = false
  get words() {
    return nozzleLocales[languageId(this.$i18n.locale)]
  }
  get paths() {
    return bufferRows(this.machine)
  }
  get extrusionTools() {
    return this.tools.filter(t => this.paths.some(row => row.tool === t))
  }
  get multiple() {
    return !this.landscape && this.buffered && this.extrusionTools.length === 2
  }
  get size() {
    return this.short ? 1 : 2
  }
  get visibleTools() {
    if (!this.landscape) return this.tools
    const start = visiblePage(this.tools.length, this.size, this.page) * this.size
    return this.tools.slice(start, start + this.size)
  }
  keypad = false
  hidden = document.hidden
  get present() {
    return this.active && !this.hidden
  }
  visibleRows: HeatItem[] = []
  @Watch('liveRows', { immediate: true })
  displayRows(rows?: HeatItem[]) {
    if (rows) this.visibleRows = rows
  }
  get liveRows() {
    if (!this.present) return
    const rows = this.keypad ? this.heatOptions : this.heatRows
    return this.visibleTools.flatMap(index => rows.filter(item => item.key === toolKey(index)))
  }
  // Freeze display state, never the command checks in move() and applyHeat().
  availability = { message: '', extrude: [] as number[], withdraw: false }
  @Watch('actions', { immediate: true })
  displayActions(actions?: typeof this.availability) {
    if (actions) this.availability = actions
  }
  get actions() {
    if (!this.present) return
    const tools = this.multiple ? this.extrusionTools : [this.tool]
    return {
      message:
        this.problem(this.tool) ||
        (this.macro
          ? this.words.operationHint
          : this.ui.minExtrude + ' · ' + this.minExtrusion(this.tool) + ' °C'),
      extrude: tools.filter(index => this.canRequest(index)),
      withdraw: !this.buffered && !!this.command(this.tool, true)
    }
  }
  setTemperature(key: string, value: number) {
    if (
      this.present &&
      !document.hidden &&
      this.visibleTools.some(index => toolKey(index) === key)
    ) {
      this.applyHeat(key, value)
    }
  }
  mounted() {
    this.resize = new ResizeObserver(() => {
      this.short = this.$el.clientHeight < 360
    })
    this.resize.observe(this.$el)
    document.addEventListener('visibilitychange', this.visibility)
    this.followTool()
  }
  beforeDestroy() {
    this.resetProgress()
    document.removeEventListener('visibilitychange', this.visibility)
    this.resize?.disconnect()
    this.setupPrompt?.abort()
  }
  visibility() {
    this.hidden = document.hidden
  }
  @Watch('present')
  activity() {
    if (this.present) {
      this.resize?.observe(this.$el)
      this.followTool()
      return
    }
    this.resize?.disconnect()
    this.resetProgress()
    this.setupPrompt?.abort()
    this.cancelConfirmation()
    this.keypad = false
    this.length = 50
  }
  @Watch('tool')
  @Watch('size')
  @Watch('printerKey')
  followTool() {
    this.page = Math.floor(Math.max(0, this.tools.indexOf(this.tool)) / this.size)
  }
  nextTool() {
    if (this.present && !this.pending && !this.singleTool) {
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
    return this.paths.find(row => row.tool === tool)
  }
  manualConfirmed(tool: number) {
    const row = this.path(tool)
    const slot = this.activeSlot(tool)
    if (!row?.manual || !integer(slot, 1000) || !this.materials.ready) return false
    try {
      return (
        localStorage.getItem(this.noteNamespace + 'manual.' + row.name) === String(slot) &&
        this.readLocalNote(slot).extrude === this.temperature(tool) &&
        !Object.entries(this.materials.bindings).some(
          ([key, id]) => key !== String(tool) && numberValue(id) === slot
        )
      )
    } catch {
      return false
    }
  }
  problem(tool: number) {
    const w = this.words
    if (!this.live) return w.wait
    if (this.pending || this.moving) return w.pending
    if (!this.feedAllowed || !this.tools.includes(tool)) return w.busy
    if (this.singleTool && tool !== 0) return this.ui.singleMode
    if (this.buffered) {
      const issue = supplyIssue(this.paths, tool, this.activeSlot(tool), this.manualConfirmed(tool))
      if (issue) return w[issue]
    }
    if (this.macro) {
      if (this.materials.supported && !this.materials.ready) return w.sync
      if (!integer(this.temperature(tool), this.minExtrusion(tool), this.maximum(tool))) {
        return w.temperature
      }
    } else {
      if (tool !== this.activeTool) return this.ui.useActive
      if (!this.extruderReady || this.extruderDisconnected) return this.ui.cold
    }
    return ''
  }
  canRequest(tool: number) {
    if (!this.macro) return !!this.command(tool, false)
    if (!this.supports('UI_EXTRUDE') || this.length > this.limit(tool)) return false
    const w = this.words
    const issue = this.problem(tool)
    return (
      !issue ||
      [w.temperature, w.noSupply, w.manualEmpty, w.manualProfile, w.materialProfile].includes(issue)
    )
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
  context(tool: number) {
    const path = this.path(tool)
    return JSON.stringify([
      this.printerKey,
      this.tool,
      tool,
      this.length,
      this.activeSlot(tool),
      path?.key,
      path?.name,
      path?.active,
      path?.feedMode,
      path?.filamentMode,
      this.temperature(tool),
      this.problem(tool)
    ])
  }
  private setupPrompt?: AbortController
  async explain(tool: number, message: string) {
    if (!this.present || this.setupPrompt || !this.canRequest(tool)) return
    const w = this.words
    const setup =
      this.idle &&
      (message === w.noSupply ||
        (message === w.temperature && this.materials.ready && !this.path(tool)?.manual))
    const snapshot = this.context(tool)
    const gate = (this.setupPrompt = new AbortController())
    const stop = this.$watch(
      () => this.context(tool),
      () => gate.abort()
    )
    try {
      const accepted = await this.confirmPanel({
        title: w.cannot,
        message,
        signal: gate.signal,
        buttons: [...(setup ? [{ text: w.cancel, value: false }] : []), { text: w.ok, value: true }]
      })
      if (
        accepted &&
        setup &&
        !gate.signal.aborted &&
        this.present &&
        !document.hidden &&
        this.idle &&
        this.context(tool) === snapshot &&
        this.canRequest(tool)
      ) {
        this.$emit('setup', tool)
      }
    } finally {
      stop()
      this.setupPrompt = undefined
    }
  }
  private clock?: ReturnType<typeof setTimeout>
  private stopWatching?: () => void
  private ticket = 0
  get moving() {
    const flag = record(this.machine.print_stats).operate_flag
    return flag === 'extrude' || flag === 'withdraw'
  }
  get template() {
    return record(this.machine.configfile.settings['gcode_macro ui_extrude']).gcode
  }
  @Watch('printerKey')
  @Watch('safe')
  @Watch('paused')
  @Watch('printing')
  resetProgress() {
    this.ticket++
    clearTimeout(this.clock)
    this.stopWatching?.()
    this.stopWatching = undefined
    this.progress.view = null
  }
  async execute(
    script: string,
    key: string,
    tool: number,
    retract: boolean,
    clean: boolean,
    previous: string
  ) {
    const w = this.words
    this.resetProgress()
    const ticket = this.ticket
    const repeatable = !retract && !clean
    const view = {
      title: retract ? w.retract : clean ? this.ui.finishNozzle : w.extrude,
      message: retract ? w.retracting : clean ? w.purge : w.extruding,
      locked: true,
      retry: repeatable ? w.again : '',
      done: repeatable ? w.ok : '',
      failed: false,
      choose: (retry: boolean) => {
        if (this.ticket !== ticket || view.locked) return
        this.resetProgress()
        if (
          view.failed ||
          this.context(tool) !== previous ||
          this.command(tool, false) !== script
        ) {
          return
        }
        if (retry) this.move(tool, false)
        else if (finishCommand(script, this.template)) this.move(tool, false, true)
      }
    }
    this.progress.view = view
    const fail = () => {
      if (this.ticket !== ticket || !view.locked) return
      clearTimeout(this.clock)
      this.stopWatching?.()
      this.stopWatching = undefined
      view.failed = true
      view.title = w.unknown
      view.message = this.ui.nozzleUnknown
      view.retry = ''
      view.done = w.ok
      view.locked = false
    }
    // The controller finishes the macro with M400. Do not infer success from
    // the flag being absent, or automatically replay a timed out request.
    const complete = () => {
      if (this.ticket !== ticket || !view.locked || this.moving) return
      clearTimeout(this.clock)
      this.stopWatching?.()
      this.stopWatching = undefined
      if (!repeatable) {
        this.resetProgress()
        return
      }
      if (this.context(tool) !== previous || this.command(tool, false) !== script) {
        fail()
        return
      }
      view.locked = false
    }
    const start = Date.now()
    const countdown = () => {
      if (this.ticket !== ticket || !view.locked) return
      const seconds = Math.ceil((start + 120000 - Date.now()) / 1000)
      if (seconds <= 0) {
        fail()
        return
      }
      view.message = w.timeout.replace('%1', String(seconds))
      this.clock = setTimeout(countdown, 1000)
    }
    this.clock = setTimeout(countdown, 111000)
    try {
      const response = await SocketActions.printerGcodeScript(script, {
        wait: key,
        suppressError: true
      })
      if (ticket !== this.ticket || !view.locked) return
      if (response !== 'ok') {
        fail()
        return
      }
      if (this.moving) this.stopWatching = this.$watch('moving', complete)
      else complete()
    } catch {
      fail()
    }
  }
  move(tool: number, retract: boolean, clean = false) {
    if (!this.present || this.progress.view || document.hidden) return
    const problem = this.problem(tool)
    if (problem) {
      if (!retract) this.explain(tool, problem)
      return
    }
    const previous = this.context(tool)
    const w = this.words
    const path = this.path(tool)
    const route = path
      ? path.name + ' / ' + (path.manual ? w.manualInlet : path.active)
      : w.external
    const info =
      'T' +
      tool +
      ' · ' +
      route +
      '\n' +
      this.length +
      ' mm' +
      (this.macro ? ' · ' + w.materialTemp + this.temperature(tool) + ' °C' : '')
    this.runChecked(
      () => {
        if (
          !this.present ||
          document.hidden ||
          this.progress.view ||
          previous !== this.context(tool)
        ) {
          return
        }
        const script = this.command(tool, retract)
        return clean ? finishCommand(script, this.template) : script
      },
      this.calibrationPrompt(
        clean ? this.ui.finishNozzle : retract ? w.confirmRetract : w.confirmExtrude,
        clean
          ? 'T' + tool + ' · ' + route + '\n' + this.ui.finishNozzleText
          : info + '\n' + this.ui.feedConfirm,
        clean ? this.ui.finishNozzle : retract ? w.retract : w.extrude
      ),
      false,
      this.macro
        ? (script, key) => this.execute(script, key, tool, retract, clean, previous)
        : undefined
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
  grid-template-columns: minmax(0, min(calc(37.5% + 1px), 400px)) minmax(0, 1fr);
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
  width: min(calc(32% + 10px), 224px);
  height: 64px;
  flex: none;
}
.feed-notice {
  flex: 1;
  font-size: 17px;
  overflow: auto;
  max-height: 100%;
  align-self: flex-start;
  line-height: 1.45;
  word-break: break-all;
  scrollbar-width: thin;
  color: var(--amber);
  overflow-wrap: anywhere;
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
.feed-controls .main-key {
  font-weight: 600;
}
.tt-landscape .nozzle-controls {
  .feed-actions,
  .feed-steps {
    gap: 8px;
  }
  .feed-line {
    height: 80px;
  }
  .tool-select {
    font-size: 18px;
  }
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
    align-self: stretch;
    flex: none;
    min-height: 48px;
    max-height: 96px;
    font-size: 20px;
  }
  .tool-select {
    width: 100%;
  }
  .feed-steps {
    order: 1;
  }
  .feed-actions {
    gap: 16px;
    height: 80px;
  }
}
@container (min-width:520px) and (min-height:541px) {
  .tt-portrait .nozzle-controls .nozzle-readings .nozzle-tiles :deep(button.temperature-key) {
    padding: 16px 21px 13px;
  }
  .tt-landscape .nozzle-controls .nozzle-tiles:not(.dense) :deep(button.temperature-key) {
    padding: 20px 13px 17px;
    .reading-value {
      font-weight: 600;
    }
  }
}
@container (max-width:519px) or (max-height:540px) {
  .tt-landscape .nozzle-controls {
    .feed-line {
      height: 64px;
    }
    .tool-select {
      font-size: 16px;
    }
  }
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
      max-height: 68px;
    }
  }
}
@container (max-width:474px) {
  .tt-portrait .nozzle-controls .nozzle-tiles {
    grid-template-columns: 1fr;
  }
}
@container (max-height:420px) {
  .tt-phone.tt-landscape .nozzle-controls {
    --inset: 4px;
    --tile-gap: 4px;
    --pager-size: 40px;
    .nozzle-tiles {
      min-height: 0;
      grid-auto-rows: minmax(84px, 128px);
      &.dense {
        flex: 1 0 84px;
      }
    }
    ::v-deep button.temperature-key {
      padding: 5px 8px;
    }
    .tt-pager {
      min-height: 0;
      gap: 2px;
      font-size: 12px;
      ::v-deep button {
        font-size: 12px;
        min-width: 0;
        padding: 2px;
        flex: 1;
      }
      &:lang(en) ::v-deep button:first-child {
        flex: 1.35;
      }
      ::v-deep span {
        max-width: 30%;
      }
    }
    .feed-controls {
      padding: 3px;
      gap: 3px;
      button {
        font-size: 14px;
        padding: 2px;
      }
    }
    .feed-line {
      height: auto;
      min-height: 40px;
      gap: 6px;
      flex: none;
    }
    .feed-notice {
      max-height: none;
      overflow: visible;
      align-self: center;
      font-size: 13px;
      line-height: 1.2;
      word-break: normal;
    }
    .feed-steps,
    .feed-actions,
    .tool-select {
      height: clamp(38px, 16cqh, 60px);
      gap: 4px;
    }
  }
}
</style>
