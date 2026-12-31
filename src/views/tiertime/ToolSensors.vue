<template>
  <calibration-frame
    diagnostics
    :active="active"
    fixed-header
    class="sensor-frame"
    :title="ui.sensorStatus"
    :subtitle="(live ? ui.connected : ui.disconnected) + ' · ' + (tab + 1) + ' / 3'"
    @back="$emit('back')"
  >
    <div class="tool-tabs">
      <button
        v-for="(name, index) in tabs"
        :key="name"
        type="button"
        :class="{ 'main-key': tab === index }"
        :aria-pressed="tab === index"
        :data-sensor="name"
        @click="select(index)"
        >{{ ui[name] }}</button
      >
    </div>
    <div
      ref="body"
      class="tool-panels"
    >
      <tool-readings
        v-if="sheet"
        :sheet="sheet"
        :active="active"
        @page="page = $event"
        @read="reading = $event"
        @tare="tareFor = printerKey"
      />
    </div>
    <panel-dialog
      v-if="reading"
      variant="reading"
      :title="ui.sensorReading"
      :message="readingMessage"
      :accept="ui.closeTool"
      @close="reading = null"
      @accept="reading = null"
    />
    <panel-dialog
      v-if="tareFor && canTare && tareFor === printerKey"
      variant="operation"
      :title="ui.tareAsk"
      :message="ui.tareMessage"
      :accept="ui.tareAction"
      :cancel="ui.cancel"
      :disabled="!ready"
      @close="tareFor = ''"
      @accept="tare"
    />
    <template #actions>
      <div class="sensor-pager">
        <button
          type="button"
          :aria-label="ui.prevSensor"
          :disabled="!tab"
          @click="select(tab - 1)"
          >‹</button
        >
        <button
          type="button"
          class="main-key"
          :disabled="!ready || refreshing"
          @click="refresh"
          >{{ ui.refreshState }}</button
        >
        <button
          type="button"
          :aria-label="ui.nextSensor"
          :disabled="tab === tabs.length - 1"
          @click="select(tab + 1)"
          >›</button
        >
      </div>
    </template>
  </calibration-frame>
</template>
<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import CalibrationFrame from './CalibrationFrame.vue'
import ControlMixin from './ControlMixin'
import { record, toolKey } from './controls'
import { bufferRows } from './feeds'
import PanelDialog from './PanelDialog.vue'
import { panelSession } from './panelSession'
import type { PanelFeed } from './panelSession'
import ToolReadings from './ToolReadings.vue'
import type { Reading, SensorSheet } from './ToolReadings.vue'
import {
  boardLabels,
  doorLabels,
  feederName,
  feederReadings,
  loadCell,
  statusText,
  toolNumber
} from './toolSensors'

