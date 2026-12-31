<template>
  <div
    v-if="!page"
    class="cal-hub"
  >
    <button
      v-for="item in options"
      :key="item.key"
      type="button"
      :disabled="!enabled(item.key)"
      :data-calibration="item.key"
      :aria-label="item.key === 'resonance' ? ui.resonanceTile : ui[item.key]"
      :title="enabled(item.key) ? undefined : ui.unavailable"
      @click="open(item.key)"
    >
      <small>{{ ui[item.category] }}</small>
      <span>{{ item.key === 'resonance' ? ui.resonanceTile : ui[item.key] }}</span>
    </button>
  </div>
  <xyz-page
    v-else-if="page === 'dual'"
    :landscape="landscape"
    @back="close"
  />
  <bed-mesh-page
    v-else-if="page === 'mesh'"
    :wide="landscape"
    @back="close"
  />
  <calibration-frame
    v-else
    :key="page"
    :title="title"
    :subtitle="subtitle"
    @back="close"
  >
    <div
      v-if="page === 'pid'"
      class="cal-pid"
    >
      <button
        v-for="item in pidHeaters"
        :key="item.key"
        type="button"
        class="cal-field"
        :disabled="!idle || !validHeater(item)"
        :aria-label="heaterName(item)"
        @click="selectHeater(item)"
      >
        <small>{{ heaterName(item) }}</small>
        <span>{{ ui.pidSet }}</span>
      </button>
      <div class="warn">{{ ui.pidReport }}</div>
    </div>
    <div
      v-else-if="page === 'height'"
      class="cal-height"
    >
      <h2>{{ ui.offset }}　{{ offset == null ? '—' : offset.toFixed(3) + ' mm' }}</h2>
      <div class="cal-description">{{ ui.block }}</div>
      <div class="cal-blocks">
        <button
          v-for="block in blocks"
          :key="block"
          type="button"
          :disabled="!idle || !enabled('height')"
          @click="adjustHeight(block)"
        >
          N{{ block }}: {{ block === 5 ? '0.0' : ((block - 5) / 100).toFixed(2) }}
        </button>
      </div>
      <small>{{ ui.heightTip }}</small>
    </div>
    <div
      v-else-if="page === 'dimensions'"
      class="cal-skew"
    >
      <div class="cal-tabs">
        <button
          v-for="(tab, i) in measureTabs"
          :key="tab"
          type="button"
          :aria-pressed="measurementTab === i"
          @click="measurementTab = i"
          >{{ ui[tab] }}</button
        >
      </div>
      <small>{{ measurementTab ? ui.diagonalsSub : ui.edgesSub }}</small>
      <div class="cal-measures">
        <button
          v-for="item in measurementFields"
          :key="item.label"
          class="cal-field"
          type="button"
          :aria-label="item.label"
          @click="measurement = item"
        >
          <small>{{ item.label }}</small>
          <span>{{ measures[item.row][item.side] || '—' }}</span>
        </button>
      </div>
      <div class="cal-mini-actions">
        <button
          type="button"
          :disabled="!idle"
          @click="modelDialog = true"
          >{{ ui.printModel }}</button
        >
        <button
          type="button"
          @click="clearMeasurements"
          >{{ ui.clearInput }}</button
        >
        <button
          type="button"
          :disabled="!resetCommand"
          @click="resetSkew"
          >{{ ui.resetSkew }}</button
        >
      </div>
      <small :class="{ warn: invalidInput || configurationPending }">{{
        configurationPending ? ui.resolveChanges : ui.tolerance
      }}</small>
    </div>
    <div
      v-else-if="page === 'capacity'"
      class="cal-capacity"
    >
      <button
        v-for="item in capacityFields"
        :key="item.key"
        type="button"
        class="cal-field"
        :class="'test-' + item.key"
        :aria-label="item.label"
        @click="editing = item.key"
      >
        <small>{{ item.label }}</small><span>{{ capacity[item.key] }} {{ item.unit }}</span>
      </button>
      <small
        >{{ ui.volumeFlow }}: {{ volume.toFixed(1) }} mm³/s · {{ ui.scanSpeed }}:
        {{ (volume / 0.2 / 0.45).toFixed(0) }} mm/s</small
      >
      <small
        v-if="activeTool !== 0"
        class="warn"
        >{{ ui.useActive }} · T0</small
      >
    </div>
    <template
      v-if="page === 'height' || page === 'capacity' || page === 'dimensions'"
      #actions
    >
      <button
        v-if="page === 'height'"
        type="button"
        class="main-key"
        :disabled="!idle"
        @click="modelDialog = true"
        >{{ ui.printCalibration }}</button
      >
      <button
        v-else
        type="button"
        class="main-key"
        :disabled="page === 'dimensions' ? !skewReady : !script"
        @click="start"
      >
        {{ page === 'capacity' ? ui.capacityGo : ui.applyCalibration }}
      </button>
    </template>
    <template
      v-if="measurement || field"
      #keypad
      ><calibration-pad
        v-if="measurement"
        kind="measurement"
        :wide="landscape"
        :initial="Number(measures[measurement.row][measurement.side])"
        :min="10"
        :max="1000"
        @apply="saveMeasurement"
        @close="measurement = null" />
      <calibration-pad
        v-else-if="field"
        :context="editing === 'pid' ? 'T' + activeTool : ''"
        :wide="landscape"
        :kind="editing === 'pid' ? 'pid' : 'capacity'"
        :initial="field.initial"
        :min="field.min"
        :max="field.max"
        @apply="update"
        @close="editing = null"
    /></template>
    <panel-dialog
      v-if="unchanged"
      variant="confirm"
      :title="ui.height"
      :message="ui.noAdjust"
      :accept="calibrationWords.ok"
      @accept="unchanged = false"
      @close="unchanged = false"
    />
    <calibration-print
      v-if="modelDialog && active"
      :height="page === 'height'"
      @close="modelDialog = false"
      @files="$emit('model-files')"
      @start="$emit('submit-model', $event)"
    />
    <panel-dialog
      v-if="skewNotice && active && page === 'dimensions'"
      variant="confirm"
      :title="skewNotice.title"
      :message="skewNotice.message"
      :accept="calibrationWords.ok"
      @accept="skewNotice = null"
      @close="skewNotice = null"
    />
  </calibration-frame>
