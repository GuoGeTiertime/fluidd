<template>
  <div
    class="materials-page"
    :class="{ 'sensor-page': mode === 'sensors' }"
  >
    <div
      v-if="mode === 'sensors' || detail"
      class="detail-header"
    >
      <div class="detail-heading">
        <small>{{ sensorWords.path }}</small>
        <h1>{{ mode === 'sensors' ? sensorWords.sensors : detailTitle }}</h1>
        <small v-if="detail">{{ detailLabel }}</small>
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
        v-if="mode === 'nozzles'"
        :landscape="landscape"
        :tool="tool"
        :local-temperatures="localTemperatures"
        @select="selectTool"
        @setup="openTemperature"
      />
      <feed-overview
        v-else-if="!detail && allBuffers.length"
        :groups="allBuffers"
        :landscape="landscape"
        :tool="tool"
        :notes="bufferNotes"
        @select="openNode"
        @sensors="$emit('view', 'sensors')"
      />
      <section
        v-else-if="!detail && landscape"
        class="external-wide"
      >
        <header>
          <h2>{{ ui.feed }}</h2>
          <small>{{ buffered ? ui.feedLoading : ui.viewSafe }}</small>
        </header>
        <div class="tool-row">
          <span>{{ ui.view }}</span>
          <button
            v-for="index in tools"
            :key="index"
            type="button"
            :class="{ 'main-key': tool === index }"
            :aria-pressed="index === tool"
            :data-tool="index"
            :disabled="pending"
            @click="selectTool(index)"
            >{{ ui.nozzle }} {{ index + 1 }}</button
          >
          <span class="source-type">{{ buffered ? ui.waiting : ui.external }}</span>
          <button
            type="button"
            @click="detail = 'slots'"
            >{{ ui.choose }}</button
          >
        </div>
        <div class="external-panels">
          <article class="record-panel">
            <h3>{{ ui.nozzle }} {{ tool + 1 }} · {{ buffered ? ui.waiting : ui.external }}</h3>
            <button
              type="button"
              class="external-card"
              @click="detail = 'slots'"
            >
              <strong>{{ ui.nozzle }} {{ tool + 1 }}</strong>
              <span class="spool-name"
                ><i
                  v-if="note.color"
                  :style="{ background: note.color }"
                />{{ hasRecord ? displayName : ui.noMaterial }}</span
              >
              <span>{{ weight }}</span>
              <small>{{ buffered ? ui.feedLoading : ui.manualHint }}</small>
            </button>
            <small>{{ ui.sourceHint }}</small>
          </article>
          <article class="record-operations">
            <div class="summary">
              <span>{{ ui.selected }} · {{ recordLabel }}</span>
              <h3>{{ hasRecord ? displayName : ui.unnamed }}</h3>
              <small
                >{{ ui.externalSource }} · {{ ui.nozzle }} {{ tool + 1 }} /
                {{ activeRecord }}</small
              >
            </div>
            <div class="record-actions">
              <button
                type="button"
                :disabled="slot == null || pending"
                @click="openEditor"
                >{{ ui.edit }}</button
              >
              <button
                type="button"
                class="main-key"
                @click="detail = 'slots'"
                >{{ ui.record }}</button
              >
              <button
                type="button"
                @click="detail = 'config'"
                >{{ ui.nozzleSettings }}</button
              >
              <button
                type="button"
                :disabled="slot == null || pending"
                @click="detail = 'temperature'"
                >{{ ui.materialTemp }}</button
              >
            </div>
          </article>
        </div>
      </section>
      <section
        v-else-if="!detail"
        class="ordinary-spool"
      >
        <div class="tool-row">
          <button
            v-for="index in tools"
            :key="index"
            type="button"
            :data-tool="index"
            :aria-pressed="tool === index"
            :class="{ 'main-key': tool === index }"
            @click="selectTool(index)"
          >
            {{ index === tool ? recordLabel : ui.nozzle + ' ' + (index + 1) }}
          </button>
        </div>
        <div class="ordinary-summary">
          <div class="ordinary-title"
            ><span :style="{ background: note.color || '#40505e' }" /><div
              ><h2>{{ displayName }}</h2><small>{{ recordLabel }}</small></div
            ></div
          >
          <div class="stock">{{ ui.remaining }} {{ weight }}</div>
          <div class="weight-track"><span :style="{ width: percent + '%' }" /></div>
          <span>{{ ui.extrude }} · {{ temperatureText('extrude') }}</span>
          <small>{{ buffered ? ui.feedLoading : ui.external + ' · ' + ui.noSwitch }}</small>
        </div>
        <button
          type="button"
          class="main-key"
          :disabled="slot == null || pending"
          @click="openEditor"
          >{{ hasRecord ? ui.edit : ui.configureMaterial }}</button
        >
        <div class="record-actions">
          <button
            type="button"
            @click="detail = 'slots'"
            >{{ ui.spoolActions }}</button
          >
          <button
            type="button"
            @click="detail = 'config'"
            >{{ ui.nozzleSettings }}</button
          >
        </div>
      </section>
      <section
        v-else-if="isEditor"
        class="editor-view"
      >
        <div class="editor-body">
          <article class="spool-preview">
            <screen-icon
              :src="spoolIcon"
              :style="{ color: note.color || '#40505e' }"
            />
            <div
              ><span>{{ displayName }}</span><span>{{ weight }}</span
              ><small>{{ ui.measureHint }}</small></div
            >
          </article>
          <article class="edit-panel">
            <div class="editor-tabs">
              <button
                v-for="tab in editorTabs"
                :key="tab.key"
                type="button"
                :aria-pressed="tab.key === detail"
                :class="{ 'main-key': detail === tab.key }"
                @click="detail = tab.key"
                >{{ ui[tab.label] }}</button
              >
            </div>
            <div class="editor-fields">
              <template v-if="detail === 'temperature'">
                <button
                  v-for="field in fields"
                  :key="field"
                  type="button"
                  class="field"
                  :disabled="!canEdit || !limits(field).max"
                  @click="editing = field"
                >
                  <small>{{ ui[field] }}</small><strong>{{ temperatureText(field) }}</strong>
                </button>
              </template>
              <template v-else-if="detail === 'parameters'">
                <button
                  type="button"
                  class="field"
                  @click="amount = 'weight'"
                  ><small>{{ ui.correctWeight }}</small><strong>{{ weight }}</strong></button
                >
                <button
                  type="button"
                  class="field"
                  @click="amount = 'capacity'"
                  ><small>{{ ui.capacityWeight }}</small>
                  <strong>{{ note.capacity ? note.capacity + ' g' : '—' }}</strong></button
                >
              </template>
              <template v-else>
                <button
                  v-for="entry in descriptions"
                  :key="entry.key"
                  type="button"
                  class="field"
                  @click="editText(entry.key)"
                >
                  <small>{{ ui[entry.label] }}</small>
                  <strong
                    ><i
                      v-if="entry.key === 'color' && note.color"
                      :style="{ background: note.color }"
                    />{{ note[entry.key] || '—' }}</strong
                  >
                </button>
              </template>
            </div>
            <small v-if="detail === 'temperature'">{{
              materials.supported
                ? ui.deviceData + ' · ' + (materials.ready ? ui.deviceTemps : ui.waiting)
                : ui.local
            }}</small>
            <small v-else>{{ ui.browserOnly }}</small>
            <small
              v-if="storageError"
              class="warn"
              role="alert"
              >{{ ui.localError }}</small
            >
          </article>
        </div>
        <footer class="detail-footer">
          <button
            type="button"
            @click="detail = 'slots'"
            >{{ ui.spoolActions }}</button
          >
          <small>{{ ui.confirmFields }}</small>
          <button
            type="button"
            @click="closeDetail"
            >{{ ui.finishEdit }}</button
          >
        </footer>
        <number-pad
          v-if="editing && canEdit"
          :title="ui[editing]"
          :min="limits(editing).min"
          :max="limits(editing).max"
          :initial="temperatureValue(editing) ?? 0"
          @apply="saveTemperature"
          @close="editing = null"
        />
        <number-pad
          v-if="amount"
          :title="amount === 'capacity' ? ui.capacityWeight : ui.correctWeight"
          :min="amount === 'capacity' ? 1 : 0"
          :max="99999"
          :initial="note[amount] ?? 0"
          unit="g"
          @apply="saveAmount"
          @close="amount = null"
        />
        <text-pad
          v-if="description"
          :title="descriptionLabel"
          :color="description === 'color'"
          :initial="textDraft"
          :limit="description === 'color' ? 7 : description === 'kind' ? 32 : 42"
          @close="description = null"
          @apply="saveText"
        />
      </section>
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
            :disabled="slot == null || !hasLocalRecord"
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
          unit=""
          @apply="choose($event - 1)"
          @close="newSlot = false"
        />
      </section>
      <section
        v-else
        class="spool-detail"
      >
        <div class="detail-panel">
          <template v-if="buffer">
            <h3>{{ ui.buffer }} {{ bufferIndex + 1 }} · {{ ui.nozzle }} {{ tool + 1 }}</h3>
            <div class="data-line"
              >{{ ui.feedMode }}<strong>{{ buffer.manual ? ui.manual : ui.auto }}</strong></div
            >
            <div class="data-line"
              >{{ ui.usedSource }}<strong>{{ buffer.active || '—' }}</strong></div
            >
            <div class="data-line"
              >{{ ui.state }}<strong>{{ warning || feedStatus(buffer.mode) }}</strong></div
            >
            <button
              v-for="(item, i) in buffer.channels"
              :key="item.name"
              type="button"
              @click="openNode(buffer.key, item.name, 'route')"
            >
              {{ ui.route }} {{ channelLabel(bufferIndex, i) }} · {{ feedStatus(item.state) }}
            </button>
          </template>
          <template v-else>
            <h3>{{ ui.nozzle }} {{ tool + 1 }}</h3>
            <div class="data-line">{{ ui.binding }}<strong>{{ activeRecord }}</strong></div>
            <div class="data-line"
              >{{ ui.diameter
              }}<strong>{{ toolConfig(tool).nozzle_diameter ?? '—' }} mm</strong></div
            >
            <div class="data-line"
              >{{ ui.minExtrude }}<strong>{{ minExtrusion(tool) }} °C</strong></div
            >
            <div class="data-line">{{ ui.maxTemp }}<strong>{{ maximum || '—' }} °C</strong></div>
            <div
              v-if="tools.length > 1"
              class="data-line"
              >{{ ui.singleMode }}<strong>{{ singleTool ? ui.on : ui.off }}</strong></div
            >
          </template>
        </div>
        <div class="detail-panel">
          <h3>{{ buffer ? ui.bufferStatus : ui.nozzleSettings }}</h3>
          <button
            v-if="buffer"
            type="button"
            @click="$emit('view', 'sensors')"
            >{{ ui.sensors }}</button
          >
          <button
            type="button"
            @click="detail = 'slots'"
            >{{ ui.record }}</button
          >
          <button
            type="button"
            @click="$emit('view', 'nozzles')"
            >{{ ui.nozzles }} · T{{ tool }}</button
          >
          <small>{{ ui.noSwitch }}</small>
        </div>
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
import {
  hardwareLimit,
  integer,
  numberValue,
  profileCommand,
  record,
  temperatureFields,
  toolKey
} from './controls'
import type { MaterialField } from './controls'
import DiagnosticsPage from './DiagnosticsPage.vue'
import feedLocales from './feedLocales.json'
import FeedModeGuide from './FeedModeGuide.vue'
import type { ModeProgress } from './feedModes'
import FeedOperation from './FeedOperation.vue'
import FeedOverview from './FeedOverview.vue'
import { bufferRows, channelLabel, cutContext, storedSlots, viewedSlot } from './feeds'
import type { SpoolNote } from './feeds'
import spoolIcon from './icons/feed_spool.svg'
import ManualLoading from './ManualLoading.vue'
import NozzleControls from './NozzleControls.vue'
import NumberPad from './NumberPad.vue'
import { panelSession } from './panelSession'
import ScreenIcon from './ScreenIcon.vue'
import { languageId } from './settingsLabels'
import TextPad from './TextPad.vue'

