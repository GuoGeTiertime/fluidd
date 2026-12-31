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
import { Component, Prop, Watch } from 'vue-property-decorator'
import { baselineScript, bedTemperatures, meshColor, meshView } from './calibration'
import type { MeshView } from './calibration'
import CalibrationFrame from './CalibrationFrame.vue'
import ControlMixin from './ControlMixin'
import PanelChoice from './PanelChoice.vue'
import { panelSession } from './panelSession'

@Component({ components: { CalibrationFrame, PanelChoice } })
export default class BedMeshPage extends ControlMixin {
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
  @Watch('choosing')
  refreshMatrix() {
    panelSession.show(this.choosing ? 'main' : 'mesh')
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
    this.runChecked(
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
    const baseline = this.mode === 'meshBase'
    const prompt = baseline
      ? this.calibrationPrompt(this.ui.meshSave, this.temperature + ' °C\n' + this.ui.meshHeat)
      : this.calibrationPrompt(this.ui.meshGo, this.ui.calibrationWarning)
    this.runChecked(() => this.script, prompt)
  }
}
</script>