</template>
<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import BedMeshPage from './BedMeshPage.vue'
import {
  capacityScript,
  dimensions,
  emptyMeasures,
  pidMacro,
  pidRange,
  pidScript,
  skewCommand
} from './calibration'
import CalibrationControl from './CalibrationControl'
import CalibrationFrame from './CalibrationFrame.vue'
import CalibrationPad from './CalibrationPad.vue'
import { integer, numberValue, record } from './controls'
import type { HeatItem } from './controls'
import PanelDialog from './PanelDialog.vue'
import { panelSession } from './panelSession'
import { nozzleNumber } from './printer'

const options = [
  { key: 'dimensions', category: 'geometry' },
  { key: 'height', category: 'geometry' },
  { key: 'dual', category: 'geometry' },
  { key: 'pid', category: 'editorTemperature' },
  { key: 'mesh', category: 'platform' },
  { key: 'resonance', category: 'motion' },
  { key: 'capacity', category: 'test' }
] as const
type Page = (typeof options)[number]['key']
type Field = 'speed' | 'length' | 'count' | 'temperature'

type Measurement = { row: number; side: number; label: string }

@Component({
  components: {
    XyzPage: () => import('./XyzPage.vue'),
    CalibrationPrint: () => import('./CalibrationPrint.vue'),
    CalibrationPad,
    CalibrationFrame,
    BedMeshPage,
    PanelDialog
  }
})
export default class CalibrationPage extends CalibrationControl {
  @Prop(Boolean) readonly landscape!: boolean
  @Prop(Boolean) readonly active!: boolean
  @Watch('active')
  leaveDual(active: boolean) {
    if (!active) {
      this.measurement = null
      this.modelDialog = false
      this.skewNotice = null
      this.editing = null
      if (this.page === 'dual' || this.page === 'mesh') this.close()
    }
  }
  readonly blocks = [7, 8, 9, 4, 5, 6, 1, 2, 3]
  readonly measureTabs = ['edges', 'diagonals'] as const
  measurementTab = 0
  measurement: Measurement | null = null
  measures = emptyMeasures()
  page: Page | null = null
  selected = ''
  pidTemp = 0
  capacity = { speed: 5, temperature: 0, length: 50, count: 3 }
  editing: Field | 'pid' | null = null
  unchanged = false
  modelDialog = false
  skewNotice: { title: string; message: string } | null = null

