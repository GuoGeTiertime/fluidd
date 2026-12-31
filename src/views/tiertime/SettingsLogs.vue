<template>
  <section class="pref-log">
    <h2>{{ words.logs }}</h2>
    <div class="pref-grid">
      <button
        v-for="(file, i) in files"
        :key="file"
        type="button"
        :class="{ 'pref-primary': selected === file }"
        :aria-pressed="selected === file"
        :disabled="!connection || exporting"
        @click="select(file)"
        >{{ sources[i] }}</button
      >
    </div>
    <p class="pref-muted">{{ selected || words.chooseLog }}</p>
    <pre
      ref="log"
      aria-live="off"
      tabindex="0"
      >{{ content || (selected ? '—' : words.pick) }}</pre>
    <button
      class="pref-primary tall corner"
      type="button"
      :disabled="!connection || !selected || loading || exporting || failed"
      @click="confirm = true"
      >{{ words.exportUsb }}</button
    >
    <panel-dialog
      v-if="confirm"
      variant="operation"
      :title="words.exportLog"
      :message="question"
      :accept="browser ? words.download : words.ok"
      :cancel="words.cancel"
      :disabled="!connection || exporting"
      @close="dismiss"
      @accept="exportLog"
    />
    <panel-dialog
      v-if="notice"
      variant="reading"
      :title="words.exportLog"
      :message="notice"
      :accept="words.close"
      @accept="dismiss"
      @close="dismiss"
    />
  </section>
</template>
<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import downloadUrl from '@/util/download-url'
import PanelDialog from './PanelDialog.vue'
import { panelSession } from './panelSession'
import SettingsAccess, { readOnly } from './settingsAccess'
import { substitute } from './settingsLabels'
import { logFiles, type LogName } from './settingsProfile'

@Component({ components: { PanelDialog } })
export default class SettingsLogs extends SettingsAccess {
  @Prop({ type: Boolean, required: true }) readonly active!: boolean
  readonly files = logFiles
  readonly sources = ['Klipper', 'Moonraker', 'UI']
  selected: LogName | null = null
  content = ''
  notice = ''
  loading = false
  failed = false
  exporting = false
  browser = false
  confirm = false
  private request?: AbortController
  private generation = 0

  get question() {
    return this.browser
      ? this.words.exportBrowser
      : substitute(this.words.exportQuestion, this.selected || '') + '\n' + this.words.privateLog
  }

  dismiss() {
    this.browser = false
    this.confirm = false
    this.notice = ''
  }

  @Watch('connection')
  @Watch('active')
  reset() {
    this.generation++
    this.request?.abort()
    this.request = undefined
    this.content = ''
    this.selected = null
    this.failed = false
    this.exporting = false
    this.loading = false
    this.dismiss()
  }
  beforeDestroy() {
    this.reset()
  }

  async select(file: LogName) {
    if (!this.active || !this.connection || this.exporting || !this.files.includes(file)) return
    this.request?.abort()
    const request = new AbortController()
    this.request = request
    const guard = ++this.generation
    this.selected = file
    this.loading = true
    this.failed = false
    this.content = this.words.working
    const timer = setTimeout(() => request.abort(), 8000)
    try {
      const body = await this.readLog(file, request.signal)
      if (guard !== this.generation) return
      this.content = body
      this.$nextTick(() => {
        const log = this.$refs.log
        if (guard === this.generation && log instanceof HTMLElement) {
          log.scrollTop = log.scrollHeight
        }
      })
    } catch {
      if (guard === this.generation) {
        this.content = this.words.logFailed
        this.failed = true
      }
    } finally {
      clearTimeout(timer)
      if (guard === this.generation) {
        this.loading = false
        this.request = undefined
      }
    }
  }

  async exportLog() {
    const file = this.selected
    if (
      !file ||
      !this.active ||
      !this.connection ||
      !this.confirm ||
      this.exporting ||
      this.loading ||
      this.failed
    ) {
      return
    }
    const guard = this.generation
    const current = () =>
      guard === this.generation && this.active && this.selected === file && this.confirm
    this.exporting = true
    try {
      if (this.browser && !panelSession.active) {
        const url = await this.createFileUrlWithToken(file, 'logs')
        if (current()) {
          downloadUrl(file, url)
          this.dismiss()
        }
        return
      }
      const root = await this.usbFolder()
      if (!current()) return
      if (!root || root.permissions !== 'rw') {
        if (!panelSession.active) {
          this.browser = true
          return
        }
        this.confirm = false
        this.notice = this.words.noUsb
        return
      }
      const dest = root.name + '/' + Date.now() + '-' + file
      const result = await SocketActions.serverFilesCopy('logs/' + file, dest, readOnly)
      if (current()) {
        this.confirm = false
        this.notice = result.item?.root === root.name ? this.words.logged : this.words.failed
      }
    } catch {
      if (current()) {
        this.confirm = false
        this.notice = this.words.failed
      }
    } finally {
      if (guard === this.generation) this.exporting = false
    }
  }
}
</script>
