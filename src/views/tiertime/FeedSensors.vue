<template>
  <div class="feed-sensors">
    <div v-if="!groups.length">{{ words.noSensors }}</div>
    <section
      v-for="group in groups"
      :key="group.key"
      class="feed-sensor-card"
    >
      <header>
        <h2>{{ group.label }}</h2>
        <button
          v-if="group.row"
          :data-calibrate="group.row.name"
          type="button"
          :disabled="!canCalibrate(group.row)"
          @click="openCalibration(group.row)"
          >{{ words.calibrate }}</button
        >
      </header>
      <section
        v-for="(block, i) in group.blocks"
        :key="i"
        class="feed-block"
      >
        <div v-if="block.label">{{ block.label }}</div>
        <div
          class="sensor-grid"
          :class="{
            band: block.shared && block.points.length === 4,
            switches: block.points.every(p => p.compact)
          }"
          :style="{ '--count': block.points.length }"
        >
          <feed-signal
            v-for="point in block.points"
            :key="point.id"
            :point="point"
            :live="isVisible(point)"
            @open="inspect"
          />
        </div>
      </section>
    </section>
    <light-calibration
      v-if="calibration && watching"
      :target="calibration"
      :lights="lights"
      @close="dismiss"
    />
    <optical-card
      v-if="selection?.light"
      :key="selection.id"
      :point="selection"
      :ready="!panelActive || stream.lightScope === inspection"
      @keypad="pauseInspection"
      @close="dismiss"
    />
    <panel-dialog
      v-if="selection && !selection.light"
      variant="reading"
      sensor-state
      :title="words.sensorStatus"
      :accept="words.close"
      :message="selection.context + ' · ' + selection.label + '\n' + words.state + selection.state"
      @close="dismiss"
      @accept="dismiss"
    />
  </div>
</template>
<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import ControlMixin from './ControlMixin'
import locales from './feedLocales.json'
import type { BufferRow } from './feeds'
import { sensorGroups, type Lamp, type Signal } from './feedSensors'
import FeedSignal from './FeedSignal.vue'
import { automaticLight, sensorTarget, type LightTarget } from './lightCalibration'
import LightCalibration from './LightCalibration.vue'
import { forcedLight } from './lightTrial'
import OpticalCard from './OpticalCard.vue'
import PanelDialog from './PanelDialog.vue'
import { panelSession } from './panelSession'
import { languageId } from './settingsLabels'

@Component({ components: { FeedSignal, LightCalibration, OpticalCard, PanelDialog } })
export default class FeedSensors extends ControlMixin {
  @Prop({ type: Array, required: true }) readonly buffers!: BufferRow[]
  @Prop({ type: Array, required: true }) readonly lights!: Lamp[]
  @Prop({ type: Boolean, default: true }) readonly active!: boolean
  hidden = document.hidden
  private dormant: ReturnType<typeof sensorGroups> = []
  selected = ''
  calibration: LightTarget | null = null
  inspection: string[] = []
  readonly stream = panelSession.status
  get panelActive() {
    return panelSession.active
  }
  visible: string[] = []
  private observer?: IntersectionObserver
  private readonly shown = new Set<string>()
  private timer?: ReturnType<typeof setTimeout>