  @Watch('page')
  frameChanged() {
    panelSession.show(this.page === 'mesh' ? 'mesh' : 'main')
    this.$emit('deep', !!this.page)
  }

  @Watch('printerKey')
  resetPrinter() {
    this.close()
    this.clearMeasurements()
  }

  get title() {
    switch (this.page) {
      case 'capacity':
        return this.ui.capacityTitle
      case 'dimensions':
        return this.ui.skewTitle
      case 'pid':
        return this.ui.pidTitle
      default:
        return this.page ? this.ui[this.page] : ''
    }
  }
  get subtitle() {
    switch (this.page) {
      case 'capacity':
        return this.ui.capacitySub
      case 'dimensions':
        return this.ui.skewSub
      case 'pid':
        return this.ui.pidSub
      case 'height':
        return this.ui.heightSub
      default:
        return ''
    }
  }
  get options() {
    return options.filter(item => item.key !== 'dual' || this.tools.length > 1)
  }

  get measurementFields() {
    const first = this.measurementTab * 3
    return dimensions.slice(first, first + 3).flatMap((entry, i) =>
      [0, 1].map(side => ({
        row: first + i,
        side,
        label:
          !first && side
            ? this.ui.nominal + ' ' + entry[2]
            : (first ? entry[0] : entry[2]) + ' · ' + entry[1 + side]
      }))
    )
  }
  get invalidInput() {
    return this.measures.some(([a, b], i) => a || (i >= 3 && b)) && !skewCommand(this.measures)
  }
  saveMeasurement(value: number) {
    if (!this.measurement || !Number.isFinite(value) || value < 10 || value > 1000) return
    const { row, side } = this.measurement
    this.$set(this.measures[row], side, value.toFixed(2))
    this.measurement = null
  }
  clearMeasurements() {
    this.measures = emptyMeasures()
  }
  get configurationPending() {
    return (
      this.machine.configfile.save_config_pending === true ||
      Object.keys(record(this.machine.configfile.save_config_pending_items)).length > 0
    )
  }
  get skewReady() {
    return (
      this.active &&
      this.idle &&
      this.page === 'dimensions' &&
      !this.configurationPending &&
      this.enabled('dimensions')
    )
  }
  get resetCommand() {
    if (this.skewReady && this.supports('RESET_SKEW')) {
      return 'RESET_SKEW\nSKEW_PROFILE SAVE=skew_shrink\nSAVE_CONFIG'
    }
  }
  resetSkew() {
    const w = this.calibrationWords
    this.runChecked(
      () => this.resetCommand,
      this.calibrationPrompt(w.resetTitle, w.resetMessage + '\n' + this.ui.restart, w.reset),
      false,
      (script, key) => this.sendCorrections(script, key, true)
    )
  }
  async sendCorrections(script: string, key: string, reset = false) {
    const w = this.calibrationWords
    const notice = { title: w.request, message: reset ? w.resetSent : w.saved }
    this.skewNotice = notice
    try {
      const response = await SocketActions.printerGcodeScript(script, {
        wait: key,
        suppressError: true
      })
      if (response === 'ok') return
    } catch {
      // A SAVE_CONFIG restart can drop the socket before the reply.
    }
    if (this.skewNotice === notice) {
      this.skewNotice = { title: w.unknown, message: this.ui.checkSkew }
    }
  }
  get pidHeaters() {
    return this.heatOptions.filter(item => {
      const n = nozzleNumber(item.key)
      const name = pidMacro(item)
      return (
        (!n || n - 1 === this.activeTool) &&
        name &&
        item.editable &&
        item.max > 0 &&
        this.supports(name)
      )
    })
  }
  get pidContext() {
    return JSON.stringify([
      this.printerKey,
      this.activeTool,
      this.activeSlot(this.activeTool),
      this.activeSlot(0)
    ])
  }
  @Watch('pidContext')
  cancelTarget() {
    this.selected = ''
    this.editing = null
    this.cancelConfirmation()
  }
  heaterName(item: HeatItem) {
    const n = nozzleNumber(item.key)
    return n
      ? this.ui.nozzle + ' T' + (n - 1)
      : item.key === 'heater_bed'
        ? this.ui.bed
        : this.ui.chamber
  }
  get bedSetting() {
    const slot = this.activeSlot(0)
    const value =
      slot === undefined
        ? undefined
        : numberValue(record(this.materials.profiles[slot]).bed_temperature)
    return value && value > 0 ? Math.round(value) : 60
  }
  validHeater(item: HeatItem) {
    const { min, max } = pidRange(item, this.bedSetting)
    return min <= max
  }
  get pidTarget() {
    return this.pidHeaters.find(item => item.key === this.selected)
  }
  get nozzle() {
    return this.heatOptions.find(item => item.key === 'extruder')
  }

