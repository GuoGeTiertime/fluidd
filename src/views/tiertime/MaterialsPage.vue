<template>
  <div
    class="materials-page"
    :class="{ 'sensor-page': mode === 'sensors', 'stacked-materials': stack }"
    @click.capture="guardInactive"
    @contextmenu.capture="guardInactive"
    @focusin.capture="guardInactive"
  >
    <div
      v-if="mode === 'sensors' || detail === 'slots'"
      class="detail-header"
    >
      <div class="detail-heading">
        <small>{{ sensorWords.path }}</small>
        <h1>{{ mode === 'sensors' ? sensorWords.sensors : ui.record }}</h1>
        <small v-if="detail">{{ recordLabel }}</small>
      </div>
      <button
        type="button"
        :disabled="pending"
        @click="mode === 'sensors' ? $emit('view', 'materials') : closeDetail()"
        >{{ ui.back }}</button
      >
    </div>
    <div
      v-if="mode === 'sensors'"
      class="sensor-area"
    >
      <diagnostics-page
        v-if="hasSensors"
        :active="active"
        @scope="$emit('scope', $event)"
      />
    </div>
    <manual-loading
      v-else-if="guide?.manual && active && mode === 'materials'"
      :target="guide"
      :wide="landscape"
      :reserved="localSlots"
      @saved="manualSaved"
      @optics="$emit('optics', $event)"
      @close="guide = null"
    />
    <feed-mode-guide
      v-else-if="guide && active && mode === 'materials'"
      :target="guide"
      :progress="progress[guide.buffer]"
      :cut="cutTicket"
      @progress="rememberProgress"
      @cut="rememberCut"
      @optics="$emit('optics', $event)"
      @close="guide = null"
    />
    <template v-else-if="tools.length">
      <nozzle-controls
        v-if="onNozzles || (keepTabs && stack)"
        :active="onNozzles && active"
        :class="{ 'nozzles-out': !onNozzles }"
        :inert="onNozzles && active ? null : ''"
        :aria-hidden="!onNozzles || !active"
        :landscape="landscape"
        :tool="tool"
        :local-temperatures="localTemperatures"
        @select="selectTool"
        @setup="openTemperature"
      />
      <nozzle-configuration
        v-if="detail === 'config'"
        :context="context"
        :wide="landscape"
        :name="displayName"
        :configured="hasLocalRecord"
        @close="closeDetail"
      />
      <material-choice
        v-else-if="picking"
        class="spool-picker"
        :title="detail === 'pickTool' ? words.viewNozzle : words.chooseSlot"
        :message="detail === 'pickTool' ? words.viewOnly : ''"
        :options="viewOptions"
        :paged="viewOptions.length > 24"
        @select="viewSelection"
        @close="closeDetail"
      />
      <feed-overview
        v-else-if="showOverview && allBuffers.length"
        :groups="allBuffers"
        :active="active && !onNozzles && !operation"
        :inert="active && !onNozzles && !operation ? null : ''"
        :aria-hidden="!active || onNozzles || !!operation"
        :landscape="landscape"
        :tool="tool"
        :notes="bufferNotes"
        :route-notes="routeNotes"
        @overview="$emit('overview', $event)"
        @select="openNode"
        @sensors="$emit('view', 'sensors')"
      />
      <section
        v-else-if="showOverview && landscape"
        :inert="onNozzles ? '' : null"
        :aria-hidden="onNozzles"
        class="external-wide"
      >
        <header>
          <h2>{{ words.feedTitle }}</h2>
          <small>{{ buffered ? words.pending : words.viewHint }}</small>
        </header>
        <div class="tool-row">
          <span>{{ words.view }}</span>
          <button
            v-for="index in tools.length <= 3 ? tools : []"
            :key="index"
            type="button"
            :class="{ 'main-key': tool === index, 'third-tool': tools.length === 3 }"
            :aria-pressed="index === tool"
            :data-tool="index"
            :disabled="pending"
            @click="viewTool(index)"
            >{{ toolText(index) }}</button
          >
          <button
            v-if="tools.length >= 3"
            type="button"
            class="nozzle-picker"
            :class="{ 'three-tools': tools.length === 3 }"
            :disabled="pending"
            @click="detail = 'pickTool'"
            >{{ toolText(tool) }} ▾</button
          >
          <span class="source-type">{{ buffered ? words.pending : words.external }}</span>
          <button
            type="button"
            :disabled="pending || !slots.length"
            @click="detail = 'pickSlot'"
            @contextmenu.prevent="detail = 'slots'"
            >{{ words.chooseRecord }}</button
          >
        </div>
        <div class="external-panels">
          <article class="record-panel">
            <h3>{{ toolText(tool) }} · {{ buffered ? words.waitingData : words.external }}</h3>
            <button
              type="button"
              class="external-card"
              :disabled="pending || !slots.length"
              @click="detail = 'pickSlot'"
              @contextmenu.prevent="detail = 'slots'"
            >
              <strong>{{ toolText(tool) }}</strong>
              <span class="spool-name"
                ><i :style="{ background: swatch }" />{{
                  hasRecord ? displayName : words.empty
                }}</span
              >
              <span>{{ weight }}</span>
              <small>{{ buffered ? words.feedTopology : words.externalHint }}</small>
            </button>
            <small>{{ words.blueHint }}</small>
          </article>
          <article class="record-operations">
            <div class="summary">
              <span>{{ words.viewing }}{{ context }}</span>
              <h3>{{ hasRecord ? displayName : words.empty }}</h3>
            </div>
            <div class="record-actions">
              <button
                type="button"
                :disabled="slot == null || pending"
                @click="openEditor"
                >{{ words.editRecord }}</button
              >
              <button
                type="button"
                class="main-key"
                :disabled="slot == null || pending"
                @click="openEditor"
                @contextmenu.prevent="detail = 'slots'"
                >{{ words.spoolRecord }}</button
              >
              <button
                type="button"
                :disabled="!canConfigure"
                @click="detail = 'config'"
                >{{ words.nozzleShort }}</button
              >
              <button
                type="button"
                :disabled="slot == null || pending"
                @click="detail = 'temperature'"
                >{{ words.materialTemps }}</button
              >
            </div>
          </article>
        </div>
      </section>
      <section
        v-else-if="showOverview"
        :inert="onNozzles ? '' : null"
        :aria-hidden="onNozzles"
        class="ordinary-spool"
      >
        <div class="tool-row">
          <template v-if="slots.length <= 2">
            <button
              v-for="n in slots"
              :key="n"
              type="button"
              :data-record="n"
              :aria-pressed="slot === n"
              :class="{
                'main-key': slot === n,
                long: slots.length === 2 && slotText(n).length > 20
              }"
              :disabled="pending"
              @click="viewRecord(n)"
              @contextmenu.prevent="detail = 'slots'"
              >{{ slotText(n) }}</button
            >
          </template>
          <button
            v-else
            type="button"
            :disabled="pending"
            @click="detail = 'pickSlot'"
            @contextmenu.prevent="detail = 'slots'"
            >{{ context }}</button
          >
        </div>
        <div class="ordinary-summary">
          <div class="ordinary-title"
            ><span :style="{ background: swatch }" /><div
              ><h2>{{ hasRecord ? displayName : words.notSet }}</h2
              ><small>{{ context }}</small></div
            ></div
          >
          <div class="stock">{{ words.remaining }}{{ weight }}</div>
          <div class="weight-track"><span :style="{ width: percent + '%' }" /></div>
          <span class="material-summary">{{ summary }}</span>
          <small>{{ buffered ? words.noStatus : words.recordHint }}</small>
        </div>
        <button
          type="button"
          class="main-key"
          :disabled="slot == null || pending"
          @click="openEditor"
          >{{ hasRecord ? words.editRecord : words.configure }}</button
        >
        <div class="record-actions">
          <button
            type="button"
            :disabled="pending"
            @click="openEditor"
            @contextmenu.prevent="detail = 'slots'"
            >{{ words.actions }}</button
          >
          <button
            type="button"
            :disabled="!canConfigure"
            @click="detail = 'config'"
            >{{ words.nozzleConfig }}</button
          >
        </div>
      </section>
      <spool-editor
        v-else-if="isEditor && slot != null && detail"
        :tool="tool"
        :slot-id="slot"
        :tab="detail"
        :setup-extrusion="setupExtrusion"
        :wide="landscape"
        :target="editorChannel"
        :note="note"
        :remaining="grams"
        :store="storeNote"
        :allow-remove="canRemoveNote"
        @tab="detail = $event"
        @close="closeDetail"
      />
      <section
        v-else-if="detail === 'slots'"
        class="spool-detail"
      >
        <div class="detail-panel">
          <h3>{{ ui.choose }}</h3>
          <div class="grid-pair">
            <button
              v-for="n in slots"
              :key="n"
              type="button"
              class="field"
              :aria-pressed="slot === n"
              @click="choose(n)"
            >
              <small
                >{{ ui.spool }} {{ n + 1
                }}{{ n === activeSlot(tool) ? ' · ' + ui.usedSource : '' }}</small
              >
              <strong>{{ noteFor(n).name || noteFor(n).kind || slotValue(n) }}</strong>
            </button>
            <button
              type="button"
              @click="newSlot = true"
              >{{ ui.spool }}…</button
            >
          </div>
          <small>{{ slot == null ? ui.noAssignment : ui.noSwitch }}</small>
        </div>
        <div class="detail-panel">
          <h3>{{ recordLabel }} · {{ slot == null ? '—' : displayName }}</h3>
          <button
            type="button"
            class="main-key"
            :disabled="slot == null"
            @click="openEditor"
            >{{ ui.edit }}</button
          >
          <button
            type="button"
            :disabled="slot == null"
            @click="detail = 'temperature'"
            >{{ ui.materialTemp }}</button
          >
          <button
            v-if="!buffered && supports('BIND_TOOL_MATERIAL')"
            type="button"
            :disabled="!bindCommand"
            @click="bind"
            >{{ ui.bind }} T{{ tool }}</button
          >
          <button
            type="button"
            class="danger-key"
            :disabled="!canRemoveNote"
            @click="removeNote"
            >{{ ui.delete }}</button
          >
          <small
            v-if="storageError"
            class="warn"
            >{{ ui.localError }}</small
          >
        </div>
        <number-pad
          v-if="newSlot"
          :title="ui.spool"
          :min="1"
          :max="1000"
          :initial="(slot ?? 0) + 1"
          :wide="landscape"
          @apply="choose($event - 1)"
          @close="newSlot = false"
        />
      </section>
    </template>
    <span
      v-else
      class="notice"
      >{{ ui.waiting }}</span
    >
    <feed-operation
      v-if="operation && active && mode === 'materials'"
      :target="operation"
      :material="bufferNotes[operation.tool]?.name || ''"
      :cut="cutTicket"
      @cut="rememberCut"
      @optics="$emit('optics', $event)"
      @close="operation = null"
      @guide="openGuide"
    />
  </div>
