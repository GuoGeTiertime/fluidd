<template>
  <calibration-frame
    :title="ui.mesh"
    :subtitle="matrix.length + ' × ' + columns + ' · ' + temperature + ' °C'"
    @back="$emit('back')"
  >
    <div class="cal-mesh">
      <div class="mesh-controls">
        <button
          type="button"
          class="cal-field"
          :aria-label="ui.meshTemp"
          @click="choosing = true"
        >
          <small>{{ ui.meshTemp }}</small>
          <span>{{ temperature }} °C</span>
        </button>
        <div class="mesh-tabs">
          <button
            v-for="view in views"
            :key="view"
            type="button"
            :aria-pressed="view === mode"
            @click="mode = view"
            >{{ ui[view] }}</button
          >
        </div>
      </div>
      <div class="mesh-panel">
        <div
          v-if="matrix.length"
          class="mesh-grid"
          :style="{ '--columns': columns, '--rows': matrix.length }"
        >
          <span
            v-for="(value, i) in matrix.flat()"
            :key="i"
            :style="{ backgroundColor: meshColor(value) }"
            >{{ value.toFixed(2) }}</span
          >
        </div>
        <div
          v-else
          class="mesh-empty"
        >
          <small>{{ ui.meshEmpty }}</small>
          <button
            v-if="mode !== 'meshCurrent' && supports('BED_MESH_LOAD')"
            type="button"
            :disabled="!idle"
            @click="loadReference"
            >{{ ui.meshLoad }}</button
          >
        </div>
      </div>
      <small :class="{ warn: tooHot }">{{ tooHot ? ui.meshCool : ui.meshInfo }}</small>
    </div>
    <template #actions>
      <button
        type="button"
        class="main-key"
        :disabled="!script"
        @click="start"
        >{{ mode === 'meshBase' ? ui.meshSave : ui.meshGo }}</button
      >
    </template>
    <panel-choice
      v-if="choosing"
      :wide="wide"
      :title="ui.meshTemp"
      :cancel="ui.cancel"
      :options="temperatures"
      @choose="select"
      @close="choosing = false"
    />
  </calibration-frame>
