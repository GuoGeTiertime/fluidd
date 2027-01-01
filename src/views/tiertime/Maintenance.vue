<template>
  <div
    class="tt-maint tt-classic tt-stage"
    :aria-busy="!streamStatus.ready"
  >
    <div
      v-if="!streamStatus.ready && (!toolPage || streamStatus.failed || showToolWait)"
      class="tt-wait-feed"
      role="status"
    >
      <span>{{ streamStatus.failed ? ui.feedError : ui.waiting }}</span>
      <button
        v-if="streamStatus.failed"
        type="button"
        @click="retryFeed"
        >{{ ui.retryFeed }}</button
      >
      <button
        v-if="streamStatus.failed"
        type="button"
        @click="$emit('exit')"
        >{{ ui.back }}</button
      >
    </div>

    <div
      v-if="!isMaterials || (cache && fromMaintenance)"
      v-show="!cache || !sensorsVisited"
      class="tt-maint tt-classic tt-stage-page"
      :class="{ 'tt-stowed': isMaterials || !!toolPage }"
      :inert="isMaterials || toolPage ? '' : null"
      :aria-hidden="isMaterials || !!toolPage"
    >
      <header
        v-show="!deep || !!toolPage"
        class="work-header"
      >
        <div class="ttl">
          <h1>{{ ui.maintenance }}</h1>
          <small>{{ ui.motionSubtitle }}</small>
        </div>
        <nav
          class="main-tabs"
          :aria-label="ui.maintenance"
        >
          <button
            v-for="entry in sections"
            :key="entry.key"
            type="button"
            :class="{ chosen: visibleSection === entry.key }"
            :aria-pressed="visibleSection === entry.key"
            :disabled="!tabs[entry.key]"
            :data-section="entry.key"
            @click="select(entry.key)"
          >
            <span
              v-once
              class="work-icon"
              :style="iconMask(entry.icon)"
            />
            {{ ui[entry.key] }}
          </button>
        </nav>
      </header>
      <div
        class="tt-sheets"
        :inert="!toolPage && !streamStatus.ready ? '' : null"
      >
        <section
          v-for="section in panes"
          v-show="section === 'motion' || !restSheets"
          :key="section"
          class="tt-maint tt-classic tt-sheet"
          :class="['tt-' + section, { 'tt-parked': section !== visibleSection }]"
          :inert="section !== visibleSection ? '' : null"
          :aria-hidden="section !== visibleSection"
        >
          <div
            v-show="!deep || !!toolPage || section !== visibleSection"
            class="sub-header"
          >
            <h2>{{ ui[title(section)] }}</h2>
            <div
              v-if="modes[section].length"
              class="split-tabs"
            >
              <button
                v-for="item in modes[section]"
                :key="item"
                type="button"
                :class="{ chosen: selectedSub(section) === item }"
                :aria-pressed="selectedSub(section) === item"
                @click="sub = item"
              >
                {{ ui[item] }}
              </button>
            </div>
          </div>
          <div
            v-if="!deep && pending && section === 'calibration'"
            class="notice warn"
            role="status"
            >{{ ui.busy }}</div
          >

          <motion-page
            v-if="section === 'motion'"
            :active="active && current === 'motion'"
          />
          <thermal-page
            v-else-if="section === 'thermal'"
            :active="active && current === 'thermal'"
            :fans="sub === 'fans'"
            :landscape="landscape"
            :preheat="timerRequested"
            :initial-key="initialKey"
            @opened="timerRequested = false"
            @edited="initialKey = ''"
          />

          <template v-else>
            <calibration-page
              v-if="cache || !showTools"
              v-show="!showTools"
              :landscape="landscape"
              :active="active && current === 'calibration' && !showTools"
              @deep="showDetail"
              @model-files="$emit('model-files')"
              @submit-model="$emit('submit-model', $event)"
            />
            <div
              v-if="showTools || cache"
              v-show="showTools"
              class="cal-hub diagnostics-hub"
            >
              <button
                v-for="entry in toolEntries"
                :key="entry.key"
                type="button"
                :aria-label="ui[entry.key]"
                :data-diagnostic="entry.key"
                @click="openTool(entry.key)"
              >
                <span>{{ ui[entry.key] }}</span>
                <small>{{ ui[entry.detail] }}</small>
              </button>
            </div>
          </template>
        </section>
      </div>
    </div>
    <tools-page
      v-if="showTools && toolsVisited && (toolPage || cache)"
      :page="toolPage"
      :landscape="landscape"
      @back="closeTool"
    />
    <div
      v-if="isMaterials || (cache && visited.includes('materials'))"
      v-show="(isMaterials || fromMaintenance) && !(sensors && streamStatus.lightScope)"
      class="tt-maint tt-classic tt-filament tt-stage-page"
      :class="{ 'tt-stowed': !isMaterials || (cache && sensors) }"
      :inert="!isMaterials || (cache && sensors) ? '' : null"
      :aria-hidden="!isMaterials || (cache && sensors)"
    >
      <header
        v-if="!nested && (cache || !sensors)"
        class="work-header materials-header"
      >
        <div class="ttl">
          <small>{{ ui.maintenance }} / {{ ui.materialsTitle }}</small>
          <h1>{{ materialMode === 'materials' ? ui.filament : ui.nozzles }}</h1>
        </div>
        <nav
          class="material-tabs"
          :aria-label="ui.materialsTitle"
        >
          <button
            v-for="item in modes.materials"
            :key="item"
            type="button"
            :class="{ chosen: materialMode === item }"
            :aria-pressed="materialMode === item"
            @click="sub = item"
            >{{ item === 'materials' ? ui.filament : ui[item] }}</button
          >
        </nav>
        <button
          v-if="materialMode === 'materials' && (landscape || !buffered)"
          type="button"
          class="sensors-link"
          @click="sub = 'sensors'"
          >{{ ui.sensors }}</button
        >
        <button
          class="back-key"
          type="button"
          @click="goBack"
        >
          {{ ui.back }}
        </button>
      </header>
      <materials-page
        :mode="cache ? materialMode : sub"
        :landscape="landscape"
        :initial-tool="tool"
        :active="active && isMaterials && (!cache || !sensors)"
        @nested="nested = $event"
        @guide="showDetail($event)"
        @scope="sensorFeed = $event"
        @optics="operationFeed = $event"
        @overview="overviewFeed = $event"
        @view="sub = $event"
        @note="$emit('note')"
      />
    </div>
    <div
      v-if="cache && isMaterials && (sensors || sensorsVisited)"
      class="tt-maint tt-classic tt-filament tt-stage-page"
      :class="{ 'tt-stowed': !sensors }"
      :inert="!sensors ? '' : null"
      :aria-hidden="!sensors"
    >
      <materials-page
        mode="sensors"
        :landscape="landscape"
        :active="active && sensors"
        @scope="sensorFeed = $event"
        @view="sub = $event"
      />
    </div>
  </div>