</template>
<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import type { FeedTarget } from './bufferActions'
import ControlMixin from './ControlMixin'
import { hardwareLimit, integer, numberValue, record, toolKey } from './controls'
import type { MaterialField } from './controls'
import DiagnosticsPage from './DiagnosticsPage.vue'
import feedLocales from './feedLocales.json'
import FeedModeGuide from './FeedModeGuide.vue'
import type { ModeProgress } from './feedModes'
import FeedOperation from './FeedOperation.vue'
import FeedOverview from './FeedOverview.vue'
import { bufferRows, cutContext, routeReady, storedSlots, viewedSlot } from './feeds'
import type { SpoolNote } from './feeds'
import ManualLoading from './ManualLoading.vue'
import MaterialChoice from './MaterialChoice.vue'
import NozzleConfiguration from './NozzleConfiguration.vue'
import NozzleControls from './NozzleControls.vue'
import { nozzleFamily } from './nozzleMode'
import NumberPad from './NumberPad.vue'
import { panelSession } from './panelSession'
import { languageId } from './settingsLabels'
import { routeSlot, slotBusy } from './spoolEditor'
import SpoolEditor from './SpoolEditor.vue'
import spoolLocales from './spoolLocales.json'

type Detail = 'pickTool' | 'pickSlot' | 'slots' | 'edit' | 'config' | 'temperature' | 'parameters'