  get words() {
    return locales[languageId(this.$i18n.locale)]
  }
  get groups() {
    if (!this.active) return []
    return this.hidden
      ? this.dormant
      : sensorGroups(this.buffers, this.lights, this.machine, this.words)
  }
  get points() {
    return this.groups.flatMap(group => group.blocks.flatMap(block => block.points))
  }
  get watching() {
    return this.active && !this.hidden
  }
  get selection() {
    return this.selected ? this.points.find(p => p.id === this.selected) : undefined
  }
  get topology() {
    return this.watching
      ? JSON.stringify(this.points.map(p => [p.id, p.context, p.light?.name]))
      : ''
  }
  isVisible(point: Signal) {
    if (!this.watching || this.selected || this.calibration || !point.light) return false
    return (
      !panelSession.active ||
      (this.visible.includes(point.id) &&
        panelSession.status.lightScope?.includes(point.id) === true)
    )
  }
  canCalibrate(row: BufferRow) {
    return (
      this.watching &&
      !this.calibration &&
      !this.selected &&
      this.feedAllowed &&
      this.stream.ready &&
      this.tools.includes(row.tool) &&
      (!this.singleTool || row.tool === 0) &&
      automaticLight(row) &&
      !this.lights.some(l => l.reading.filabuffer === row.name && forcedLight(l.reading)) &&
      !!sensorTarget(row, this.lights, this.words)
    )
  }
  openCalibration(row: BufferRow) {
    if (!this.canCalibrate(row)) return
    const target = sensorTarget(row, this.lights, this.words)
    if (!target) return
    this.calibration = target
    this.scope([])
  }
  inspect(point: Signal) {
    if (this.calibration) return
    if (!this.watching) return
    this.selected = point.id
    if (point.light && panelSession.active) {
      // Use a new reference for every visit, including a reopen of the same light.
      this.inspection = [point.light.name]
      this.$emit('scope', { lights: this.inspection, inspect: true })
    } else this.scope([])
  }
  pauseInspection(editing: boolean) {
    if (!this.selection?.light || !this.watching || !panelSession.active) return
    if (editing) this.scope([])
    else this.inspect(this.selection)
  }
  dismiss() {
    this.calibration = null
    this.selected = ''
    this.scope(this.visible)
  }
  scope(names: string[]) {
    if (this.active && panelSession.active) {
      this.$emit(
        'scope',
        this.hidden ? 'main' : { lights: this.calibration ? [] : names, overview: true }
      )
    }
  }
  @Watch('printerKey')
  @Watch('live')
  @Watch('topology')
  reset() {
    this.dispose()
    this.selected = ''
    this.visible = []
    if (!this.watching) {
      this.calibration = null
      this.scope([])
      return
    }
    this.$nextTick(this.observe)
  }
  observe() {
    if (!this.watching || !panelSession.active || this.observer) return
    const root = this.$el
    const lamps = root.querySelectorAll<HTMLElement>('[data-lamp]')
    if (!lamps.length) {
      this.scope([])
      return
    }
    if (typeof IntersectionObserver === 'undefined') {
      this.visible = Array.from(lamps, node => node.dataset.lamp || '').filter(Boolean)
      this.scope(this.visible)
      return
    }
    const observer = new IntersectionObserver(
      entries => {
        if (!this.watching || this.observer !== observer) return
        for (const entry of entries) {
          const key = entry.target.getAttribute('data-lamp')
          if (!key) continue
          if (entry.isIntersecting) this.shown.add(key)
          else this.shown.delete(key)
        }
        clearTimeout(this.timer)
        this.timer = setTimeout(() => {
          const names = [...this.shown].sort()
          if (
            !this.watching ||
            this.observer !== observer ||
            names.join('|') === this.visible.join('|')
          ) {
            return
          }
          this.visible = names
          if (!this.selected && !this.calibration) this.scope(names)
        }, 240)
      },
      { root }
    )
    this.observer = observer
    for (const node of lamps) observer.observe(node)
  }
  visibility() {
    // Keep the list geometry while the tab is hidden, without reading live sensor values.
    this.dormant = document.hidden ? this.groups : []
    this.hidden = document.hidden
  }
  mounted() {
    document.addEventListener('visibilitychange', this.visibility)
    this.observe()
  }
  dispose() {
    this.observer?.disconnect()
    this.observer = undefined
    this.shown.clear()
    clearTimeout(this.timer)
  }
  beforeDestroy() {
    document.removeEventListener('visibilitychange', this.visibility)
    this.dispose()
  }
}
</script>
<style lang="scss" scoped>
.feed-sensors {
  height: 100%;
  min-height: 0;
  overflow: auto;
  scrollbar-width: none;
  overscroll-behavior: contain;
  container-type: inline-size;
  --sensor-gap: 12px;
  &::-webkit-scrollbar {
    display: none;
  }
  .feed-sensor-card {
    padding: var(--sensor-gap);
    background: var(--panel);
    box-shadow: inset 0 0 0 1px var(--border);
    border-radius: 12px;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--sensor-gap);
    + .feed-sensor-card {
      margin-top: var(--sensor-gap);
    }
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    min-height: 64px;
    gap: 10px;
    h2 {
      font-size: 24px;
      font-weight: 400;
    }
    button {
      flex: none;
      width: 128px;
      min-height: 64px;
      font-size: 22px;
      font-weight: 400;
      white-space: normal;
      line-height: 1.1;
      padding: 4px;
    }
  }
  .feed-block {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 6px;
    color: var(--muted);
    font-size: 18px;
    line-height: 27px;
  }
  .sensor-grid {
    display: grid;
    align-items: center;
    gap: var(--sensor-gap);
    grid-template-columns: repeat(var(--count), minmax(0, 1fr));
    &.band {
      grid-template-columns: minmax(0, 240fr) repeat(3, minmax(0, 76fr));
    }
    &.switches {
      max-width: calc(var(--count) * 126px);
    }
    .feed-signal {
      font-size: 18px;
      font-weight: 400;
      min-width: 0;
      padding: 7px 4px;
      line-height: 27px;
      min-height: 70px;
      height: auto;
      white-space: normal;
      display: flex;
      flex-direction: column;
      gap: 0;
      overflow-wrap: anywhere;
      &.flag {
        font-size: 16px;
        line-height: 23px;
        min-height: 64px;
      }
    }
  }
}
@container (max-width:450px) {
  .feed-sensor-card {
    --sensor-gap: 8px;
    .sensor-grid.band {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .sensor-grid .feed-signal {
      font-size: 16px;
      line-height: 21px;
    }
    header h2 {
      font-size: 20px;
    }
  }
}
@container (max-width:360px) {
  .feed-sensor-card .sensor-grid:not(.switches) {
    grid-template-columns: minmax(0, 1fr);
  }
  .feed-sensor-card .sensor-grid.switches {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@container (max-height:360px) {
  .tt-phone.tt-landscape .feed-sensor-card {
    --sensor-gap: 6px;
    header,
    header button {
      min-height: 44px;
    }
    header h2 {
      font-size: 18px;
    }
    header button {
      width: 104px;
      font-size: 16px;
    }
    .feed-block {
      gap: 4px;
      font-size: 15px;
      line-height: 20px;
    }
    .sensor-grid .feed-signal {
      padding: 4px;
      min-height: 48px;
      font-size: 15px;
      line-height: 19px;
    }
  }
}
</style>
