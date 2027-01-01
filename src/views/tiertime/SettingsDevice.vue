<template>
  <section class="pref-system">
    <div class="settings-scroll">
      <div class="system-columns">
        <div class="device-details">
          <h2>{{ words.deviceInfo }}</h2>
          <div class="pref-grid">
            <button
              v-for="(row, index) in rows"
              :key="row.title"
              type="button"
              :aria-label="row.title + ' · ' + row.text"
              @click="$emit('detail', { ...row, index })"
            >
              <span>{{ row.title }}</span><span>{{ row.text }}</span>
            </button>
          </div>
        </div>
        <div class="system-links">
          <settings-row
            v-if="!mobile"
            :heading="words.cleanLocal"
            :detail="diskLabel(space)"
            :disabled="locked"
            @click="plan(false)"
          />
          <settings-row
            v-if="!mobile"
            :heading="words.cleanHistory"
            :detail="diskLabel(history)"
            :disabled="locked"
            @click="plan(true)"
          />
          <p class="pref-muted">{{ busy ? words.working : words.notice }}</p>
        </div>
      </div>
    </div>
    <div class="pref-grid">
      <button
        class="tall"
        type="button"
        :disabled="busy"
        @click="reboot(false)"
        >{{ mobile ? words.restartApp : words.restartScreen }}</button
      >
      <button
        v-if="!mobile"
        class="tall danger"
        type="button"
        :disabled="locked"
        @click="reboot(true)"
        >{{ words.restartSystem }}</button
      >
    </div>
    <panel-dialog
      v-if="detail"
      :title="detail.title"
      :message="detail.text"
      variant="reading"
      :accept="words.close"
      @close="detail = null"
      @accept="detail = null"
    />
    <panel-dialog
      v-if="question"
      :title="question.title"
      :message="question.text"
      variant="operation"
      :accept="words.yes"
      :cancel="words.no"
      :disabled="busy || (question.type !== 'screen' && locked)"
      @close="question = null"
      @accept="confirm"
    />
  </section>
</template>
<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import { record } from './controls'
import PanelDialog from './PanelDialog.vue'
import SettingsAccess, { readOnly } from './settingsAccess'
import { substitute } from './settingsLabels'
import { cleanupPlan, diskText, printerDimensions, valueText, type Disk } from './settingsProfile'
import SettingsRow from './SettingsRow.vue'

interface Message {
  title: string
  text: string
}
interface Plan {
  files: ReturnType<typeof cleanupPlan>
  logs: ReturnType<typeof cleanupPlan>
  writable: boolean
}
type Question = Message &
  ({ type: 'screen' | 'reboot' } | { type: 'clean'; history: boolean; plan: Plan })

@Component({ components: { PanelDialog, SettingsRow } })
export default class SettingsDevice extends SettingsAccess {
  @Prop(Boolean) readonly capturing!: boolean
  @Prop(Boolean) readonly mobile!: boolean
  detail: Message | null = null
  question: Question | null = null
  space: Disk | null = null
  history: Disk | null = null
  busy = false
  private generation = 0
  private loadTimer?: ReturnType<typeof setTimeout>

  get rows() {
    const m = record(this.machine['gcode_macro VAR_MODEL'])
    const model = valueText(m.name) + (m.model ? ' (' + valueText(m.model) + ')' : '')
    const area = this.machine.toolhead?.axis_maximum
    return [
      { title: this.words.model, text: model },
      { title: this.words.version, text: valueText(m.version) },
      { title: this.words.configVersion, text: valueText(m.configversion) },
      { title: this.words.size, text: printerDimensions(m, area ? Array.from(area) : undefined) },
      { title: this.words.board, text: valueText(m.boardversion) },
      {
        title: this.words.uiVersion,
        text: 'Fluidd ' + import.meta.env.VERSION + ' (' + import.meta.env.HASH + ')'
      }
    ]
  }
  get locked() {
    return this.mobile || this.busy || !this.canChange
  }
  diskLabel(disk: Disk | null) {
    return diskText(disk, this.words.free, this.words.total)
  }