</template>

<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import CalibrationPage from './CalibrationPage.vue'
import ControlMixin from './ControlMixin'
import { maintenanceTabs, record, timerState } from './controls'
import type { Section } from './controls'
import calibrateIcon from './icons/calibrate.svg'
import filamentIcon from './icons/filament.svg'
import heaterIcon from './icons/heater.svg'
import moveIcon from './icons/move.svg'
import MaterialsPage from './MaterialsPage.vue'
import MotionPage from './MotionPage.vue'
import { panelSession } from './panelSession'
import type { PanelFeed } from './panelSession'
import ThermalPage from './ThermalPage.vue'
import ToolsPage, { toolEntries } from './ToolsPage.vue'
import type { ToolPage } from './ToolsPage.vue'

const sections = [
  { key: 'motion', icon: moveIcon },
  { key: 'thermal', icon: heaterIcon },
  { key: 'materials', icon: filamentIcon },
  { key: 'calibration', icon: calibrateIcon }
] as const

const subtabs = {
  motion: [],
  thermal: ['heating', 'fans'],
  materials: ['nozzles', 'materials'],
  calibration: ['calibration', 'diagnostics']
} as const

type Sub = (typeof subtabs)[Section][number] | 'sensors'

@Component({
  components: { MotionPage, ThermalPage, MaterialsPage, CalibrationPage, ToolsPage }
})
export default class Maintenance extends ControlMixin {
  @Prop({ required: true, type: String }) readonly start!: Section
  @Prop({ type: String, default: '' }) readonly heater!: string
  @Prop({ type: Number, default: null }) readonly tool!: number | null