@Component({ components: { CalibrationFrame, PanelDialog, ToolReadings } })
export default class ToolSensors extends ControlMixin {
  @Prop({ type: Boolean, required: true }) readonly active!: boolean
  @Prop({ type: Boolean, required: true }) readonly landscape!: boolean
  readonly tabs = ['sensorDoors', 'sensorHeat', 'sensorFeed'] as const
  tab = 0
  page = 0
  readingHeight = 0
  private layoutFrame = 0
  get pageSize() {
    const height = this.readingHeight - (this.canTare ? 72 : 0)
    return Math.max(2, Math.min(6, Math.floor((height - 76) / 96) * 2))
  }
  reading: Reading | null = null
  private observer?: ResizeObserver
  private revision = 0
  private queryOnEntry = true
  private queryTimer?: ReturnType<typeof setTimeout>
  readingNow = false
  tareFor = ''
  get scope(): PanelFeed | undefined {
    if (!this.active) return
    if (this.tab === 0) {
      if (!panelSession.active || this.landscape) return 'doors'
      // Filament switches are already part of the safety feed. When there
      // are no door objects, the only extra value is the one-shot endstop
      // query below. Moonraker need not replace the entire subscription.
      return Object.keys(doorLabels).some(
        key => key.startsWith('gcode_button ') && panelSession.knows(key)
      )
        ? 'panelDoors'
        : 'main'
    }
    if (this.tab === 1) return this.landscape ? 'temperatures' : 'panelTemperatures'
    return this.landscape && this.buffered ? 'main' : 'toolFeeders'
  }
  @Watch('active')
  resetView() {
    this.queryOnEntry = this.active
    this.tab = 0
    this.page = 0
    this.tareFor = ''
    this.reading = null
    this.measure()
  }
  @Watch('scope', { immediate: true })
  updateScope() {
    clearTimeout(this.queryTimer)
    this.revision++
    this.readingNow = false
    if (this.scope) {
      panelSession.show(this.scope)
      if (this.queryOnEntry && this.$el) this.onReady()
    }
  }
  mounted() {
    this.measure()
    this.onReady()
  }
  @Watch('landscape')
  measure() {
    this.observer?.disconnect()
    cancelAnimationFrame(this.layoutFrame)
    this.page = 0
    const body = this.$refs.body
    if (
      !this.active ||
      !this.landscape ||
      !(body instanceof HTMLElement) ||
      typeof ResizeObserver === 'undefined'
    ) {
      return
    }
    this.observer = new ResizeObserver(([entry]) => {
      // Defer the page layout until after ResizeObserver has finished delivery.
      const height = Math.floor(entry.contentRect.height)
      cancelAnimationFrame(this.layoutFrame)
      if (height > 0 && height !== this.readingHeight) {
        this.layoutFrame = requestAnimationFrame(() => {
          this.readingHeight = height
          this.page = this.pageIndex
        })
      }
    })
    this.observer.observe(body)
  }
  beforeDestroy() {
    clearTimeout(this.queryTimer)
    this.revision++
    this.observer?.disconnect()
    cancelAnimationFrame(this.layoutFrame)
  }
  get ready() {
    return this.active && this.idle && panelSession.status.ready
  }
  get refreshing() {
    return this.active && (this.readingNow || this.hasWait(this.$waits.onQueryEndstops))
  }
  @Watch('ready')
  onReady() {
    clearTimeout(this.queryTimer)
    if (!this.ready) {
      this.tareFor = ''
      this.reading = null
    }
    if (this.queryOnEntry && this.ready && this.tab === 0) {
      // Do not poll endstops if the operator is already heading to another tab.
      // Manual refresh takes precedence over this one-shot query.
      this.queryTimer = setTimeout(() => {
        if (this.active && this.tab === 0 && this.ready) this.refresh()
      }, 320)
    }
  }
  select(index: number) {
    if (!this.active || index === this.tab || index < 0 || index >= this.tabs.length) return
    this.tareFor = ''
    this.queryOnEntry = index === 0
    this.reading = null
    this.tab = index
    this.page = 0
  }
  get names() {
    return Object.keys(this.machine)
  }
  get channels() {
    return panelSession.active ? panelSession.status.channels : this.machine
  }
  get hasCell() {
    return (
      panelSession.knows(loadCell) ||
      !!this.channels[loadCell] ||
      Object.hasOwn(this.machine.configfile.settings, loadCell)
    )
  }
  get canTare() {
    return this.active && this.tab === 1 && this.hasCell && this.supports('TARE_WAIT')
  }
  tare() {
    const confirmed = this.tareFor
    this.tareFor = ''
    this.runChecked(() =>
      confirmed === this.printerKey && this.canTare && this.ready ? 'TARE_WAIT' : undefined
    )
  }
  get axes() {
    const last = record(this.active ? this.machine.query_endstops?.last_query : undefined)
    return ['X', 'Y', 'Z'].map(axis => ({
      key: 'endstops_' + axis,
      label: axis,
      value: statusText(this.live ? (last[axis.toLowerCase()] ?? last[axis]) : undefined, this.ui)
    }))
  }
  get feederKeys() {
    return Object.keys(this.channels)
      .filter(key => key.startsWith('feeder '))
      .sort()
  }
  get feeders() {
    return this.feederKeys.map(key => ({
      key,
      title: feederName(key, this.ui),
      lines: feederReadings(this.live ? this.channels[key] : null, this.ui)
    }))
  }
  // The lists depend on the object inventory, not on temperatures or readings.
  get sensorNames() {
    const labels = this.tab === 0 ? doorLabels : boardLabels
    const result = Object.entries(labels).flatMap(([key, label]) =>
      this.machine[key] ||
      panelSession.knows(key) ||
      Object.hasOwn(this.machine.configfile.settings, key)
        ? [{ key, label: this.ui[label] }]
        : []
    )
    if (this.landscape) {
      const filter =
        this.tab === 0 ? /^(?:gcode_button|filament_switch_sensor) / : /^temperature_sensor /
      for (const key of this.names) {
        if (filter.test(key) && !Object.hasOwn(labels, key)) {
          result.push({ key, label: key.slice(key.indexOf(' ') + 1) })
        }
      }
    }
    return result
  }
  get readings(): Reading[] {
    if (!this.active) return []
    if (this.tab === 2) {
      if (!this.landscape) return []
      if (this.buffered) {
        return bufferRows(this.machine).flatMap(buffer =>
          buffer.channels.map(row => ({
            key: buffer.key + '/' + row.name,
            label: buffer.name + ' → ' + toolKey(buffer.tool) + ' / ' + row.name,
            value: this.live
              ? this.ui.inlet +
                ' ' +
                statusText(row.inlet, this.ui) +
                ' · ' +
                this.ui.bufferShort +
                ' ' +
                statusText(row.buffer, this.ui)
              : '—'
          }))
        )
      }
      return this.feederKeys.map(key => {
        const row = record(this.channels[key])
        return {
          key,
          label: key,
          value: this.live
            ? this.ui.filaIn +
              ' ' +
              statusText(row.fila_state, this.ui) +
              ' · ' +
              this.ui.feederSwitch +
              ' ' +
              statusText(row.switch_state, this.ui)
            : '—'
        }
      })
    }
    const result: Reading[] = []
    if (this.landscape && this.tab === 0) {
      for (const axis of this.axes) {
        result.push({ ...axis, label: this.ui.endstops + ' · ' + axis.label })
      }
    }
    if (this.tab === 1 && this.hasCell) {
      result.push({
        key: 'probeLoad',
        label: this.ui.probeLoad,
        value: toolNumber(this.live ? this.channels[loadCell]?.weight : null, ' g')
      })
    }
    for (const { key, label } of this.sensorNames) {
      const item = record(this.live ? this.machine[key] : undefined)
      const value =
        this.tab === 0
          ? statusText(item.state ?? item.filament_detected, this.ui)
          : toolNumber(item.temperature, ' °C')
      result.push({ key, label, value })
    }
    return result
  }
  get pageIndex() {
    return Math.max(0, Math.min(this.page, Math.ceil(this.readings.length / this.pageSize) - 1))
  }
  get visibleRows() {
    if (!this.landscape) return this.readings
    const from = this.pageIndex * this.pageSize
    return this.readings.slice(from, from + this.pageSize)
  }
  // Retain a single immutable display snapshot while this tool is parked.
  sheet: SensorSheet | null = null
  get currentSheet(): SensorSheet | undefined {
    if (!this.active || !panelSession.status.ready) return
    return Object.freeze({
      tab: this.tab,
      landscape: this.landscape,
      count: this.readings.length,
      pageSize: this.pageSize,
      pageIndex: this.pageIndex,
      axes: !this.landscape && this.tab === 0 ? this.axes : [],
      feeders: !this.landscape && this.tab === 2 ? this.feeders : [],
      visibleRows: this.visibleRows,
      canTare: this.canTare,
      ready: this.canTare && this.ready
    })
  }
  @Watch('currentSheet', { immediate: true })
  display(sheet?: SensorSheet) {
    if (sheet) this.sheet = sheet
  }
  get readingMessage() {
    const item = this.reading
    if (!item) return ''
    return item.label + (this.landscape ? '' : ' [' + item.key + ']') + '\n\n' + item.value
  }
  async refresh() {
    if (!this.ready || this.refreshing) return
    this.queryOnEntry = false
    clearTimeout(this.queryTimer)
    const revision = this.revision
    this.readingNow = true
    try {
      // Use the explicit read-only endpoint, since last_query may be empty on startup.
      if (this.tab === 0 && (this.machine.query_endstops || panelSession.knows('query_endstops'))) {
        const machine = this.machine
        const result = await SocketActions.printerQueryEndstops({
          dispatch: undefined,
          wait: undefined
        })
        // The read itself can briefly put Klipper's idle_timeout into Printing.
        // Only the request needs an idle printer. Discard replies from an old view or session.
        if (revision === this.revision && this.active && this.live && this.machine === machine) {
          await this.$typedDispatch('printer/onQueryEndstops', result)
        }
        return
      }
      const objects: Record<string, string[] | null> = {}
      if (this.tab === 2) {
        if (this.landscape && this.buffered) {
          for (const key of this.names) if (/^filabuffer(?: |$)/.test(key)) objects[key] = null
        } else {
          for (const key of this.feederKeys) {
            objects[key] = ['enable', 'inited', 'fila_state', 'switch_state']
          }
        }
      } else {
        for (const { key } of this.sensorNames) {
          if (this.machine[key] || panelSession.knows(key)) {
            objects[key] = [
              this.tab === 1
                ? 'temperature'
                : key.startsWith('gcode_button ')
                  ? 'state'
                  : 'filament_detected'
            ]
          }
        }
        if (this.tab === 1 && this.hasCell) objects[loadCell] = ['weight']
      }
      if (!Object.keys(objects).length) return
      const { status } = await SocketActions.printerObjectsQuery(objects)
      if (revision === this.revision && this.ready) {
        await this.$typedDispatch('socket/notifyStatusUpdate', status)
      }
    } catch {
      // SocketActions reports query errors without turning unknown states into 'open'.
    } finally {
      if (revision === this.revision) this.readingNow = false
    }
  }
}
</script>