  mounted() {
    this.schedule()
  }
  beforeDestroy() {
    this.cancel()
  }
  cancel() {
    clearTimeout(this.loadTimer)
    this.generation++
    this.busy = false
    this.detail = null
    this.question = null
    this.space = this.history = null
  }

  @Watch('connection')
  @Watch('mobile')
  schedule() {
    this.cancel()
    if (!this.mobile && this.connection) this.loadTimer = setTimeout(() => this.refresh(), 200)
  }

  async refresh() {
    const generation = this.generation
    try {
      const data = await this.directory('gcodes')
      if (generation !== this.generation) return
      this.space = data.disk_usage
      if (data.dirs.some(d => d.dirname === 'History')) {
        const hist = await this.directory('gcodes/History')
        if (generation === this.generation) this.history = hist.disk_usage
      } else this.history = null
    } catch {
      // A removable card need not be present. Never substitute another folder.
    }
  }
  async list(history: boolean): Promise<Plan> {
    const folder = history ? 'gcodes/History' : 'gcodes'
    const [files, logs] = await Promise.all([
      this.directory(folder),
      history ? undefined : this.directory('logs')
    ])
    return {
      files: cleanupPlan(folder, files),
      logs: logs ? cleanupPlan('logs', logs) : [],
      writable: logs?.root_info.permissions === 'rw'
    }
  }
  async plan(history: boolean) {
    if (this.locked) return
    const revision = this.generation
    this.busy = true
    const title = history ? this.words.historySpace : this.words.space
    try {
      const plan = await this.list(history)
      if (this.generation !== revision || !this.canChange) return
      const folder = history ? 'gcodes/History' : 'gcodes'
      const extra = history
        ? ''
        : plan.writable
          ? substitute(this.words.cleanLogsHint, plan.logs.length)
          : this.words.readonlyLogs
      if (!plan.files.length && !plan.logs.length) {
        this.detail = { title, text: this.words.noFilesToClean + ' ' + extra }
        return
      }
      this.question = {
        type: 'clean',
        title,
        text: substitute(this.words.cleanHint, folder, plan.files.length) + '\n' + extra,
        plan,
        history
      }
    } catch {
      if (this.generation === revision) {
        this.detail = { title, text: history ? this.words.storageMissing : this.words.failed }
      }
    } finally {
      if (this.generation === revision) this.busy = false
    }
  }

  reboot(system: boolean) {
    if (this.busy || (system && this.locked)) return
    if (this.capturing) {
      this.detail = { title: this.words.device, text: this.words.captureBusy }
      return
    }
    this.question = system
      ? { type: 'reboot', title: this.words.systemReboot, text: this.words.systemRebootConfirm }
      : {
          type: 'screen',
          title: this.mobile ? this.words.restartApp : this.words.screenReboot,
          text: this.words.rebootScreenHint
        }
  }

  async confirm() {
    const question = this.question
    if (!question || this.busy) return
    this.question = null
    if (question.type === 'screen') {
      if (!this.capturing) window.location.reload()
      return
    }
    if (this.locked) return
    const rev = this.generation
    const title = question.title
    let removed = 0
    this.busy = true
    try {
      if (question.type === 'clean') {
        const next = await this.list(question.history)
        if (this.generation !== rev) return
        if (JSON.stringify(next) !== JSON.stringify(question.plan) || !this.canChange) {
          this.detail = { title, text: this.words.changed }
          return
        }
        for (const entry of [...next.files, ...next.logs]) {
          if (rev !== this.generation || !this.canChange) throw Error('Printer state changed')
          await SocketActions.serverFilesDeleteFile(entry.path, readOnly)
          removed++
        }
        if (rev === this.generation) {
          this.detail = { title, text: substitute(this.words.removed, removed) }
        }
      } else if (question.type === 'reboot' && !this.capturing && this.canChange) {
        await SocketActions.machineReboot()
        if (rev === this.generation) this.detail = { title, text: this.words.rebooting }
      }
    } catch {
      if (rev === this.generation) {
        this.detail = {
          title,
          text:
            question.type === 'clean' ? substitute(this.words.partial, removed) : this.words.failed
        }
      }
    } finally {
      if (rev === this.generation) {
        this.busy = false
        if (question.type === 'clean') this.refresh()
      }
    }
  }
}
</script>