type Detail = 'slots' | 'edit' | 'config' | 'temperature' | 'parameters'
type Description = 'name' | 'kind' | 'color'

@Component({
  components: {
    DiagnosticsPage,
    NozzleControls,
    NumberPad,
    TextPad,
    FeedOverview,
    FeedModeGuide,
    ManualLoading,
    FeedOperation,
    ScreenIcon
  }
})
export default class MaterialsPage extends ControlMixin {
  @Prop({ type: String, required: true }) readonly mode!: string
  @Prop({ type: Boolean, default: true }) readonly active!: boolean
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
    this.$emit('guide', !!this.guide)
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
    clearTimeout(this.expireCut)
    document.removeEventListener('visibilitychange', this.visibility)
  }
  visibility() {
    if (document.hidden) {
      this.rememberCut('')
      this.guide = null
    }
  }
  readonly channelLabel = channelLabel
  readonly editorTabs = [
    { key: 'edit', label: 'materialInfo' },
    { key: 'temperature', label: 'materialTemp' },
    { key: 'parameters', label: 'weights' }
  ] as const
  readonly descriptions = [
    { key: 'kind', label: 'materialType' },
    { key: 'name', label: 'materialName' },
    { key: 'color', label: 'color' }
  ] as const
  amount: 'capacity' | 'weight' | null = null
  description: Description | null = null
  textDraft = ''
  get isEditor() {
    return this.detail === 'edit' || this.detail === 'temperature' || this.detail === 'parameters'
  }
  get descriptionLabel() {
    const key = this.descriptions.find(item => item.key === this.description)?.label
    return key ? this.ui[key] : ''
  }
  get activeRecord() {
    const n = this.activeSlot(this.tool)
    return n == null ? this.ui.unset : this.ui.spool + ' ' + (n + 1)
  }
  get recordLabel() {
    return this.slot == null ? this.ui.unset : this.ui.spool + ' ' + (this.slot + 1)
  }
  get detailLabel() {
    if (this.detail === 'config') {
      return this.buffer
        ? this.ui.buffer + ' ' + (this.bufferIndex + 1)
        : this.ui.nozzle + ' ' + (this.tool + 1)
    }
    return this.recordLabel
  }
  get bufferIndex() {
    return this.buffer ? this.allBuffers.indexOf(this.buffer) : -1
  }
  get allBuffers() {
    return bufferRows(this.machine).filter(row => this.tools.includes(row.tool))
  }
  get localTemperatures() {
    return Object.fromEntries(this.tools.map(n => [n, this.noteFor(this.activeSlot(n)).extrude]))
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
  get hasRecord() {
    return this.hasLocalRecord || !!this.spool || this.temperatureValue('extrude') != null
  }
  get percent() {
    if (!this.note.capacity || this.note.weight == null) return 0
    return Math.min(100, Math.max(0, (100 * this.note.weight) / this.note.capacity))
  }
  readonly spoolIcon = spoolIcon
  selectedTool: number | null = null
  selectedSlot: number | null = null
  bufferKey = ''
  channel = ''
  detail: Detail | null = null
  editing: MaterialField | null = null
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
  get warning() {
    const b = this.buffer
    return b
      ? !b.powered
        ? this.ui.off
        : b.error || (b.jam ? this.ui.jam : b.runout ? this.ui.empty : '')
      : ''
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
  get detailTitle() {
    switch (this.detail) {
      case 'slots':
        return this.ui.record
      case 'config':
        return this.buffered ? this.ui.bufferStatus : this.ui.nozzleSettings
      default:
        return this.ui.materialEditor
    }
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
  get weight() {
    const grams = this.note.weight ?? this.spool?.remaining_weight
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
  editText(key: Description) {
    this.textDraft = this.note[key] || (key === 'color' ? '#67b5ff' : '')
    this.description = key
  }
  saveText(value: string) {
    const field = this.description
    if (!field || !this.isEditor) return
    if (field === 'color' && !/^#[0-9a-f]{6}$/i.test(value)) return
    const text = value.slice(0, field === 'kind' ? 32 : 42)
    this.storeNote({ ...this.note, [field]: text || undefined })
    this.description = null
  }
  saveAmount(value: number) {
    const field = this.amount
    this.amount = null
    if (!field || !this.isEditor || !integer(value, field === 'capacity' ? 1 : 0, 99999)) return
    this.storeNote({
      ...this.note,
      weight: value,
      ...(field === 'capacity' ? { capacity: value } : {})
    })
  }
  async removeNote() {
    const key = this.noteNamespace + this.slot
    if (
      (await this.$confirm(this.ui.delete + '?')) &&
      this.detail === 'slots' &&
      key === this.noteNamespace + this.slot &&
      this.storeNote(null)
    ) {
      this.closeDetail()
    }
  }
  get maximum() {
    return hardwareLimit(toolKey(this.tool), this.toolConfig(this.tool))
  }
  get fields(): MaterialField[] {
    return this.materials.supported ? temperatureFields : ['extrude']
  }
  get canEdit() {
    return (
      this.feedAllowed &&
      this.slot != null &&
      (!this.materials.supported ||
        (this.materials.ready && this.supports('SET_MATERIAL_TEMPERATURE')))
    )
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
  limits(field: MaterialField) {
    if (field === 'drying_temperature') return { min: 1, max: 500 }
    const tools = this.tools.filter(
      tool => this.activeSlot(tool) === this.slot || tool === this.tool
    )
    const max = Math.min(...tools.map(tool => hardwareLimit(toolKey(tool), this.toolConfig(tool))))
    const min =
      field === 'standby'
        ? 0
        : field === 'extrude'
          ? Math.max(...tools.map(tool => this.minExtrusion(tool)))
          : 1
    return { min, max }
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
  saveTemperature(value: number) {
    const field = this.editing
    this.editing = null
    if (!field || !this.canEdit || this.slot == null) return
    const { min, max } = this.limits(field)
    if (!integer(value, min, max)) return
    if (!this.materials.supported) {
      if (field === 'extrude') this.storeNote({ ...this.note, extrude: value })
      return
    }
    const slot = this.slot
    this.runChecked(
      () => {
        const current = this.limits(field)
        if (this.canEdit && this.materials.ready && slot === this.slot) {
          return profileCommand(slot, field, value, current.min, current.max)
        }
      },
      this.recordLabel + ' · ' + this.ui[field] + ' ' + value + ' °C\n' + this.ui.confirmSave
    )
  }
  openNode(key: string, name: string, detail: 'route' | 'config' | 'edit') {
    const row = this.allBuffers.find(item => item.key === key)
    if (!row || this.pending || (name && !row.channels.some(item => item.name === name))) return
    this.selectTool(row.tool)
    this.selectBuffer(key)
    this.viewChannel(name)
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
      } else this.openEditor()
    })
  }
  @Watch('detail')
  reportDetail() {
    this.$emit('nested', !!this.detail || !!this.guide)
    this.amount = null
    this.description = null
    this.editing = null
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
  openTemperature() {
    this.selectBuffer('')
    this.$emit('view', 'materials')
    this.$nextTick(() => {
      this.detail = this.slot == null ? 'slots' : 'temperature'
    })
  }
  @Watch('noteNamespace')
  resetNotes() {
    this.refreshLocalSlots()
    this.notes = {}
    this.selectedTool = null
    this.selectedSlot = null
    this.selectBuffer('')
  }
  @Watch('slot')
  clearEditor() {
    this.editing = null
    if (this.isEditor) this.closeDetail()
  }
  @Watch('mode')
  @Watch('tool')
  @Watch('printerKey')
  closeDetail() {
    this.guide = null
    this.operation = null
    this.editing = null
    this.newSlot = false
    this.amount = null
    this.description = null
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
.external-wide {
  min-height: 0;
  flex: 1;
  padding: 12px 16px 16px;
  display: grid;
  grid-template-rows: 64px 64px minmax(254px, 1fr);
  gap: 12px;
  overflow: auto;
  scrollbar-width: thin;
  > header {
    padding-inline: 8px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
    h2 {
      font-size: 25px;
    }
    small {
      font-size: 13px;
    }
  }
  .tool-row {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 16px;
    color: var(--muted);
    button {
      width: 116px;
      height: 100%;
      min-height: 0;
    }
    button:last-child {
      width: 160px;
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
    padding: 14px;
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
      height: 46px;
      display: flex;
      align-items: center;
    }
    > small {
      min-height: 24px;
      display: flex;
      align-items: center;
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
    padding: 12px;
    gap: 4px;
    background: var(--panel);
    min-height: 0;
    strong {
      font-size: 21px;
    }
    .spool-name {
      font-size: clamp(22px, 2.85cqw, 32px);
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .spool-name:has(i) {
      font-size: 18px;
    }
    span:not(.spool-name) {
      font-size: 17px;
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
    gap: 6px;
    color: var(--muted);
    font-size: 16px;
    h3 {
      font-size: 23px;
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
  height: clamp(132px, calc(70cqh - 250px), 224px);
}
.ordinary-spool {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 0 var(--margin) 12px;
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
    flex: 1 0 auto;
    min-height: 80px;
    font-size: 22px;
  }
  > button {
    flex: none;
  }
  .record-actions {
    height: 64px;
  }
}
.ordinary-summary {
  padding: 20px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 10px;
  background: var(--panel);
  border-radius: 16px;
  min-height: 256px;
  .ordinary-title {
    display: flex;
    align-items: center;
    gap: 20px;
    > span {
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
  }
  .stock {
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
.detail-header,
.detail-footer {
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
.editor-view {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.editor-body,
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
.spool-preview,
.edit-panel,
.detail-panel {
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 16px;
  padding: 18px;
}
.spool-preview {
  min-height: 144px;
  display: flex;
  align-items: center;
  gap: 20px;
  .tt-symbol {
    width: 72px;
    height: 72px;
  }
  > div {
    min-width: 0;
    display: grid;
    gap: 6px;
    font-size: 25px;
    overflow-wrap: anywhere;
  }
}
.edit-panel,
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
.editor-tabs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  button {
    font-size: 16px;
    min-height: 60px;
  }
}
.editor-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.detail-footer button {
  min-width: 25%;
  max-width: 40%;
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
  .editor-body,
  .spool-detail {
    grid-template-columns: minmax(0, 1fr);
  }
}
@container (max-width:940px) or (max-height:555px) {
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
      height: clamp(128px, calc(60cqh - 148px), 172px);
      gap: 8px;
    }
    .record-actions button {
      padding: 3px;
    }
  }
  .materials-page .detail-header,
  .materials-page .detail-footer {
    padding-block: 8px;
    button {
      font-size: 16px;
      min-height: 48px;
      min-width: 78px;
    }
  }
  .detail-panel,
  .edit-panel {
    padding: 12px;
    gap: 10px;
  }
  .edit-panel .editor-tabs {
    gap: 6px;
    button {
      font-size: 14px;
      padding: 4px;
      min-height: 48px;
    }
  }
}
@container (max-width:519px) or (max-height:710px) {
  .tt-portrait .ordinary-spool {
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
    min-height: 190px;
    padding: 14px;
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
  .materials-page .detail-header small,
  .materials-page .detail-footer small {
    font-size: 12px;
  }
  .detail-heading h1 {
    font-size: 22px;
  }
  .spool-preview {
    padding: 12px;
    min-height: 100px;
    gap: 14px;
    .tt-symbol {
      width: 56px;
      height: 56px;
    }
    > div {
      font-size: 20px;
      gap: 3px;
    }
  }
  .edit-panel .field,
  .detail-panel .field {
    min-height: 72px;
    padding: 6px 19px 6px 9px;
    strong {
      font-size: 17px;
    }
  }
  .editor-fields {
    gap: 8px;
  }
  .editor-body,
  .spool-detail {
    gap: 10px;
  }
  .detail-panel button {
    font-size: 16px;
    min-height: 44px;
  }
  .detail-footer {
    gap: 6px;
  }
  .detail-footer small {
    line-height: 1.2;
  }
}
@container (min-width:520px) {
  .materials-page.sensor-page {
    --margin: 24px;
  }
}
</style>
