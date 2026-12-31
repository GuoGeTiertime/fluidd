<template>
  <calibration-frame
    diagnostics
    :active="active"
    fixed-header
    :title="ui.smart"
    :subtitle="saving ? ui.toolWaiting : ui.settingHint"
    :back-disabled="saving"
    @back="back"
  >
    <div class="smart-groups">
      <div
        v-for="(group, index) in displayedGroups"
        :key="index"
      >
        <small>{{ index === 0 ? ui.safetyChecks : ui.beforePrinting }}</small>
        <button
          v-for="card in group"
          :key="card.name"
          type="button"
          class="tool-setting"
          :data-setting="card.name"
          :disabled="!card.editable"
          :aria-label="card.label + ' · ' + card.text"
          :aria-pressed="card.value === undefined ? undefined : card.value ? 'true' : 'false'"
          @click="request(card)"
        >
          <small>{{ card.label }}</small>
          <span>{{ card.text }}</span>
          <i
            v-if="card.name === 'single_tool'"
            class="tool-toggle"
            :class="{ on: card.value === 1 }"
            aria-hidden="true"
          />
          <b
            v-else
            aria-hidden="true"
            >›</b
          >
        </button>
      </div>
    </div>
    <template
      v-if="draft && draft.name === 'diffcheck_value'"
      #keypad
    >
      <panel-choice
        :wide="landscape"
        :title="ui.maxDifference"
        :message="ui.diffHint"
        :options="options"
        :cancel="ui.cancel"
        @choose="choose"
        @close="cancel"
      />
    </template>
    <panel-dialog
      v-if="draft && draft.name !== 'diffcheck_value'"
      variant="operation"
      :title="prompt.title"
      :message="prompt.message"
      :accept="prompt.accept"
      :cancel="ui.cancel"
      @accept="apply()"
      @close="cancel"
    />
    <panel-dialog
      v-if="notice"
      variant="operation"
      :title="notice.title"
      :message="notice.message"
      :accept="ui.confirm"
      @close="notice = null"
      @accept="notice = null"
    />
    <template #actions>
      <button
        type="button"
        class="main-key"
        :disabled="saving"
        @click="back"
        >{{ ui.done }}</button
      >
    </template>
  </calibration-frame>
</template>