@Component({
  components: {
    DiagnosticsPage,
    NozzleControls,
    NozzleConfiguration,
    NumberPad,
    FeedOverview,
    FeedModeGuide,
    ManualLoading,
    MaterialChoice,
    FeedOperation,
    SpoolEditor
  }
})
export default class MaterialsPage extends ControlMixin {
  @Prop({ type: String, required: true }) readonly mode!: string
  @Prop({ type: Boolean, default: true }) readonly active!: boolean
  // A short switch can reuse both layouts. Inactive panes are inert and
  // drop their editors, pending confirmations and display subscriptions.
  private keepTabs = false
  private tabsTimer?: ReturnType<typeof setTimeout>
  // Older panel WebKit lacks native inert. The active pane covers the
  // other one. Block synthetic clicks and keyboard focus on the latter
  // without invalidating the style of every lamp and channel on each tap.
  guardInactive(event: Event) {
    const target = event.target
    if (!(target instanceof Element) || !target.closest('[inert]')) return
    event.preventDefault()
    event.stopPropagation()
    if (event.type === 'focusin' && target instanceof HTMLElement) target.blur()
  }
  get onNozzles() {
    return this.mode === 'nozzles'
  }
  get stack() {
    return (
      panelSession.active &&
      this.mode !== 'sensors' &&
      !this.detail &&
      !this.guide &&
      !this.operation
    )
  }
  get showOverview() {
    return !this.detail && (!this.onNozzles || this.keepTabs)
  }
  @Watch('onNozzles')
  keepPreviousTab() {
    this.releaseTabs()
    if (!this.active || !this.stack || document.hidden) return
    this.keepTabs = true
    this.tabsTimer = setTimeout(() => this.releaseTabs(), 750)
  }
  releaseTabs() {
    clearTimeout(this.tabsTimer)
    this.keepTabs = false
  }
  get sensorWords() {
    return feedLocales[languageId(this.$i18n.locale)]
  }
  sensorsLoaded = false
  get hasSensors() {
    return this.sensorsLoaded || (this.active ? panelSession.status.ready : this.buffered)
  }
  @Watch('hasSensors', { immediate: true })
  markReady() {
    if (this.mode === 'sensors' && this.hasSensors) this.sensorsLoaded = true
  }
  @Watch('active')
  hidden() {
    if (this.active) return
    this.releaseTabs()
    this.cancelConfirmation()
    this.closeDetail()
  }

  @Prop({ type: Number, default: null }) readonly initialTool!: number | null

  created() {
    if (this.mode === 'sensors') return
    document.addEventListener('visibilitychange', this.visibility)
    this.refreshLocalSlots()
    if (this.initialTool != null && this.tools.includes(this.initialTool)) {
      this.selectTool(this.initialTool)
    }
  }