  get variables() {
    return record(this.machine.save_variables?.variables)
  }
  get offset() {
    return numberValue(this.variables.pb_bond)
  }
  get capacityFields() {
    return [
      { key: 'speed', label: this.ui.speed, min: 1, max: 20, unit: 'mm/s' },
      {
        key: 'temperature',
        label: this.ui.editorTemperature,
        min: this.minExtrusion(0),
        max: this.nozzle?.max ?? 0,
        unit: '°C'
      },
      {
        key: 'length',
        label: this.ui.extrudeLength,
        min: 10,
        max: Math.min(100, numberValue(this.toolConfig(0).max_extrude_only_distance) ?? 100),
        unit: 'mm'
      },
      { key: 'count', label: this.ui.count, min: 1, max: 10, unit: '' }
    ] as const
  }

  get volume() {
    return (this.capacity.speed * 1.75 * 1.75 * 3.14) / 4
  }
  get field() {
    if (this.editing === 'pid' && this.pidTarget) {
      return { ...pidRange(this.pidTarget, this.bedSetting), label: this.ui.pidInput, unit: '°C' }
    }
    const field = this.capacityFields.find(entry => entry.key === this.editing)
    if (field) return { ...field, initial: this.capacity[field.key] }
  }
  get script() {
    if (!this.idle || !this.page || !this.enabled(this.page)) return
    switch (this.page) {
      case 'pid': {
        if (!this.pidTarget) return
        const { min, max } = pidRange(this.pidTarget, this.bedSetting)
        if (integer(this.pidTemp, min, max)) return pidScript(this.pidTarget, this.pidTemp)
        return
      }
      case 'capacity':
        if (
          this.activeTool !== 0 ||
          !this.capacityFields.every(entry =>
            integer(this.capacity[entry.key], entry.min, entry.max)
          )
        ) {
          return
        }
        return capacityScript(this.capacity, this.minExtrusion(0), this.nozzle?.max ?? 0)
      case 'dimensions':
        return this.skewReady ? skewCommand(this.measures) : undefined
    }
  }
  enabled(page: Page) {
    switch (page) {
      case 'pid':
        return this.pidHeaters.length > 0
      case 'mesh':
        return (
          panelSession.knows('bed_mesh') || !!this.machine.bed_mesh || this.supports('UI_BEDMESH')
        )
      case 'resonance':
        return this.idle && this.supports('UI_SHAPER_CALIBRATE')
      case 'capacity':
        return !!this.nozzle && this.supports('UI_EXTRUDER_CAPACITY')
      case 'height':
        return this.offset != null && this.supports('SAVE_VARIABLE')
      case 'dimensions':
        return ['SET_SKEW', 'LOAD_SKEW', 'SKEW_PROFILE', 'SAVE_CONFIG'].every(key =>
          this.supports(key)
        )
      case 'dual':
        return this.tools.length > 1 && !this.singleTool
    }
  }