  @Prop({ type: Boolean, required: true }) readonly landscape!: boolean
  @Prop(Boolean) readonly preheat!: boolean
  @Prop({ type: Boolean, default: true }) readonly active!: boolean
  readonly cache = panelSession.active
  readonly toolEntries = toolEntries
  toolsVisited = false
  toolPage: ToolPage | null = null
  get showTools() {
    return this.active && this.current === 'calibration' && this.sub === 'diagnostics'
  }
  @Watch('showTools')
  leaveTools(show: boolean) {
    if (show) return
    this.toolsVisited = false
    if (this.toolPage) this.closeTool()
  }
  openTool(page: ToolPage) {
    if (!this.showTools || this.toolPage) return
    this.toolsVisited = true
    this.toolPage = page
    this.showDetail(true)
  }
  closeTool() {
    this.toolPage = null
    this.showDetail(false)
    panelSession.show(this.feed)
  }
  restSheets = false
  sensorsVisited = false
  get sensors() {
    return this.isMaterials && this.sub === 'sensors'
  }
  get materialMode() {
    return this.isMaterials && this.sub === 'nozzles' ? 'nozzles' : 'materials'
  }
  get visibleSection() {
    return this.isMaterials ? 'motion' : this.current
  }
  @Watch('sensors')
  @Watch('isMaterials')
  rememberOverview() {
    if (!this.isMaterials) this.sensorsVisited = false
    else if (this.sensors) this.sensorsVisited = true
  }
  private prepareOverview?: ReturnType<typeof setTimeout>
  @Watch('isMaterials')
  @Watch('active')
  prepareGraph() {
    clearTimeout(this.prepareOverview)
    if (this.printing || this.paused) return
    if (this.cache && this.isMaterials && this.active && this.buffered && !this.sensorsVisited) {
      // Prepare the overview only after the operator settles on the feed page.
      // The optical subscription itself still requires a visit to diagnostics.
      this.prepareOverview = setTimeout(() => {
        if (
          this.isMaterials &&
          this.active &&
          this.idle &&
          !this.nested &&
          this.sub === 'materials'
        ) {
          this.sensorsVisited = true
        }
      }, 620)
    } else if (
      this.cache &&
      this.active &&
      this.current === 'motion' &&
      !this.visited.includes('materials')
    ) {
      // Construct the graph without a layout or subscription. Paint only on entry.
      this.prepareOverview = setTimeout(() => {
        if (
          this.current === 'motion' &&
          this.active &&
          this.idle &&
          this.hasExtruder &&
          !this.visited.includes('materials')
        ) {
          this.visited.push('materials')
        }
      }, 720)
    }
  }
  @Watch('active')
  parkMenu() {
    if (this.active) {
      this.prepareSheets()
      return
    }
    clearTimeout(this.warmup)
    this.cancelConfirmation()
    this.restSheets = true
    this.fromMaintenance = false
    if (this.deep) this.showDetail(false)
    // Keep the compact navigation panes. Release the larger feed graph on exit.
    const graph = this.visited.indexOf('materials')
    if (graph >= 0) this.visited.splice(graph, 1)
    this.nested = false
    this.current = 'motion'
    this.sub = 'heating'
    this.initialKey = ''
    this.timerRequested = false
  }
  nested = false
  timerRequested = false
  deep = false
  showDetail(value: boolean) {
    this.deep = value
    this.$emit('deep', value)
  }
  readonly sections = sections
  current: Section = 'motion'
  sub: Sub = 'heating'
  initialKey = ''
  fromMaintenance = false