  @Prop({ type: Boolean, required: true }) readonly landscape!: boolean
  editorChannel: FeedTarget | null = null
  operation: FeedTarget | null = null
  guide: (FeedTarget & { manual?: true }) | null = null
  manualSaved(slot: number) {
    this.$set(this.notes, slot, this.readLocalNote(slot))
    this.refreshLocalSlots()
    this.$emit('note')
  }
  progress: Record<string, ModeProgress> = {}
  openGuide() {
    if (!this.operation || this.operation.feeder || this.pending) return
    this.guide = this.operation
    this.operation = null
  }
  @Watch('guide')
  showGuide() {
    this.reportDetail()
  }
  rememberProgress(state: ModeProgress | null) {
    if (!this.guide) return
    if (state) this.$set(this.progress, this.guide.buffer, state)
    else this.$delete(this.progress, this.guide.buffer)
  }
  cutTicket = ''
  private expireCut?: ReturnType<typeof setTimeout>
  get cutKey() {
    if (
      !this.cutTicket ||
      !this.active ||
      this.mode !== 'materials' ||
      !this.feedAllowed ||
      document.hidden
    ) {
      return ''
    }
    return cutContext(this.buffer)
  }
  @Watch('printerKey')
  @Watch('live')
  resetPath() {
    if (this.picking) this.closeDetail()
    this.guide = null
    this.progress = {}
    this.rememberCut('')
    this.operation = null
  }
  @Watch('cutKey')
  discardCut() {
    if (this.cutTicket && this.cutKey !== this.cutTicket) this.rememberCut('')
  }
  rememberCut(ticket: string) {
    clearTimeout(this.expireCut)
    this.cutTicket = ticket
    if (ticket) this.expireCut = setTimeout(() => this.rememberCut(''), 60000)
  }
  beforeDestroy() {
    this.releaseTabs()
    clearTimeout(this.expireCut)
    document.removeEventListener('visibilitychange', this.visibility)
  }
  visibility() {
    if (document.hidden) {
      this.releaseTabs()
      if (this.isEditor || this.picking || this.detail === 'config') this.closeDetail()
      this.rememberCut('')
      this.guide = null
    }
  }
  get picking() {
    return this.detail === 'pickSlot' || this.detail === 'pickTool'
  }
  get viewOptions() {
    if (!this.picking) return []
    const tools = this.detail === 'pickTool'
    return (tools ? this.tools : this.slots).map(n => ({
      value: String(n),
      label: tools ? this.toolText(n) : this.slotText(n)
    }))
  }
  viewSelection(value: string) {
    const pickTool = this.detail === 'pickTool'
    const valid = this.viewOptions.some(item => item.value === value)
    this.closeDetail()
    if (!valid || !this.active || document.hidden || this.pending || !this.live) return
    if (pickTool) this.viewTool(Number(value))
    else this.viewRecord(Number(value))
  }
  private viewedSlots: Record<number, number> = {}
  viewTool(tool: number) {
    if (!this.landscape || this.pending || this.buffered || !this.tools.includes(tool)) return
    this.selectTool(tool)
    this.selectedSlot = this.viewedSlots[tool] ?? null
  }
  get isEditor() {
    return this.detail === 'edit' || this.detail === 'temperature' || this.detail === 'parameters'
  }
  get recordLabel() {
    return this.slot == null ? this.ui.unset : this.ui.spool + ' ' + (this.slot + 1)
  }
  get allBuffers() {
    return bufferRows(this.machine).filter(row => this.tools.includes(row.tool))
  }
  get localTemperatures() {
    return Object.fromEntries(this.tools.map(n => [n, this.noteFor(this.activeSlot(n)).extrude]))
  }
  get routeNotes() {
    const rows = this.allBuffers
    return Object.fromEntries(
      rows.map(row => [
        row.key,
        Object.fromEntries(
          row.channels.map(c => {
            const slot = routeSlot(rows, row, c.name, this.materials.bindings)
            const note = this.noteFor(slot)
            return [c.name, { ...note, name: note.name || note.kind }]
          })
        )
      ])
    )
  }
  get bufferNotes() {
    return Object.fromEntries(
      this.tools.map(n => {
        const slot = this.activeSlot(n)
        const note = this.noteFor(slot)
        const label =
          slot != null && numberValue(record(this.materials.profiles[slot]).extrude) != null
            ? this.ui.spool + ' ' + (slot + 1)
            : undefined
        return [n, { ...note, name: note.name || note.kind || label }]
      })
    )
  }
  get hasLocalRecord() {
    return Object.values(this.note).some(v => v !== undefined && v !== '')
  }
  get words() {
    return spoolLocales[languageId(this.$i18n.locale)]
  }
  get hasRecord() {
    return this.hasLocalRecord || !!this.spool
  }
  get swatch() {
    return this.hasRecord ? this.note.color || '#0971ce' : '#40505e'
  }
  get context() {
    return (
      this.toolText(this.tool) +
      ' · ' +
      this.words.spool.replace('%1', this.slot == null ? '—' : String(this.slot + 1))
    )
  }
  toolText(tool: number) {
    return this.words.nozzle.replace('%1', String(tool + 1))
  }
  slotText(n: number) {
    const note = this.noteFor(n)
    const name =
      note.name || note.kind || (n === this.slot && this.spool?.filament_name) || this.words.empty
    return this.words.spool.replace('%1', String(n + 1)) + ' · ' + name
  }
  get summary() {
    if (!this.hasRecord) return this.words.emptyHint
    return (
      this.words.extrusion +
      this.temperatureText('extrude') +
      '    ' +
      this.words.bedLabel +
      (this.note.bed == null ? '—' : this.note.bed + ' °C') +
      '    PA ' +
      (this.note.pressureAdvance?.toFixed(3) ?? '—')
    )
  }
  get canConfigure() {
    return (
      this.idle &&
      this.hasLocalRecord &&
      !this.buffered &&
      this.supports('RUN_SHELL_COMMAND') &&
      !!nozzleFamily(
        this.machine['gcode_macro VAR_MODEL'],
        this.machine.configfile.settings,
        this.tools
      )
    )
  }
  viewRecord(n: number) {
    if (this.pending || this.buffered || !this.slots.includes(n)) return
    if (!this.landscape && this.tools.includes(n)) this.selectedTool = n
    this.selectedSlot = n
    if (this.landscape) this.viewedSlots[this.tool] = n
  }
  get percent() {
    if (!this.note.capacity || this.note.weight == null) return 0
    return Math.min(100, Math.max(0, (100 * this.note.weight) / this.note.capacity))
  }
  selectedTool: number | null = null
  selectedSlot: number | null = null
  bufferKey = ''
  channel = ''
  detail: Detail | null = null
  setupExtrusion = false
  newSlot = false
  notes: Record<number, SpoolNote> = {}
  storageError = false