</template>
<script lang="ts">
import { Component, Mixins, Prop, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import FilesMixin from '@/mixins/files'
import { baselineResult, baselineWarning, checkBaseline } from './baseline'
import { baselineScript, bedTemperatures, meshColor, meshView } from './calibration'
import type { MeshView } from './calibration'
import CalibrationControl from './CalibrationControl'
import CalibrationFrame from './CalibrationFrame.vue'
import { numberValue, record } from './controls'
import PanelChoice from './PanelChoice.vue'
import { panelSession } from './panelSession'
import { calibrationState } from './setupCalibration'

@Component({ components: { CalibrationFrame, PanelChoice } })
export default class BedMeshPage extends Mixins(CalibrationControl, FilesMixin) {
  readonly views: MeshView[] = ['meshCurrent', 'meshBase', 'meshDiff']
  @Prop(Boolean) readonly wide!: boolean
  readonly temperatures = bedTemperatures.map(t => t + ' °C')
  readonly meshColor = meshColor
  mode: MeshView = 'meshCurrent'
  choosing = false
  temperature = 60

  get matrix() {
    return meshView(this.machine.bed_mesh, this.mode, this.temperature)
  }
  get columns() {
    return this.matrix[0]?.length ?? 0
  }
  get bed() {
    return this.heatRows.find(row => row.key === 'heater_bed')
  }
  get tooHot() {
    return this.mode === 'meshBase' && !!this.bed && this.bed.temperature > this.temperature + 5
  }
  confirming = false
  async confirmMesh(...args: Parameters<CalibrationControl['runChecked']>) {
    this.confirming = true
    try {
      await this.runChecked(...args)
    } finally {
      this.confirming = false
    }
  }
  get covered() {
    return this.choosing || this.confirming || this.notifying || !!this.progress.view
  }
  @Watch('covered')
  refreshMatrix() {
    panelSession.show(this.covered ? 'main' : 'mesh')
  }
  select(index: number) {
    if (
      !this.choosing ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= bedTemperatures.length
    ) {
      return
    }
    const temperature = bedTemperatures[index]
    this.temperature = temperature
    this.mode = 'meshBase'
    this.choosing = false
  }
  loadReference() {
    // Viewing a tab never sends a command. Only an explicit request can
    // change Klipper's loaded reference, and it must not apply it to motion.
    this.confirmMesh(
      () =>
        this.idle &&
        this.mode !== 'meshCurrent' &&
        this.supports('BED_MESH_LOAD') &&
        bedTemperatures.some(t => t === this.temperature)
          ? 'BED_MESH_LOAD TEMP=' + this.temperature + ' BASE=1 APPLY=0'
          : undefined,
      this.calibrationPrompt(this.ui.meshLoad, this.temperature + ' °C?', this.ui.confirm)
    )
  }
  get script() {
    if (!this.idle) return
    if (this.mode === 'meshBase') {
      return this.supports('UI_BASELINE_CALIBRATE')
        ? baselineScript(this.bed, this.temperature)
        : undefined
    }
    return this.supports('UI_BEDMESH') ? 'UI_BEDMESH' : undefined
  }
  start() {
    const w = this.calibrationWords
    const temperature = this.temperature
    if (this.mode !== 'meshBase') {
      this.confirmMesh(
        () => this.script,
        this.calibrationPrompt(w.meshTitle, w.askMesh + '\n' + this.ui.calibrationWarning)
      )
      return
    }
    const message = baselineWarning(w, temperature, this.ui.bed)
    this.confirmMesh(
      () => this.script,
      this.calibrationPrompt(w.startBase, message, w.ok),
      false,
      (script, key) => this.calibrateBaseline(script, key, temperature)
    )
  }

  calibrateBaseline(script: string, key: string, temperature: number) {
    const w = this.calibrationWords
    let previous: unknown
    const shared = {
      idle_timeout: ['state'],
      print_stats: ['state'],
      virtual_sdcard: ['is_active']
    }
    const quiet = { suppressError: true }
    this.followCalibration(
      script,
      key,
      {
        prepare: async () => {
          const { status } = await SocketActions.printerObjectsQuery(
            { ...shared, heater_bed: ['temperature', 'target'], bed_mesh: ['base_mesh'] },
            quiet
          )
          const snapshot = record(status)
          const bed = record(snapshot.heater_bed)
          const current = numberValue(bed.temperature)
          if (current == null) return w.noBed
          if (current > temperature + 5) return w.cool.replace('%1', String(temperature))
          if (
            calibrationState(status) !== 'idle' ||
            this.script !== script ||
            bed.target !== this.bed?.target
          ) {
            return w.unknown
          }
          const base = record(record(snapshot.bed_mesh).base_mesh)
          if (base.bed_temp === temperature) previous = base.timestamp
        },
        report: async (signal, started) => {
          try {
            const { status } = await SocketActions.printerObjectsQuery(
              { ...shared, bed_mesh: ['base_mesh', 'base_mesh_temp'] },
              quiet
            )
            if (signal.aborted || calibrationState(status) !== 'idle') {
              return baselineResult(w, temperature, 'unavailable')
            }
            const { data, headers } = await this.serverFilesGet('config/bed_matrix.json', {
              signal,
              responseType: 'json',
              timeout: 5000,
              headers: { 'Cache-Control': 'no-cache' }
            })
            const result = checkBaseline(
              record(status).bed_mesh,
              data,
              temperature,
              started,
              previous,
              { date: headers.date, modified: headers['last-modified'] }
            )
            return baselineResult(w, temperature, result)
          } catch {
            return baselineResult(w, temperature, 'unavailable')
          }
        }
      },
      3000
    )
  }
}
</script>
