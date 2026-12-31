<template>
  <section
    class="nozzle-mode"
    :class="{ 'mode-wide': wide }"
  >
    <header>
      <div>
        <small>{{ w.path }}</small>
        <h1>{{ w.nozzleConfig }}</h1>
        <small>{{ wide ? w.viewHint : context }}</small>
      </div>
      <button
        type="button"
        :disabled="busy"
        @click="$emit('close')"
        >{{ w.back }}</button
      >
    </header>
    <div class="mode-body">
      <div class="mode-record">{{ wide ? context : name }}</div>
      <div class="mode-content">
        <p class="warn">{{ wide ? w.wideRestart : w.requireRestart + w[mode] }}</p>
        <div class="mode-actions">
          <button
            type="button"
            data-mode="single"
            :disabled="!available || (!wide && mode === 'single')"
            @click="request('single')"
            >{{ wide ? w.wideSingle : w.useSingle }}</button
          >
          <button
            type="button"
            data-mode="dual"
            class="danger-key"
            :disabled="!available || (!wide && mode === 'dual')"
            @click="request('dual')"
            >{{ wide ? w.wideDual : w.useDual }}</button
          >
        </div>
      </div>
    </div>
    <panel-dialog
      v-if="feedback"
      variant="reading"
      :title="feedback.title"
      :message="feedback.message"
      :accept="w.back"
      :disabled="busy"
      @close="dismiss"
      @accept="dismiss"
    />
  </section>
</template>
<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import { record } from './controls'
import {
  matchesNozzles,
  nozzleFamily,
  nozzleScript,
  switchIdle,
  type NozzleMode
} from './nozzleMode'
import PanelDialog from './PanelDialog.vue'
import SettingsAccess, { readOnly } from './settingsAccess'
import { languageId } from './settingsLabels'
import { patchNozzles, sameSettings } from './settingsProfile'
import spoolLocales from './spoolLocales.json'