  readonly visited: Section[] = []
  private warmup?: ReturnType<typeof setTimeout>
  mounted() {
    this.prepareGraph()
    this.prepareSheets()
  }
  prepareSheets() {
    // Prepare one static shell at a time during an idle maintenance visit. Hidden
    // panes neither open a feed nor drive the temperature display.
    if (
      !this.active ||
      this.start !== 'motion' ||
      this.printing ||
      this.paused ||
      !this.cache ||
      (this.visited.includes('calibration') && this.visited.includes('thermal'))
    ) {
      return
    }
    const prepare = (section: Section) => {
      if (this.current !== 'motion' || !this.idle) return
      this.restSheets = false
      if (!this.visited.includes(section)) this.visited.push(section)
      if (section === 'thermal') this.warmup = setTimeout(() => prepare('calibration'), 280)
    }
    this.warmup = setTimeout(() => prepare('thermal'), 340)
  }
  beforeDestroy() {
    clearTimeout(this.waiting)
    clearTimeout(this.warmup)
    clearTimeout(this.prepareOverview)
  }
  readonly modes = subtabs
  get panes() {
    const current = this.current
    return (['motion', 'thermal', 'calibration'] as const).filter(
      section => section === current || (panelSession.active && this.visited.includes(section))
    )
  }
  selectedSub(section: Section): Sub {
    return section === this.current ? this.sub : (subtabs[section][0] ?? 'heating')
  }

  created() {
    this.timerRequested = this.preheat
    this.current = this.start
    this.sub = this.start === 'materials' ? 'materials' : 'heating'
    this.initialKey = this.heater
  }

  // Keep the view inert until the new snapshot arrives. Avoid painting a full
  // screen spinner for local subscriptions that complete within a frame or two.
  private waiting?: ReturnType<typeof setTimeout>
  showToolWait = false
  @Watch('streamStatus.ready')
  waitForTool(ready: boolean) {
    clearTimeout(this.waiting)
    this.showToolWait = false
    if (!ready && this.toolPage) {
      this.waiting = setTimeout(() => {
        this.showToolWait = true
      }, 160)
    }
  }
  get streamStatus() {
    return panelSession.status
  }
  retryFeed() {
    panelSession.retry()
  }
  sensorFeed: PanelFeed = { lights: [], overview: true }
  @Watch('sensors')
  showSensors() {
    this.showDetail(this.sensors)
    if (!this.sensors) this.sensorFeed = { lights: [], overview: true }
  }
  operationFeed: PanelFeed | null = null
  overviewFeed: PanelFeed | null = null
  get feed(): PanelFeed {
    if (!this.active) return 'main'
    if (this.sensors) {
      if (this.buffered || panelSession.hasLights() || this.sensorFeed === 'main') {
        return this.sensorFeed
      }
      return 'filament'
    }
    if (this.isMaterials) {
      return this.operationFeed ?? (this.sub === 'materials' ? this.overviewFeed : null) ?? 'main'
    }
    if (this.current === 'thermal') {
      if (this.sub === 'fans') return 'fans'
      if (Number(record(this.machine[timerState]).active) === 1) return 'clock'
    }
    return 'main'
  }

  @Watch('feed', { immediate: true })
  updateFeed() {
    if (this.active) panelSession.show(this.feed)
  }

  get isMaterials() {
    return this.current === 'materials'
  }
  title(section: Section) {
    return (section + 'Title') as
      | 'motionTitle'
      | 'thermalTitle'
      | 'materialsTitle'
      | 'calibrationTitle'
  }

  get tabs() {
    return maintenanceTabs({
      safe: this.safe,
      idle: this.idle,
      activeJob: this.printing || this.paused,
      pending: this.pending,
      hasExtruder: this.hasExtruder
    })
  }

  select(section: Section) {
    if (!this.tabs[section] || this.current === section) return
    if (section === 'materials') {
      this.fromMaintenance = true
      this.restSheets = true
    } else if (section !== 'motion') {
      this.restSheets = false
    }
    this.nested = false
    this.timerRequested = false
    clearTimeout(this.warmup)
    if (panelSession.active && !this.visited.includes(this.current)) this.visited.push(this.current)
    this.current = section
    if (this.deep) this.showDetail(false)
    this.initialKey = ''
    this.sub = section === 'materials' ? 'materials' : (subtabs[section][0] ?? 'heating')
  }

  goBack() {
    if (this.isMaterials && this.sub === 'sensors') this.sub = 'materials'
    else if (this.isMaterials && this.fromMaintenance && this.tabs.motion) this.select('motion')
    else this.$emit('exit')
  }

  @Watch('printing')
  @Watch('paused')
  closeUnsafeTask() {
    if (!this.active || (!this.printing && !this.paused)) return
    // Discard a calibration or an unfinished feed operation on a remote start/resume.
    // Coordinates and the filament overview can stay visible with their actions locked.
    if (
      this.current === 'calibration' ||
      (this.printing && this.isMaterials && (this.nested || this.deep || this.sensors))
    ) {
      this.$emit('exit')
    }
  }
}
</script>
<style lang="scss" src="./maintenance.scss"></style>