  get tool() {
    return this.selectedTool != null && this.tools.includes(this.selectedTool)
      ? this.selectedTool
      : this.tools.includes(this.activeTool)
        ? this.activeTool
        : (this.tools[0] ?? 0)
  }
  get buffers() {
    return this.allBuffers.filter(row => row.tool === this.tool)
  }
  get buffer() {
    return this.buffers.find(item => item.key === this.bufferKey) ?? this.buffers[0]
  }
  get selected() {
    const channels = this.buffer?.channels ?? []
    return (
      channels.find(row => row.name === this.channel) ??
      channels.find(row => row.active) ??
      channels[0]
    )
  }

  get slot() {
    return viewedSlot(
      this.selectedSlot,
      this.activeSlot(this.tool),
      this.buffered,
      !this.buffer?.manual && this.selected?.active
    )
  }
  localSlots: number[] = []
  refreshLocalSlots() {
    try {
      const keys = Object.keys(localStorage)
      this.localSlots = [
        ...storedSlots(this.legacyNoteNamespace, keys),
        ...storedSlots(this.noteNamespace, keys)
      ]
    } catch {
      this.localSlots = []
    }
  }
  get slots() {
    const values = new Set<number>([...this.tools, ...this.localSlots])
    for (const name of Object.keys(this.materials.profiles)) {
      const slot = numberValue(name)
      if (integer(slot)) values.add(slot)
    }
    if (this.slot != null) values.add(this.slot)
    return [...values].sort((a, b) => a - b)
  }

  get spool() {
    return this.tool === this.activeTool &&
      this.slot === this.activeSlot(this.tool) &&
      this.$typedState.spoolman.connected
      ? this.$typedGetters['spoolman/getActiveSpool']
      : undefined
  }
  get displayName() {
    const fallback = this.hasRecord ? this.ui.unnamedMaterial : this.ui.unnamed
    return this.note.name || this.note.kind || this.spool?.filament_name || fallback
  }
  get grams() {
    return this.note.weight ?? this.spool?.remaining_weight ?? undefined
  }
  get weight() {
    const grams = this.grams
    return grams != null ? Math.round(grams) + ' g' : '—'
  }

  get note() {
    return this.noteFor(this.slot)
  }