const printerFile = 'config/printer.cfg'
@Component({ components: { PanelDialog } })
export default class NozzleConfiguration extends SettingsAccess {
  @Prop(String) readonly context!: string
  @Prop(String) readonly name!: string
  @Prop(Boolean) readonly wide!: boolean
  @Prop(Boolean) readonly configured!: boolean
  private lifetime = new AbortController()
  busy = false
  changed = false
  feedback: { title: string; message: string } | null = null
  get w() {
    return spoolLocales[languageId(this.$i18n.locale)]
  }
  get mode(): NozzleMode {
    return this.tools.length === 2 ? 'dual' : 'single'
  }
  get family() {
    return nozzleFamily(
      this.machine['gcode_macro VAR_MODEL'],
      this.machine.configfile.settings,
      this.tools
    )
  }
  get identity() {
    return JSON.stringify([this.printerKey, this.connection, this.family, this.context, this.mode])
  }
  get available() {
    return (
      !!this.family &&
      this.configured &&
      !this.buffered &&
      this.supports('RUN_SHELL_COMMAND') &&
      this.canChange &&
      !this.busy &&
      !this.changed &&
      !this.machine.configfile.save_config_pending
    )
  }
  @Watch('identity')
  @Watch('printing')
  @Watch('paused')
  leave() {
    this.lifetime.abort()
    this.$emit('close')
  }
  beforeDestroy() {
    this.lifetime.abort()
  }
  dismiss() {
    if (this.busy) return
    this.feedback = null
    if (this.changed) this.$emit('close')
  }
  guard(identity: string) {
    if (
      this.lifetime.signal.aborted ||
      document.hidden ||
      identity !== this.identity ||
      !this.configured ||
      !this.idle ||
      this.buffered ||
      !this.supports('RUN_SHELL_COMMAND')
    ) {
      throw Error()
    }
  }
  async file(path: string) {
    const { data } = await this.serverFilesGet<string>(path, {
      signal: this.lifetime.signal,
      responseType: 'text',
      timeout: 7000
    })
    return data
  }
  async preflight(identity: string) {
    this.guard(identity)
    const heaters = this.machine.heaters?.available_heaters ?? []
    const fields: Record<string, string[]> = {
      webhooks: ['state'],
      idle_timeout: ['state'],
      print_stats: ['state'],
      virtual_sdcard: ['is_active'],
      configfile: ['save_config_pending']
    }
    for (const name of heaters) fields[name] = ['target']
    const status = record((await SocketActions.printerObjectsQuery(fields, readOnly)).status)
    this.guard(identity)
    if (!switchIdle(status, heaters)) throw Error()
  }
  async request(next: NozzleMode) {
    const family = this.family
    const current = this.mode
    if (!family || !this.available || this.feedback) return
    const w = this.w
    if (next === current) {
      this.feedback = { title: w.sameConfig, message: w.sameHint }
      return
    }
    const identity = this.identity
    const choice = next === 'single' ? w.wideSingle : w.wideDual
    const confirm = this.calibrationPrompt(
      w.confirmMode,
      this.context +
        '\n' +
        family.toUpperCase() +
        ' · ' +
        choice +
        '\n' +
        w.confirmRestart.replace('%1', next === 'dual' ? '2' : '1') +
        '\nprinter.cfg → tt-nozzle-*.bak',
      w.restart
    )
    if (
      !(await this.confirmPanel({ ...confirm, signal: this.lifetime.signal })) ||
      !this.available ||
      identity !== this.identity ||
      document.hidden
    ) {
      return
    }
    this.busy = true
    this.feedback = { title: w.submitted, message: w.waitingForTarget }
    const signal = this.lifetime.signal
    const backup = 'config/tt-nozzle-' + Date.now() + '.bak'
    let saved = false
    try {
      await this.preflight(identity)
      const prior = await this.configText(signal)
      const updated = patchNozzles(prior, current, next)
      const original = await this.file(printerFile)
      if (!updated || !matchesNozzles(original, family, current)) throw Error()
      this.guard(identity)

      // These TierConfig commands replace printer.cfg. Check a recoverable copy
      // and both source documents before sending the single selected command.
      await SocketActions.serverFilesCopy(printerFile, backup, readOnly)
      this.guard(identity)
      if ((await this.file(backup)) !== original) throw Error()
      saved = true
      if (
        (await this.file(printerFile)) !== original ||
        (await this.configText(signal)) !== prior
      ) {
        throw Error()
      }
      await this.preflight(identity)
      this.changed = true
      const ok = await SocketActions.printerGcodeScript(nozzleScript(family, next), {
        ...readOnly,
        wait: 'tiertimeControl'
      })
      this.guard(identity)
      if (ok !== 'ok') throw Error()
      const applied = await this.file(printerFile)
      if (!matchesNozzles(applied, family, next) || (await this.configText(signal)) !== prior) {
        throw Error()
      }
      await this.preflight(identity)
      await this.writeConfig(updated, signal)
      if (
        !sameSettings(await this.configText(signal), updated) ||
        (await this.file(printerFile)) !== applied
      ) {
        throw Error()
      }
      await this.preflight(identity)
      this.feedback = { title: w.reboot, message: w.rebootHint }
      await SocketActions.machineReboot(readOnly)
    } catch {
      if (!signal.aborted) {
        this.feedback = {
          title: w.unknown,
          message: (this.changed ? w.retry : this.words.failed) + (saved ? '\n' + backup : '')
        }
      }
    } finally {
      this.busy = false
    }
  }
}
</script>
<style scoped lang="scss">
.nozzle-mode {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: auto;
  header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    padding: 12px 24px;
    min-height: 100px;
    gap: 12px;
    flex: none;
    > div {
      min-width: 0;
    }
    small,
    h1 {
      display: block;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    small {
      font-size: 13px;
      line-height: 19px;
      color: var(--muted);
    }
    h1 {
      font-size: 22px;
      line-height: 34px;
    }
    button {
      min-width: 112px;
      height: 64px;
    }
  }
  button {
    font-size: 22px;
    line-height: 1.3;
  }
  .mode-body {
    padding: 0 24px 24px;
    flex: 1;
    display: flex;
    flex-direction: column;
  }
  .mode-record {
    font-size: 16px;
    line-height: 24px;
    color: var(--muted);
    min-height: 104px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  p {
    line-height: 29px;
    font-size: 20px;
    margin: 0 0 16px;
    overflow-wrap: anywhere;
    word-break: break-all;
  }
  .mode-actions {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    button {
      min-height: 80px;
    }
  }
  &.mode-wide {
    .mode-body {
      padding: 0 16px 16px;
    }
    .mode-record {
      padding-top: 18px;
      font-size: 20px;
      line-height: 30px;
      min-height: 74px;
      color: var(--blue);
    }
    .mode-content {
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: center;
    }
    p {
      word-break: normal;
    }
    .mode-actions {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
      button {
        min-height: 112px;
      }
    }
  }
}
@container (max-height:480px) or (max-width:519px) {
  .nozzle-mode {
    header {
      padding: 8px 12px;
      min-height: 78px;
      h1 {
        font-size: 19px;
        line-height: 27px;
      }
      button {
        min-width: 80px;
        height: 52px;
        min-height: 50px;
      }
    }
    .mode-body {
      padding: 0 12px 16px;
    }
    button {
      font-size: 18px;
    }
    .mode-record {
      min-height: 65px;
    }
    p {
      font-size: 17px;
      line-height: 24px;
    }
    &.mode-wide .mode-record {
      padding-top: 4px;
      min-height: 44px;
    }
    &.mode-wide .mode-actions button {
      min-height: 80px;
    }
  }
}
</style>