<script lang="ts">
import { Component, Mixins, Prop, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import FilesMixin from '@/mixins/files'
import { isSocketError } from '@/util/is-socket-error'
import CalibrationFrame from './CalibrationFrame.vue'
import ControlMixin from './ControlMixin'
import { numberValue, record } from './controls'
import PanelChoice from './PanelChoice.vue'
import PanelDialog from './PanelDialog.vue'
import { panelSession } from './panelSession'
import {
  detectionSettings,
  missingBaselines,
  settingValue,
  singleToolBlocked,
  tolerances,
  writeSetting
} from './toolSettings'
import type { SettingName, ToolSetting } from './toolSettings'

@Component({ components: { CalibrationFrame, PanelChoice, PanelDialog } })
export default class SmartDetection extends Mixins(ControlMixin, FilesMixin) {
  @Prop({ type: Boolean, required: true }) readonly active!: boolean
  @Prop(Boolean) readonly landscape!: boolean
  readonly options = tolerances.map(String)
  draft: ToolSetting | null = null
  notice: { title: string; message: string } | null = null
  saving = false
  private epoch = 0
  private fileRead?: AbortController
  private previous: ToolSetting | null = null
  get singleSupported() {
    return this.supports('SET_SINGLE_TOOL')
  }
  @Watch('active', { immediate: true })
  activate() {
    if (!this.active) return this.invalidate()
    // Only a printer with a single-tool switch needs the extra START_PRINT interlock.
    if (this.singleSupported && panelSession.knows('gcode_macro START_PRINT')) {
      panelSession.show('toolSettings')
    } else panelSession.show('main')
  }
  beforeDestroy() {
    this.invalidate()
  }
  @Watch('live')
  @Watch('printerKey')
  @Watch('printing')
  invalidate() {
    this.epoch++
    this.fileRead?.abort()
    this.fileRead = undefined
    this.draft = null
    this.saving = false
    this.previous = null
    this.notice = null
  }
  get variables() {
    return this.machine.save_variables?.variables
  }
  get cards() {
    const enabled =
      this.idle && panelSession.status.ready && !this.saving && !!this.variables && !this.notice
    const blocked = singleToolBlocked(
      this.machine.print_stats?.state,
      this.machine.pause_resume?.is_paused,
      this.machine['gcode_macro START_PRINT']?.in_start
    )
    return detectionSettings.flatMap(({ name, label, group }) => {
      if (name === 'boardcheck' && numberValue(record(this.variables).boardcheck) === -1) return []
      if (name === 'nozzle_clean_first' && !this.supports('SET_NOZZLE_CLEAN_FIRST')) return []
      if (name === 'single_tool' && !this.singleSupported) return []
      const allowed =
        name === 'single_tool'
          ? !blocked
          : name === 'nozzle_clean_first' || this.supports('SAVE_VARIABLE')
      const value = this.live
        ? this.previous?.name === name
          ? this.previous.value
          : settingValue(this.variables, name)
        : undefined
      const text =
        value === undefined
          ? '—'
          : value === 0
            ? this.ui.disabled
            : name === 'diffcheck_value'
              ? value + ' mm'
              : this.ui.enabled
      return [
        {
          name,
          group,
          value,
          text,
          label: this.ui[label],
          editable: enabled && allowed && value !== undefined
        }
      ]
    })
  }
  displayedGroups: readonly (ToolSetting & { label: string; text: string })[][] = []
  get groups() {
    if (!this.active || !panelSession.status.ready) return
    return [0, 1].map(index => this.cards.filter(card => card.group === index))
  }
  @Watch('groups', { immediate: true })
  showGroups(groups?: SmartDetection['groups']) {
    if (groups) this.displayedGroups = Object.freeze(groups)
  }
  get prompt() {
    if (this.draft?.name === 'use_baseline_bedmesh') {
      return {
        title: this.ui.allowBaseline,
        message: this.ui.baselineWarning,
        accept: this.ui.enableTool
      }
    }
    return { title: this.ui.toolNotice, message: this.ui.cleanOff, accept: this.ui.confirm }
  }
  get draftValid() {
    return !this.draft || !!this.current(this.draft)
  }
  @Watch('draftValid')
  rejectStale(valid: boolean) {
    if (!valid && this.draft) {
      this.cancel()
      if (this.live) this.notice = { title: this.ui.toolNotice, message: this.ui.thresholdChanged }
    }
  }
  current(setting: ToolSetting) {
    if (!this.active) return
    return this.cards.find(
      card => card.name === setting.name && card.value === setting.value && card.editable
    )
  }
  back() {
    if (this.active && !this.saving && !this.draft) this.$emit('back')
  }
  cancel() {
    this.draft = null
  }
  request(setting: ToolSetting) {
    if (this.draft || !this.current(setting)) return
    const { name, value } = setting
    if (
      (name === 'nozzle_clean_first' && value === 1) ||
      ((name === 'diffcheck_value' || name === 'use_baseline_bedmesh') && value === 0)
    ) {
      this.draft = { name, value, editable: true }
    } else this.save(setting)
  }
  choose(index: number) {
    if (
      this.draft?.name === 'diffcheck_value' &&
      !document.hidden &&
      Number.isInteger(index) &&
      index >= 0 &&
      index < tolerances.length
    ) {
      this.apply(tolerances[index])
    }
  }
  apply(choice?: number) {
    const draft = this.draft
    this.cancel()
    if (draft) this.save(draft, choice)
  }
  async save(setting: ToolSetting, choice?: number) {
    const current = this.current(setting)
    if (!current) return
    const change = writeSetting(current, choice)
    if (!change) return
    const epoch = this.epoch
    this.previous = setting
    this.saving = true
    let submitted = false
    try {
      await SocketActions.printerGcodeScript(change.command, {
        wait: 'tiertimeControl',
        suppressError: true
      })
      if (epoch !== this.epoch) return
      submitted = true
      const error = await this.readBack(setting.name, change.next, epoch)
      if (epoch !== this.epoch) return
      if (error) this.notice = { title: this.ui.toolError, message: error }
      else if (setting.name === 'use_baseline_bedmesh' && change.next === 1) {
        await this.checkBaselines(epoch)
      }
    } catch (error) {
      if (epoch === this.epoch) {
        this.notice = {
          title: this.ui.toolError,
          message: submitted
            ? this.ui.readbackError
            : isSocketError(error)
              ? error.message
              : this.ui.toolFailure
        }
      }
    } finally {
      if (epoch === this.epoch) {
        this.previous = null
        this.saving = false
      }
    }
  }
  async readBack(name: SettingName, expected: number, epoch: number) {
    const before = this.variables
    const { status } = await SocketActions.printerObjectsQuery(
      { save_variables: ['variables'] },
      { suppressError: true }
    )
    if (epoch !== this.epoch) return
    const values = status.save_variables?.variables
    if (!values || numberValue(values[name]) === undefined) return this.ui.readbackError
    // A more recent asynchronous notification takes precedence over an older query result.
    if (this.variables === before) {
      await this.$typedDispatch('socket/notifyStatusUpdate', {
        save_variables: status.save_variables
      })
    }
    if (
      numberValue(values[name]) !== expected ||
      numberValue(this.variables?.[name]) !== expected
    ) {
      return this.ui.mismatch
    }
  }
  async checkBaselines(epoch: number) {
    this.fileRead = new AbortController()
    let missing: number[] | undefined
    try {
      const { data } = await this.serverFilesGet('config/bed_matrix.json', {
        responseType: 'json',
        signal: this.fileRead.signal,
        timeout: 5000
      })
      missing = missingBaselines(data)
    } catch {
      // A missing or unreadable file needs a warning, not a second write.
    }
    if (epoch !== this.epoch) return
    this.fileRead = undefined
    if (missing?.length === 0) return
    const detail = missing
      ? this.ui.missingTemps + '\n' + missing.join('°C, ') + '°C'
      : this.ui.baselineError
    this.notice = {
      title: this.ui.baselineCheck,
      message: detail + '\n\n' + this.ui.baselineNeeded
    }
  }
}
</script>