<style lang="scss" src="./calibration.scss"></style>
<style lang="scss" src="./tools.scss"></style>
<style scoped lang="scss">
.tt-device .tt-maint.tt-classic.tt-stage {
  display: grid;
  position: relative;
  grid-template: 'page' minmax(0, 1fr) / minmax(0, 1fr);
  overflow: hidden;
}
.tt-local-panel .tt-stage-page {
  transform: translateZ(0);
  contain: strict;
  will-change: transform;
  &.tt-stowed {
    transform: translate3d(105%, 0, 0);
    pointer-events: none;
  }
}
.tt-sheets {
  flex: 1;
  min-height: 0;
  position: relative;
  overflow: hidden;
}
.tt-device .tt-maint.tt-classic.tt-sheet {
  position: absolute;
  inset: 0;
  height: 100%;
  width: 100%;
  background: var(--bg);
}
// On the LCD, changing the highlighted button should only repaint that button.
// Keep its box and text metrics stable when switching between cached views.
.tt-device.tt-local-panel .tt-maint .main-tabs button {
  contain: strict;
  height: 80px;
  transform: translateZ(0);
  backface-visibility: hidden;
  will-change: transform;
  filter: none !important;
  font-weight: 500 !important;
  box-shadow: none !important;
  &.chosen {
    outline: 1px solid var(--blue);
    outline-offset: -2px;
  }
  @media (max-width: 519px), (max-height: 830px) {
    height: 64px;
  }
}
.tt-device.tt-local-panel .tt-maint .main-tabs button .work-icon {
  // Re-tinting the mask forces WebKit to rasterize the whole tab strip.
  color: var(--muted);
}
.tt-local-panel .tt-sheet {
  contain: strict;
  will-change: transform;
  transform: translate3d(0, 0, 0);
  backface-visibility: hidden;
  &.tt-parked {
    transform: translate3d(105%, 0, 0);
    pointer-events: none;
  }
}
.tt-wait-feed {
  position: absolute;
  inset: 0 0 var(--stop-space) 0;
  z-index: 2;
  background: var(--bg);
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 12px;
}
.tt-device .tt-maint.tt-classic {
  grid-area: page;
  margin: 0;
  padding: 0;
  gap: 0;
  min-height: 0;
  min-width: 0;
  max-height: none;
  border-radius: 0;
  overflow: auto;
  scrollbar-width: thin;
  .work-header {
    flex: none;
    grid-template-columns: minmax(166px, min(29%, 256px)) minmax(0, 1fr);
    gap: 0;
    height: 88px;
    margin: 0;
    padding: 4px 24px;
  }
  .ttl {
    gap: 5px;
    padding-right: 8px;
    h1 {
      font-size: 28px;
      font-weight: 600;
      line-height: 1.25;
    }
    small {
      display: block;
      font-size: 14px;
      line-height: 1.25;
    }
  }
  .main-tabs {
    grid-area: auto;
    gap: 8px;
    button {
      padding: 0 2px;
      min-height: 80px;
      font-size: 16px;
      font-weight: 400;
      gap: 3px;
    }
    button.chosen {
      font-weight: 600;
    }
  }
  .sub-header {
    flex: none;
    padding: 12px 24px 8px;
  }
  .sub-header h2 {
    font-size: 26px;
    line-height: 36px;
    font-weight: 400;
  }
}
.tt-device.tt-portrait .tt-classic {
  .work-header {
    display: flex;
    align-items: stretch;
    flex-direction: column;
    justify-content: space-between;
    height: 180px;
    padding: 14px 24px 0;
  }
  .sub-header {
    padding: 16px 24px;
  }
}
@container (max-width:930px) {
  .tt-device.tt-landscape .tt-classic {
    .work-header {
      padding-inline: 16px;
      grid-template-columns: minmax(160px, 25%) minmax(0, 1fr);
    }
    .ttl small {
      font-size: 13px;
    }
    .main-tabs button {
      font-size: 14px;
    }
    .sub-header {
      padding-left: 16px;
    }
  }
}
@container (max-width:519px) or (max-height:830px) {
  .tt-device.tt-portrait .tt-classic {
    .work-header {
      height: auto;
      gap: 12px;
      padding: 12px 16px 0;
    }
    .ttl h1 {
      font-size: 24px;
    }
    .ttl small {
      font-size: 13px;
    }
    .main-tabs {
      gap: 6px;
    }
    .main-tabs button {
      min-height: 64px;
      font-size: clamp(12px, 3.45cqw, 16px);
    }
    .main-tabs .work-icon {
      width: 25px;
      height: 25px;
    }
    .sub-header {
      padding: 12px 16px 4px;
    }
    .sub-header h2 {
      font-size: 22px;
      line-height: 30px;
    }
  }
}
@container (max-width:360px) {
  .tt-device.tt-portrait .tt-classic .main-tabs button {
    font-size: 11px;
  }
}
@container (max-height:540px) {
  .tt-device.tt-landscape .tt-maint.tt-classic {
    .work-header {
      height: 76px;
    }
    .main-tabs button {
      min-height: 66px;
    }
    .sub-header {
      padding-block: 4px;
    }
    .ttl h1 {
      font-size: 24px;
    }
  }
}
@container (max-height:690px) and (max-width:519px) {
  .tt-device.tt-portrait .tt-maint.tt-classic {
    .work-header {
      padding-top: 8px;
      gap: 6px;
    }
    .ttl small {
      display: none;
    }
    .main-tabs button {
      min-height: 56px;
    }
    .sub-header {
      padding-block: 6px 3px;
    }
  }
}

