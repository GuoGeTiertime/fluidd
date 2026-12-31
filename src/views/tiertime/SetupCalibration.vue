<template>
  <div class="setup-calibration">
    <div class="cal-warning">{{ t.warning }}</div>
    <div class="cal-steps">
      <div
        v-for="(row, index) in steps"
        :key="row.command"
        class="cal-step"
        :class="{ running: index === current && running, done: index < current }"
      >
        <span>{{ index + 1 }}. {{ t[row.name] }}{{ row.tool == null ? '' : ' T' + row.tool }}</span>
        <span>{{ index < current ? t.done : index === current && running ? t.active : '—' }}</span>
      </div>
    </div>
    <div
      v-if="message || output.length"
      class="cal-notes"
      role="status"
    >
      <div v-if="message">{{ message }}</div>
      <pre v-if="output.length">{{ output.join('\n') }}</pre>
    </div>
    <button
      v-if="!wide && !done"
      type="button"
      class="setup-cal-start"
      :disabled="!enabled"
      @click="start"
      >{{ label }}</button
    >
  </div>
</template>
<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import { panelSession } from './panelSession'
import SettingsAccess, { readOnly as manualResponse } from './settingsAccess'
import { languageId } from './settingsLabels'
import { readProfile, type ScreenProfile } from './settingsProfile'
import { calibrationLines, calibrationState, setupCalibrationSteps } from './setupCalibration'
import locales from './setupLocales.json'

@Component
export default class SetupCalibration extends SettingsAccess {
  @Prop(Boolean) readonly wide!: boolean
  @Prop(Boolean) readonly active!: boolean
  @Prop({ type: Object, required: true }) readonly profile!: ScreenProfile
  running = false
  done = false
  checking = false
  failure = ''
  current = 0
  output: string[] = []
  private run?: AbortController
  private deadline?: ReturnType<typeof setTimeout>
  private release?: () => void

  get t() {
    return locales[languageId(this.profile.language || this.$i18n.locale)]
  }
  get steps() {
    return setupCalibrationSteps(this.buffered && this.tools.includes(1), this.singleTool)
  }
  get supported() {
    return (
      this.tools.includes(0) &&
      !!this.machine.heater_bed &&
      this.steps.every(row => this.supports(row.command.split(' ')[0]))
    )
  }
  get message() {
    return this.failure || (!this.supported ? this.words.unavailable : '')
  }
  get label() {
    return this.running ? this.t.busy : this.failure ? this.t.retry : this.t.begin
  }
  get context() {
    const state = this.machine.print_stats?.state
    if (
      !this.active ||
      !this.connection ||
      !this.safe ||
      !this.supported ||
      !panelSession.status.ready ||
      state === 'printing' ||
      state === 'paused' ||
      this.machine.virtual_sdcard?.is_active
    ) {
      return ''
    }
    return JSON.stringify([this.connection, this.printerKey, this.steps])
  }
  get enabled() {
    return (
      !this.running &&
      !this.done &&
      !this.checking &&
      !!this.context &&
      this.canChange &&
      calibrationState(this.machine) === 'idle'
    )
  }
  get controls() {
    return {
      enabled: this.enabled,
      label: this.label,
      blocked: this.checking || this.running,
      done: this.done
    }
  }
  @Watch('controls', { immediate: true })
  update() {
    this.$emit('controls', this.controls)
  }
  @Watch('context')
  invalidate() {
    if (this.run) this.stop(this.t.stopped)
    this.done = false
    this.current = 0
    this.output = []
  }
  @Watch('current')
  @Watch('running')
  revealStep() {
    if (!this.running && !this.done) return
    this.$nextTick(() => {
      if (!this.running && !this.done) return
      const index = this.done ? 0 : this.current
      this.$el.querySelectorAll('.cal-step')[index]?.scrollIntoView({ block: 'nearest' })
    })
  }
  beforeDestroy() {
    this.stop()
  }
  stop(message = '') {
    this.run?.abort()
    this.run = undefined
    this.release?.()
    this.release = undefined
    clearTimeout(this.deadline)
    this.checking = false
    this.running = false
    this.failure = message
  }
  private arm() {
    clearTimeout(this.deadline)
    this.deadline = setTimeout(() => this.stop(this.t.timeout), 1800000)
  }
  private response(payload: unknown) {
    const line = typeof payload === 'string' ? payload : ''
    if (!line || !this.running) return
    this.output = calibrationLines(this.output, line)
    if (/^!!/m.test(line)) this.stop(this.t.failure)
  }

