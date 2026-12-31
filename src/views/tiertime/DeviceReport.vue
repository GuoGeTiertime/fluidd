<template>
  <calibration-frame
    diagnostics
    :active="active"
    :title="ui.reportTitle"
    :subtitle="ui.reportSub"
    @back="$emit('back')"
  >
    <div class="cal-report">
      <div
        v-for="(line, i) in report"
        :key="i"
        >{{ line }}</div
      >
      <div
        ref="telemetry"
        class="tool-counters"
      >
        <template v-if="showCounters && countersReady">
          <div>{{ probe }}</div>
          <div
            v-for="(feeder, i) in feeders"
            :key="i"
            >{{ feeder }}</div
          >
        </template>
      </div>
    </div>
    <template #actions>
      <button
        type="button"
        :disabled="!live || refreshing"
        @click="refresh"
        >{{ ui.refreshReport }}</button
      >
    </template>
  </calibration-frame>
</template>
<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import CalibrationFrame from './CalibrationFrame.vue'
import ControlMixin from './ControlMixin'
import { panelSession } from './panelSession'
import { formatReport } from './settingsProfile'
import { feederName, feederReport, loadCell, probeReport } from './toolSensors'

@Component({ components: { CalibrationFrame } })
export default class DeviceReport extends ControlMixin {
  @Prop({ type: Boolean, required: true }) readonly active!: boolean
  refreshing = false
  private observer?: IntersectionObserver
  private counterTimer?: ReturnType<typeof setTimeout>
  showCounters = !panelSession.active
  get countersReady() {
    return this.active && panelSession.status.ready
  }
  mounted() {
    this.showReport()
  }
  beforeDestroy() {
    this.stopObserving()
  }
  stopObserving() {
    this.observer?.disconnect()
    this.observer = undefined
    clearTimeout(this.counterTimer)
  }
  // The common report fields occupy several screens. Stream the extra probe
  // and feeder channels only while their section is in or near the viewport.
  @Watch('active')
  showReport() {
    this.stopObserving()
    if (!panelSession.active) return
    this.showCounters = false
    if (!this.active) return
    const target = this.$refs.telemetry
    if (!(target instanceof HTMLElement) || typeof IntersectionObserver === 'undefined') {
      this.showCounters = true
      panelSession.show('toolReport')
      return
    }
    panelSession.show('main')
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (this.observer !== observer || !this.active) return
        clearTimeout(this.counterTimer)
        if (entry.isIntersecting === this.showCounters) return
        this.counterTimer = setTimeout(() => {
          if (!this.active || this.observer !== observer) return
          this.showCounters = entry.isIntersecting
          panelSession.show(this.showCounters ? 'toolReport' : 'main')
        }, 160)
      },
      { root: target.closest('.cal-viewport'), rootMargin: '160px 0px' }
    )
    this.observer = observer
    observer.observe(target)
  }
  report: readonly string[] = []
  // While parked, keep the last rendered text and unsubscribe this computed
  // property from live fields. Rebuild only the blocks actually invalidated.
  get currentReport() {
    if (!this.active) return
    return [
      this.ui.reportMoon + this.socketReady,
      this.ui.reportKlippy + this.klippyState,
      this.ui.gcodeErrors + '\n' + this.errors,
      this.ui.reportJob + this.job,
      this.ui.reportPrinter + this.printerInfo,
      this.ui.reportModel + this.modelInfo,
      this.ui.reportHooks + this.hooks,
      this.ui.reportServer + this.serverInfo
    ]
  }
  @Watch('currentReport', { immediate: true })
  updateReport(lines?: string[]) {
    if (lines) this.report = Object.freeze(lines)
  }
  get channels() {
    return panelSession.active ? panelSession.status.channels : this.machine
  }
  get errors() {
    const entries = this.$typedState.console.console
    const lines = []
    for (let i = entries.length - 1; i >= 0 && lines.length < 10; i--) {
      const { type, message } = entries[i]
      if (type === 'response' && /!!|\berror\s*:/i.test(message)) {
        lines.push(message.replace(/^.*?!!\s*/, ''))
      }
    }
    return lines.reverse().join('\n')
  }
  // Static blocks stay cached when a pressure sample or print duration changes.
  get job() {
    return formatReport(this.machine.print_stats)
  }
  get printerInfo() {
    return formatReport(this.$typedState.printer.info)
  }
  get modelInfo() {
    return formatReport(this.machine['gcode_macro VAR_MODEL'])
  }
  get hooks() {
    return formatReport(this.machine.webhooks)
  }
  get serverInfo() {
    return formatReport(this.$typedState.server.info)
  }
  get probe() {
    return probeReport(this.live ? this.channels[loadCell] : null, this.ui)
  }
  get feeders() {
    return Object.keys(this.channels)
      .filter(key => key.startsWith('feeder '))
      .sort()
      .map(key =>
        feederReport(feederName(key, this.ui), this.live ? this.channels[key] : null, this.ui)
      )
  }
  async refresh() {
    if (!this.active || !this.live || this.refreshing) return
    this.refreshing = true
    try {
      await Promise.allSettled([SocketActions.printerInfo(), SocketActions.serverInfo()])
    } finally {
      this.refreshing = false
    }
  }
}
</script>