  noteFor(slot: number | undefined): SpoolNote {
    if (slot === undefined) return {}
    if (this.notes[slot]) return this.notes[slot]
    return this.readLocalNote(slot)
  }
  storeNote(note: SpoolNote | null) {
    if (this.slot == null) return false
    try {
      const key = this.noteNamespace + this.slot
      if (note) localStorage.setItem(key, JSON.stringify(note))
      else localStorage.removeItem(key)
      // Migrate only the legacy slot explicitly saved or removed by the user.
      const legacy = this.legacyNoteNamespace + this.slot
      if (legacy !== key) localStorage.removeItem(legacy)
      this.$set(this.notes, this.slot, note ?? {})
      this.refreshLocalSlots()
      this.$emit('note')
      this.storageError = false
      return true
    } catch {
      this.storageError = true
      return false
    }
  }
  openEditor() {
    this.detail = this.slot == null ? 'slots' : 'edit'
  }
  get canRemoveNote() {
    return (
      this.slot != null &&
      this.hasLocalRecord &&
      this.idle &&
      (!this.materials.supported || this.materials.ready) &&
      !slotBusy(this.slot, this.materials.bindings, this.allBuffers)
    )
  }
  async removeNote() {
    const key = this.noteNamespace + this.slot
    if (
      (await this.$confirm(this.ui.delete + '?')) &&
      this.detail === 'slots' &&
      this.canRemoveNote &&
      key === this.noteNamespace + this.slot &&
      this.storeNote(null)
    ) {
      this.closeDetail()
    }
  }
  get maximum() {
    return hardwareLimit(toolKey(this.tool), this.toolConfig(this.tool))
  }
  get bindCommand() {
    const value = this.temperatureValue('extrude')
    if (
      !this.feedAllowed ||
      this.buffered ||
      !this.materials.ready ||
      !this.supports('BIND_TOOL_MATERIAL') ||
      !integer(this.slot) ||
      !integer(value, this.minExtrusion(this.tool), this.maximum) ||
      Number(this.materials.bindings[this.tool]) === this.slot
    ) {
      return
    }
    return 'BIND_TOOL_MATERIAL TOOL=' + this.tool + ' FILAMENT=' + this.slot
  }
  bind() {
    this.runChecked(
      () => this.bindCommand,
      'T' +
        this.tool +
        ' · ' +
        this.recordLabel +
        ' · ' +
        this.temperatureText('extrude') +
        '\n' +
        this.ui.bindConfirm
    )
  }
  slotValue(n: number) {
    const value =
      numberValue(record(this.materials.profiles[n]).extrude) ??
      (!this.materials.supported ? this.noteFor(n).extrude : undefined)
    return value ? value + ' °C' : this.ui.unset
  }
  temperatureValue(field: MaterialField) {
    if (this.slot == null) return
    if (!this.materials.supported) return field === 'extrude' ? this.note.extrude : undefined
    return numberValue(record(this.materials.profiles[this.slot])[field])
  }
  temperatureText(field: MaterialField) {
    const value = this.temperatureValue(field)
    return value != null ? value + ' °C' : this.ui.unset
  }
  openNode(key: string, name: string, detail: 'route' | 'config' | 'edit') {
    const row = this.allBuffers.find(item => item.key === key)
    if (!row || this.pending || (name && !row.channels.some(item => item.name === name))) return
    this.selectTool(row.tool)
    this.selectBuffer(key)
    this.viewChannel(name)
    if (detail === 'edit' && name) {
      const slot = routeSlot(this.allBuffers, row, name, this.materials.bindings)
      if (slot != null) this.selectedSlot = slot
    }
    this.$nextTick(() => {
      if (
        this.mode !== 'materials' ||
        this.buffer?.key !== key ||
        (name && this.selected?.name !== name)
      ) {
        return
      }
      if (detail === 'route' || detail === 'config') {
        this.operation = { buffer: key, feeder: name, tool: row.tool, name: row.name }
      } else if (row.manual && this.buffer.manual && this.materials.supported) {
        this.guide = { buffer: key, feeder: '', tool: row.tool, name: row.name, manual: true }
      } else if (
        name &&
        this.selectedSlot != null &&
        this.selectedSlot === routeSlot(this.allBuffers, this.buffer, name, this.materials.bindings)
      ) {
        this.editorChannel = { buffer: key, feeder: name, tool: row.tool, name: row.name }
        this.openEditor()
      } else this.detail = 'slots'
    })
  }
  @Watch('detail')
  reportDetail() {
    this.$emit('guide', !!this.guide || this.isEditor || this.picking || this.detail === 'config')
    this.$emit('nested', !!this.detail || !!this.guide)
    this.newSlot = false
    this.$el.scrollTop = 0
  }
  selectTool(tool: number) {
    this.selectedTool = tool
    this.selectBuffer('')
  }
  selectBuffer(key: string) {
    this.bufferKey = key
    this.viewChannel('')
  }
  viewChannel(name: string) {
    this.channel = name
    this.selectedSlot = null
  }
  choose(n: number) {
    if (!integer(n)) return
    this.selectedSlot = n
    this.newSlot = false
    this.detail = 'slots'
  }
  openTemperature(tool: number) {
    if (this.mode !== 'nozzles' || !this.tools.includes(tool) || !this.idle) return
    this.selectTool(tool)
    this.$emit('view', 'materials')
    this.$nextTick(() => {
      if (this.mode !== 'materials' || this.tool !== tool || !this.idle) return
      if (this.buffer && (!routeReady(this.allBuffers, tool) || this.activeSlot(tool) == null)) {
        this.openNode(this.buffer.key, '', 'config')
        return
      }
      const slot = this.activeSlot(tool)
      if (slot === undefined || !this.materials.ready) {
        this.detail = this.slot == null ? 'slots' : 'temperature'
        return
      }
      this.selectedSlot = slot
      this.setupExtrusion = true
      this.detail = 'temperature'
    })
  }
  @Watch('noteNamespace')
  resetNotes() {
    this.refreshLocalSlots()
    this.notes = {}
    this.viewedSlots = {}
    this.selectedTool = null
    this.selectedSlot = null
    this.selectBuffer('')
  }
  @Watch('slot')
  clearEditor() {
    if (this.isEditor) this.closeDetail()
  }
  @Watch('mode')
  @Watch('tool')
  @Watch('printerKey')
  closeDetail() {
    this.guide = null
    this.operation = null
    this.newSlot = false
    this.setupExtrusion = false
    this.editorChannel = null
    this.detail = null
    this.storageError = false
  }
}
</script>
<style scoped lang="scss">
.materials-page {
  min-height: 0;
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  --margin: 24px;
  button {
    font-size: 19px;
    font-weight: 400;
    min-width: 0;
    padding: 4px 8px;
  }
  button.main-key {
    font-weight: 600;
  }
  small {
    font-size: 14px;
  }
  i {
    display: inline-block;
    width: 18px;
    height: 18px;
    border-radius: 4px;
    border: 1px solid var(--border);
    margin-right: 10px;
    vertical-align: middle;
  }
}
.materials-page.stacked-materials {
  // On the LCD, the nested sensor grids must not contribute to the
  // header's intrinsic size or reflow when the tab title changes.
  display: block;
  position: relative;
  overflow: hidden;
  > .feed-overview,
  > .external-wide,
  > .ordinary-spool,
  > .nozzle-controls {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    min-width: 0;
  }
  > .feed-overview,
  > .external-wide,
  > .ordinary-spool {
    contain: strict;
    transform: translateZ(0);
  }
  > .nozzle-controls {
    z-index: 1;
    background: var(--bg);
    contain: strict;
    transform: translateZ(0);
    will-change: transform;
    &.nozzles-out {
      transform: translate3d(105%, 0, 0);
    }
  }
}
.materials-page .spool-picker {
  flex: 1;
  min-height: 0;
}
.external-wide {
  min-height: 0;
  flex: 1;
  padding: 12px 16px 16px;
  display: grid;
  grid-template-rows: 68px 64px minmax(278px, 1fr);
  gap: 12px;
  overflow: auto;
  scrollbar-width: thin;
  > header {
    padding: 0 8px 4px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
    h2 {
      font-size: 22px;
      line-height: 32px;
    }
    small {
      font-size: 13px;
    }
  }
  .tool-row {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 15px;
    color: var(--muted);
    button {
      width: 116px;
      font-size: 22px;
      height: 100%;
      min-height: 0;
    }
    button:last-child {
      width: 160px;
      font-size: 18px;
    }
    .nozzle-picker {
      width: 144px;
      &.three-tools {
        display: none;
      }
    }
    .source-type {
      margin-left: auto;
    }
  }
}
.external-panels {
  display: grid;
  grid-template-columns: minmax(0, 53fr) minmax(0, 32fr);
  gap: 12px;
  min-height: 0;
  article {
    background: var(--panel);
    border-radius: 12px;
    border: 1px solid var(--line);
    padding: 13px;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  h3 {
    font-size: 22px;
  }
  .record-panel {
    h3 {
      height: 54px;
      display: flex;
      align-items: center;
    }
    > small {
      min-height: 36px;
      display: flex;
      align-items: flex-start;
    }
  }
  .external-card {
    flex: 1;
    text-align: left;
    width: 100%;
    max-width: 480px;
    max-height: 280px;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    justify-content: space-between;
    padding: 18px 13px;
    gap: 4px;
    > * {
      line-height: 1.32;
    }
    i {
      margin-right: 5px;
    }
    background: var(--panel);
    min-height: 0;
    strong {
      font-size: 21px;
    }
    .spool-name {
      font-size: 18px;
      font-weight: 400;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    span:not(.spool-name) {
      font-size: 15px;
      color: var(--muted);
    }
  }
  .summary {
    flex: 1;
    min-height: 0;
    overflow: auto;
    scrollbar-width: thin;
    display: flex;
    flex-direction: column;
    gap: 8px;
    color: var(--blue);
    font-size: 16px;
    h3 {
      font-size: 23px;
      color: var(--text);
      overflow-wrap: anywhere;
    }
  }
}
.record-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  button {
    height: 100%;
    min-height: 0;
  }
}
.record-operations .record-actions {
  flex: none;
  height: clamp(170px, calc(100% - 99px), 224px);
  margin-bottom: 10px;
  button {
    font-size: 22px;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }
}
.ordinary-spool {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 0 24px 12px;
  min-height: 0;
  overflow: auto;
  scrollbar-width: thin;
  > * {
    flex: none;
  }
  .tool-row {
    display: flex;
    gap: 12px;
  }
  .tool-row button,
  > button {
    flex: 1 0 0;
    min-height: 80px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    &.long {
      font-size: 19px;
    }
    font-size: 22px;
  }
  > button {
    flex: none;
    margin-top: 4px;
  }
  .record-actions {
    height: 64px;
    gap: 12px;
    button {
      font-size: 22px;
      overflow-wrap: anywhere;
    }
  }
}
.ordinary-summary {
  padding: 20px 20px 12px;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: 92px 52px 6px 1fr 20px;
  color: var(--muted);
  > span,
  small {
    overflow: hidden;
    white-space: pre;
    text-overflow: ellipsis;
  }
  .material-summary {
    font-size: 16px;
    line-height: 24px;
    align-self: end;
    margin-bottom: 7px;
  }
  background: var(--panel);
  border-radius: 16px;
  min-height: 256px;
  .ordinary-title {
    display: flex;
    align-items: flex-start;
    gap: 20px;
    small {
      display: block;
      font-size: 16px;
      line-height: 24px;
    }
    > span {
      margin-top: 4px;
      width: 56px;
      height: 56px;
      border-radius: 12px;
      border: 1px solid var(--border);
      flex: none;
    }
    > div {
      min-width: 0;
    }
  }
  h2 {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 26px;
    line-height: 40px;
    color: var(--text);
    font-weight: 400;
  }
  .stock {
    color: var(--text);
    line-height: 46px;
    font-size: 32px;
  }
  .weight-track {
    height: 6px;
    border-radius: 3px;
    overflow: hidden;
    background: var(--raised);
    span {
      display: block;
      background: var(--blue);
      height: 100%;
    }
  }
}
.detail-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px var(--margin);
  flex: none;
  button {
    min-height: 64px;
    min-width: 112px;
  }
}
.detail-heading {
  min-width: 0;
  display: grid;
  gap: 2px;
  h1 {
    font-size: 26px;
  }
  small {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
}
.spool-detail {
  display: grid;
  min-height: 0;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px 20px;
  align-content: start;
  align-items: start;
  padding: 6px var(--margin) 16px;
  overflow: auto;
  scrollbar-width: thin;
  flex: 1;
}
.detail-panel {
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 16px;
  padding: 18px;
}
.detail-panel {
  display: grid;
  gap: 16px;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
  .field {
    min-height: 88px;
    position: relative;
    align-items: start;
    padding: 10px 22px 10px 12px;
    gap: 6px;
    &::after {
      content: '›';
      color: var(--blue);
      font-size: 22px;
      position: absolute;
      right: 10px;
      top: calc(50% - 14px);
    }
    strong {
      display: block;
      max-width: 100%;
      color: var(--text);
      font-weight: 400;
      font-size: 20px;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
  }
}
.materials-page.sensor-page {
  .detail-header {
    min-height: 88px;
    button {
      font-size: 22px;
      min-width: 112px;
      min-height: 64px;
    }
    small {
      font-size: 13px;
      line-height: 18px;
    }
    h1 {
      font-size: 22px;
      line-height: 34px;
    }
  }
  .sensor-area {
    padding-bottom: 24px;
  }
  @container (max-width:500px) or (max-height:450px) {
    .detail-header {
      min-height: 76px;
      h1 {
        font-size: 20px;
      }
      button {
        font-size: 17px;
        min-width: 88px;
        min-height: 52px;
      }
    }
  }
}
.sensor-area {
  overflow: auto;
  flex: 1;
  min-height: 0;
  scrollbar-width: thin;
  padding: 0 var(--margin) 12px;
}
.tt-portrait {
  .spool-detail {
    grid-template-columns: minmax(0, 1fr);
  }
}
@container (max-width:890px) {
  .external-wide .tool-row {
    button.third-tool {
      display: none;
    }
    .nozzle-picker.three-tools {
      display: block;
    }
  }
}
@container (max-width:900px) or (max-height:545px) {
  .materials-page {
    --margin: 16px;
  }
  .external-wide {
    padding: 4px 16px 10px;
    gap: 8px;
    grid-template-rows: 52px 48px minmax(242px, 1fr);
    > header h2 {
      font-size: 21px;
    }
    button {
      font-size: 16px;
    }
    .external-panels {
      grid-template-columns: minmax(0, 56fr) minmax(0, 44fr);
    }
    .external-panels article {
      padding: 10px;
      gap: 8px;
    }
    .external-panels h3 {
      height: auto;
      font-size: 19px;
    }
    .summary {
      font-size: 14px;
      gap: 4px;
    }
    .record-actions {
      margin-bottom: 0;
      height: clamp(128px, calc(60cqh - 148px), 172px);
      gap: 8px;
    }
    .record-actions button {
      padding: 3px;
    }
  }
  .materials-page .detail-header {
    padding-block: 8px;
    button {
      font-size: 16px;
      min-height: 48px;
      min-width: 78px;
    }
  }
  .detail-panel {
    padding: 12px;
    gap: 10px;
  }
}
@container (max-width:519px) or (max-height:710px) {
  .tt-portrait .ordinary-spool {
    padding-inline: var(--margin);
    gap: 12px;
    .tool-row button,
    > button {
      min-height: 52px;
      font-size: 18px;
    }
    .record-actions {
      height: 52px;
      button {
        font-size: 16px;
      }
    }
  }
  .ordinary-summary {
    min-height: 206px;
    grid-template-rows: 70px 42px 6px 1fr 20px;
    padding: 14px;
    .material-summary {
      font-size: 14px;
    }
    .stock {
      font-size: 26px;
    }
    .ordinary-title h2 {
      font-size: clamp(18px, 5.1cqw, 22px);
      white-space: normal;
      line-height: 1.2;
      overflow-wrap: anywhere;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
    }
  }
}
@container (max-width:519px) {
  .materials-page {
    --margin: 12px;
  }
  .materials-page .detail-header small {
    font-size: 12px;
  }
  .detail-heading h1 {
    font-size: 22px;
  }
  .detail-panel .field {
    min-height: 72px;
    padding: 6px 19px 6px 9px;
    strong {
      font-size: 17px;
    }
  }
  .spool-detail {
    gap: 10px;
  }
  .detail-panel button {
    font-size: 16px;
    min-height: 44px;
  }
}
@container (min-width:520px) {
  .materials-page.sensor-page {
    --margin: 24px;
  }
}
@container (max-height:420px) or (max-width:790px) {
  .tt-phone.tt-landscape .external-wide {
    padding: 0 6px 6px;
    gap: 6px;
    grid-template-rows: auto 40px max-content;
    align-content: start;
    > header {
      padding: 0;
      h2 {
        font-size: 17px;
        line-height: 1.2;
      }
    }
    .tool-row {
      gap: 4px;
      button {
        flex: 1;
        font-size: 14px;
        padding: 2px;
        &:last-child {
          flex: 1.4;
        }
      }
    }
    .external-panels {
      gap: 6px;
      grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
      article {
        gap: 6px;
        padding: 6px;
      }
      h3,
      .external-card strong,
      .external-card .spool-name {
        font-size: 16px;
      }
      .external-card {
        padding: 6px;
      }
      small {
        font-size: 13px;
        min-height: 0;
      }
      .record-actions {
        height: auto;
        grid-template-rows: repeat(2, minmax(48px, auto));
        gap: 6px;
        button {
          font-size: 14px;
          line-height: 1.2;
        }
      }
    }
  }
}
@container (max-width:650px) {
  .tt-phone.tt-landscape .external-wide .tool-row > span {
    display: none;
  }
}
@container (max-height:360px) {
  .tt-phone.tt-landscape .sensor-page {
    --margin: 8px;
    .detail-header {
      min-height: 52px;
      padding-block: 4px;
      h1 {
        font-size: 18px;
        line-height: 1.2;
      }
      small {
        display: none;
      }
      button {
        min-height: 44px;
      }
    }
    .sensor-area {
      padding-bottom: 6px;
    }
  }
}
</style>