  open(page: Page) {
    if (!this.enabled(page)) return
    if (page === 'resonance') {
      this.runChecked(
        () => (!this.page && this.enabled('resonance') ? 'UI_SHAPER_CALIBRATE' : undefined),
        this.calibrationPrompt(
          this.calibrationWords.askResonance,
          this.ui.resonancePrompt + '\n' + this.ui.calibrationWarning
        ),
        false,
        (script, key) => this.followCalibration(script, key, 'resonance', 600)
      )
      return
    }
    this.page = page
    if (page === 'capacity' && this.nozzle) {
      this.capacity.temperature = Math.min(this.nozzle.max, this.nozzle.initial || 220)
    }
  }
  close() {
    this.editing = null
    this.unchanged = false
    this.skewNotice = null
    this.modelDialog = false
    this.measurement = null
    this.page = null
    this.cancelConfirmation()
  }
  selectHeater(item: HeatItem) {
    if (!this.idle || !this.validHeater(item)) return
    this.selected = item.key
    this.editing = 'pid'
  }
  update(value: number) {
    if (!this.field || !integer(value, this.field.min, this.field.max)) return
    if (this.editing === 'pid') {
      this.pidTemp = value
      this.editing = null
      this.start()
    } else if (this.editing) {
      this.capacity[this.editing] = value
      this.editing = null
    }
  }
  adjustHeight(block: number) {
    if (block === 5) {
      this.unchanged = true
      return
    }
    const build = () => {
      if (
        !this.idle ||
        this.page !== 'height' ||
        this.offset == null ||
        !this.blocks.includes(block) ||
        !this.enabled('height')
      ) {
        return
      }
      return 'SAVE_VARIABLE VARIABLE=pb_bond VALUE=' + (this.offset + (block - 5) / 100).toFixed(4)
    }
    this.runChecked(
      build,
      this.calibrationPrompt(
        this.calibrationWords.heightTitle,
        this.calibrationWords.adjust + ((block - 5) / 100).toFixed(2) + ' mm?',
        this.calibrationWords.apply
      )
    )
  }
  start() {
    if (this.page === 'dimensions') {
      if (!this.skewReady) return
      const w = this.calibrationWords
      if (!this.script) {
        this.skewNotice = { title: w.warning, message: this.invalidInput ? w.invalid : w.unchanged }
        return
      }
      const prompt = this.calibrationPrompt(
        w.applyTitle,
        w.applyMessage + '\n' + this.script + '\n' + this.ui.restart,
        w.apply
      )
      this.runChecked(
        () => this.script,
        prompt,
        false,
        (script, key) => this.sendCorrections(script, key)
      )
      return
    }
    if (!this.page || !this.script) return
    const prompt = this.calibrationPrompt(
      this.title,
      this.script + '\n' + this.ui.calibrationWarning
    )
    const { length, count, speed } = this.capacity
    const kind =
      this.page === 'capacity'
        ? 'test'
        : this.selected === 'heater_bed'
          ? 'bed'
          : nozzleNumber(this.selected)
            ? 'extruder'
            : 'chamber'
    const seconds =
      kind === 'test' ? 180 + Math.ceil((length * count) / speed) : kind === 'extruder' ? 240 : 720
    this.runChecked(
      () => this.script,
      prompt,
      false,
      (script, key) => this.followCalibration(script, key, kind, seconds)
    )
  }
}
</script>