.tt-device .tt-maint:is(.tt-thermal, .tt-calibration) {
  .sub-header {
    padding: 4px 48px 12px 24px;
    height: 80px;
    align-items: flex-start;
    h2 {
      padding-top: 8px;
    }
  }
  .split-tabs {
    flex: none;
    gap: 12px;
  }
  .split-tabs button {
    width: 140px;
  }
}
.tt-device .tt-maint.tt-filament,
.tt-device .tt-maint:is(.tt-thermal, .tt-calibration) {
  .split-tabs button,
  .materials-header button {
    min-width: 0;
    min-height: 64px;
    height: 64px;
    font-size: 20px;
    font-weight: 400;
    padding: 4px;
  }
  .split-tabs button.chosen,
  .material-tabs button.chosen {
    font-weight: 600;
  }
}
.tt-device .tt-maint.tt-filament .materials-header {
  display: grid;
  grid-template-columns: minmax(140px, 220px) minmax(190px, 292px) 1fr auto;
  align-items: center;
  height: 88px;
  padding: 12px 24px;
  gap: 12px;
  .ttl {
    grid-area: 1/1;
    gap: 2px;
    padding: 0;
  }
  .ttl small {
    display: block;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .material-tabs {
    display: grid;
    grid-area: 1/2;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }
  .sensors-link {
    grid-area: 1/3;
    justify-self: end;
    width: min(100%, 200px);
  }
  .back-key {
    grid-area: 1/4;
    width: 112px;
  }
}
.tt-device.tt-local-panel .tt-maint.tt-filament .materials-header {
  .material-tabs button {
    contain: strict;
    font-weight: 500;
    filter: none;
    box-shadow: none;
    transform: translateZ(0);
    &.chosen {
      outline: 1px solid var(--blue);
      outline-offset: -2px;
    }
  }
  .ttl {
    min-width: 0;
    contain: layout paint;
  }
}
.tt-device.tt-portrait .tt-maint:is(.tt-thermal, .tt-calibration) .sub-header {
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  flex-wrap: nowrap;
  gap: 8px;
  padding: 16px 24px 20px;
  height: 144px;
  h2 {
    padding: 0;
  }
}
.tt-device.tt-portrait .tt-maint.tt-filament .materials-header {
  grid-template-columns: 1fr auto auto;
  grid-template-rows: 64px 64px;
  padding: 12px 24px 16px;
  height: 168px;
  .material-tabs {
    grid-area: 2/1/3/-1;
    max-width: 292px;
  }
  .back-key {
    grid-area: 1/3;
  }
  .sensors-link {
    grid-area: 1/2;
    width: 150px;
  }
}
@container (max-width:1020px) {
  .tt-device.tt-landscape .tt-maint.tt-filament .materials-header {
    grid-template-columns: minmax(120px, 23%) minmax(178px, 34%) 1fr auto;
    padding-inline: 16px;
    gap: 8px;
    .material-tabs {
      gap: 8px;
    }
    button {
      font-size: 17px;
    }
    .back-key {
      width: 88px;
    }
  }
  .tt-device.tt-landscape .tt-maint:is(.tt-thermal, .tt-calibration) .sub-header {
    padding-inline: 16px;
  }
}
@container (max-height:540px) {
  .tt-device.tt-landscape .tt-maint:is(.tt-thermal, .tt-calibration) .sub-header {
    padding-block: 0 4px;
    height: 60px;
    .split-tabs button {
      min-height: 52px;
      height: 52px;
      font-size: 18px;
      width: 112px;
    }
  }
  .tt-device.tt-landscape .tt-maint.tt-filament .materials-header {
    height: 74px;
    padding-block: 8px;
    button {
      min-height: 54px;
      height: 54px;
    }
  }
}
@container (max-width:519px) or (max-height:830px) {
  .tt-device.tt-portrait .tt-maint:is(.tt-thermal, .tt-calibration) .sub-header {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    height: auto;
    padding: 12px 16px;
    .split-tabs {
      gap: 6px;
    }
    .split-tabs button {
      height: 48px;
      min-height: 48px;
      width: clamp(64px, 20cqw, 104px);
      font-size: clamp(13px, 3.9cqw, 16px);
      padding: 2px;
      white-space: nowrap;
    }
    h2 {
      font-size: clamp(17px, 5cqw, 22px);
      line-height: 1.2;
    }
  }
  .tt-device.tt-portrait .tt-maint.tt-filament .materials-header {
    padding: 8px 16px;
    height: auto;
    grid-template-rows: auto auto;
    gap: 8px;
    .material-tabs {
      gap: 8px;
    }
    .ttl h1 {
      font-size: 23px;
    }
    .ttl small {
      font-size: 12px;
      white-space: normal;
      line-height: 1.2;
    }
    button {
      min-height: 46px;
      height: 46px;
      font-size: 16px;
    }
    .back-key {
      width: 64px;
    }
    .sensors-link {
      width: clamp(90px, 29cqw, 128px);
      font-size: 14px;
    }
  }
}
@container (max-width:360px) {
  .tt-device.tt-portrait .tt-maint.tt-filament .materials-header {
    padding-inline: 12px;
    gap: 6px;
  }
}
@container (max-height:420px) {
  .tt-device.tt-phone.tt-landscape .tt-maint.tt-classic {
    .work-header:not(.materials-header) {
      height: 48px;
      grid-template-columns: minmax(0, 1fr);
      padding: 4px 6px;
      .ttl {
        display: none;
      }
    }
    .main-tabs {
      gap: 4px;
      button {
        min-height: 40px;
        font-size: 13px;
        gap: 0;
      }
      .work-icon {
        width: 18px;
        height: 18px;
      }
    }
    .tt-motion .sub-header {
      display: none;
    }
  }
}
@container (max-height:420px) {
  .tt-device.tt-phone.tt-landscape .tt-maint:is(.tt-thermal, .tt-calibration) .sub-header {
    display: flex;
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    height: 44px;
    padding: 0 6px 4px;
    gap: 6px;
    h2 {
      padding: 0;
      font-size: 16px;
      line-height: 1.15;
    }
    .split-tabs {
      gap: 4px;
      button {
        height: 40px;
        min-height: 40px;
        width: clamp(100px, 16cqw, 124px);
        font-size: 14px;
      }
    }
  }
}
@container (max-height:420px) or (max-width:790px) {
  .tt-device.tt-phone.tt-landscape .tt-maint.tt-filament .materials-header {
    height: 48px;
    padding: 4px 6px;
    gap: 4px;
    grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) 64px;
    .ttl {
      display: none;
    }
    .material-tabs {
      grid-area: 1/1;
      gap: 4px;
    }
    .sensors-link {
      grid-area: 1/2;
    }
    .back-key {
      grid-area: 1/3;
    }
    button {
      min-height: 40px;
      height: 40px;
      padding: 2px;
      width: 100%;
      font-size: 14px;
    }
  }
}
</style>