  async start() {
    if (!this.enabled || document.hidden) return
    const session = this.context
    const task = new AbortController()
    const signal = task.signal
    this.run = task
    this.checking = true
    const valid = () => !signal.aborted && session === this.context && !document.hidden
    const hidden = () => {
      if (document.hidden) this.stop(this.t.stopped)
    }
    document.addEventListener('visibilitychange', hidden)
    signal.addEventListener(
      'abort',
      () => document.removeEventListener('visibilitychange', hidden),
      { once: true }
    )
    const yes = await this.confirmPanel({
      ...this.calibrationPrompt(this.t.calibrate, this.t.warning, this.t.begin),
      signal
    })
    if (signal.aborted) return
    if (!yes || !valid() || !this.canChange) {
      this.stop()
      return
    }
    this.failure = ''
    this.output = []
    this.current = 0
    const plan = this.steps
    try {
      const config = readProfile(await this.configText(signal))
      if (!valid()) return
      if (
        config.sn !== this.profile.sn ||
        config.setupStep !== 3 ||
        config.language !== this.profile.language
      ) {
        this.stop(this.words.changed)
        return
      }
      this.running = true
      this.checking = false
      this.release = this.$store.subscribeAction(({ type, payload }) => {
        if (type === 'socket/notifyGcodeResponse') this.response(payload)
      })
      this.arm()
      let state = await this.readIdle()
      if (!valid()) return
      if (state !== 'idle' || !this.canChange) {
        this.stop(state === 'unknown' ? this.t.query : this.t.unavailable)
        return
      }
      for (const row of plan) {
        if (!valid()) return
        if (!this.idle || this.hasWaits || calibrationState(this.machine) !== 'idle') {
          this.stop(this.t.unavailable)
          return
        }
        this.arm()
        try {
          const result = await SocketActions.printerGcodeScript(row.command, manualResponse)
          if (!valid()) return
          if (result !== 'ok') {
            this.stop(this.t.failure)
            return
          }
        } catch {
          if (valid()) this.stop(this.t.failure)
          return
        }
        // Ask only after an acknowledged operation. Normal page display does
        // not install timers, command output listeners or extra subscriptions.
        state = await this.readIdle()
        while (valid() && state === 'busy') {
          if (!(await this.pause(signal)) || !valid()) return
          state = await this.readIdle()
        }
        if (!valid()) return
        if (state !== 'idle') {
          this.stop(state === 'unknown' ? this.t.query : this.t.unavailable)
          return
        }
        this.current++
      }
      if (valid()) this.done = true
    } catch {
      if (valid()) this.stop(this.t.readback)
    } finally {
      if (this.run === task) this.stop()
    }
  }
  private async readIdle() {
    const fields: Record<string, string[]> = { idle_timeout: ['state'], print_stats: ['state'] }
    if (this.machine.virtual_sdcard) fields.virtual_sdcard = ['is_active']
    const { status } = await SocketActions.printerObjectsQuery(fields, manualResponse)
    return calibrationState(status)
  }
  private pause(signal: AbortSignal) {
    return new Promise<boolean>(resolve => {
      const abort = () => {
        clearTimeout(timer)
        resolve(false)
      }
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', abort)
        resolve(true)
      }, 1000)
      signal.addEventListener('abort', abort, { once: true })
    })
  }
}
</script>

<style scoped lang="scss">
.setup-calibration {
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 12px;
  line-height: 1.45;
}
.cal-warning {
  color: var(--amber);
}
.cal-steps {
  flex: 1;
  min-height: 64px;
  overflow: auto;
  scrollbar-width: none;
  &::-webkit-scrollbar {
    display: none;
  }
}
.cal-step {
  display: flex;
  gap: 8px;
  justify-content: space-between;
  align-items: center;
  height: 64px;
  padding: 0 16px;
  background: var(--panel);
  border-radius: 12px;
  font-size: 18px;
  & + .cal-step {
    margin-top: 8px;
  }
  &.running {
    background: var(--selected);
  }
  span:first-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  span:last-child {
    flex: none;
    font-size: 16px;
    color: var(--green);
  }
}
.cal-notes {
  color: var(--red);
  max-height: 96px;
  overflow: auto;
  overflow-wrap: anywhere;
  pre {
    font: inherit;
    color: var(--muted);
    font-size: 16px;
    white-space: pre-wrap;
    margin: 0;
  }
}
.setup-cal-start {
  align-self: stretch;
  flex: none;
  height: 80px;
  font-size: 22px;
  font-weight: 600;
  color: var(--on-blue);
  background: var(--blue);
  border-radius: 12px;
  &:disabled {
    opacity: 0.42;
  }
}
@media (max-width: 480px), (max-height: 540px) {
  .setup-cal-start {
    height: 64px;
    font-size: 17px;
  }
  .cal-step,
  .cal-warning,
  .cal-notes {
    font-size: 16px;
  }
}
</style>
