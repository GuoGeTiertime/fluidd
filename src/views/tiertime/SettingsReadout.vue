<template>
  <section class="settings-scroll pref-info">
    <h2>{{ words.diagnostics }}</h2>
    <p class="pref-muted">{{ words.expand }}</p>
    <div
      v-for="block in sections"
      :key="block"
      class="report-block"
    >
      <button
        type="button"
        :aria-expanded="!!expanded[block]"
        @click="toggle(block)"
      >
        {{ (expanded[block] ? '−  ' : '+  ') + words[block] }}
      </button>
      <pre
        v-if="expanded[block]"
        tabindex="0"
        >{{ dataFor(block) }}</pre>
    </div>
  </section>
</template>
<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import SettingsAccess from './settingsAccess'
import { formatReport } from './settingsProfile'

const blocks = ['reportService', 'reportLog', 'printerInfo', 'job', 'hooks', 'serverInfo'] as const
type Block = (typeof blocks)[number]

@Component
export default class SettingsReadout extends SettingsAccess {
  @Prop({ type: Boolean, required: true }) readonly active!: boolean
  readonly sections = blocks
  expanded: Partial<Record<Block, boolean>> = {}
  reporting = ''
  private logRequest?: AbortController

  beforeDestroy() {
    this.cancel()
  }
  @Watch('connection')
  @Watch('active')
  cancel() {
    this.logRequest?.abort()
    this.logRequest = undefined
    this.reporting = ''
    if (Object.keys(this.expanded).length) this.expanded = {}
  }

  async toggle(block: Block) {
    if (!this.active) return
    this.$set(this.expanded, block, !this.expanded[block])
    if (block !== 'reportLog') return
    this.logRequest?.abort()
    if (!this.expanded.reportLog || !this.connection) return
    this.reporting = this.words.working
    const request = new AbortController()
    this.logRequest = request
    const timer = setTimeout(() => request.abort(), 8000)
    try {
      const lines = await this.readLog('ScreenQML.log', request.signal, true)
      if (request === this.logRequest) this.reporting = lines || this.words.noReportLog
    } catch {
      if (request === this.logRequest) this.reporting = this.words.logFailed
    } finally {
      clearTimeout(timer)
    }
  }

  // Vue drops all live field dependencies as soon as the corresponding row closes.
  get jobText() {
    return formatReport(this.machine.print_stats)
  }
  get webhooks() {
    return formatReport(this.machine.webhooks)
  }
  get serverText() {
    return formatReport(this.$typedState.server.info)
  }
  get printerText() {
    return formatReport(this.$typedState.printer.info)
  }

  dataFor(block: Block) {
    if (!this.active || !this.connection) return this.words.stale
    switch (block) {
      case 'reportLog':
        return this.reporting
      case 'reportService':
        return this.words.noReports
      case 'serverInfo':
        return this.serverText
      case 'printerInfo':
        return this.printerText
      case 'hooks':
        return this.live ? this.webhooks : this.words.stale
      case 'job':
        return this.live ? this.jobText : this.words.stale
    }
  }
}
</script>
