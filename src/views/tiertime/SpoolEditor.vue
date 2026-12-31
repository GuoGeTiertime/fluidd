<template>
  <material-choice
    v-if="edit === 'preset'"
    :title="w.preset"
    :context="context"
    :options="presets"
    :selected="note.kind || 'PLA'"
    paged
    @select="choosePreset"
    @close="edit = null"
  />
  <material-colors
    v-else-if="edit === 'color'"
    :title="w.color"
    :initial="color"
    :wide="wide"
    :context="context"
    :accept="w.field"
    @select="saveField"
    @close="edit = null"
  />
  <section
    v-else
    class="spool-editor"
    :class="{ 'spool-landscape': wide }"
  >
    <header>
      <div><small>{{ w.path }}</small><h1>{{ w.title }}</h1><small>{{ recordLabel }}</small></div>
      <button
        type="button"
        :disabled="busy"
        @click="leave"
        >{{ w.back }}</button
      >
    </header>
    <div class="spool-scroll">
      <div class="spool-panels">
        <article
          class="spool-nameplate"
          :class="{ exhausted }"
        >
          <screen-icon
            :src="icon"
            :style="{ color }"
          />
          <div>
            <div>{{ name }}</div>
            <div>{{ weight }}</div>
            <small>{{ exhausted ? w.exhausted : w.estimate }}</small>
            <button
              v-if="exhausted"
              type="button"
              data-spool-action="correct"
              :disabled="!editable || !configured || setupExtrusion"
              @click="editNumber('weight')"
              >{{ w.correct }}</button
            >
          </div>
        </article>
        <article class="spool-fields">
          <div class="spool-tabs">
            <button
              v-for="item in tabs"
              :key="item"
              :data-tab="item"
              type="button"
              :disabled="busy"
              :class="{ 'main-key': item === tab }"
              :aria-pressed="item === tab"
              @click="$emit('tab', item)"
              >{{ w[item] }}</button
            >
          </div>
          <div class="spool-grid">
            <template v-if="tab === 'edit'">
              <button
                v-for="field in fields"
                :key="field.key"
                type="button"
                class="spool-field"
                :data-spool-field="field.key"
                :disabled="!field.enabled"
                @click="open(field.key)"
              >
                <small>{{ w[field.key] }}</small>
                <span
                  v-if="field.key === 'color' && configured"
                  class="spool-color"
                  :style="{ background: color }"
                  :aria-label="color"
                />
                <span v-else>{{ field.value }}</span>
              </button>
            </template>
            <template v-else>
              <button
                v-for="input in inputs"
                :key="input.key"
                type="button"
                class="spool-field"
                :data-spool-field="input.key"
                :aria-label="w[input.key] + ' ' + input.text"
                :disabled="!canEnter(input)"
                @click="editNumber(input.key)"
              >
                <small>{{ w[input.key] }}</small>
                <span>{{ input.text }}</span>
              </button>
            </template>
          </div>
          <small v-if="notice">{{ notice }}</small>
          <small>{{ w.saveHint }}</small>
        </article>
      </div>
    </div>
    <button
      v-if="target"
      data-spool-action="bind"
      type="button"
      :disabled="!bindScript"
      @click="bind"
      >{{ w.load }}</button
    >
    <footer>
      <button
        data-spool-action="reset"
        type="button"
        :disabled="!canReset"
        @click="restore"
        >{{ w.restore }}</button
      >
      <button
        data-spool-action="delete"
        type="button"
        class="danger-key"
        :disabled="!canRemove"
        @click="remove"
        >{{ w.deleteRecord }}</button
      >
    </footer>
    <material-keyboard
      v-if="edit === 'name'"
      :title="w.name"
      :context="context"
      :initial="name"
      :wide="wide"
      :accept="w.field"
      @close="edit = null"
      @apply="saveField"
    />
    <panel-number
      v-if="numeric"
      :title="w[numeric.key]"
      :message="numberHint"
      :context="context"
      :min="numeric.min"
      :max="numeric.max"
      :decimals="numeric.decimals"
      :initial="numeric.initial"
      :accept="numeric.key === 'chamber' ? w.apply : w.field"
      :wide="wide"
      @close="numeric = null"
      @apply="saveNumber"
    />
    <panel-dialog
      v-if="status"
      variant="reading"
      :title="status.title"
      :message="context + '\n\n' + status.message"
      :accept="w.back"
      :disabled="working"
      @close="dismiss"
      @accept="dismiss"
    />
  </section>
</template>
<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import { feedIdle, targetRow, type FeedTarget } from './bufferActions'
import ControlMixin from './ControlMixin'
import {
  boundSlot,
  heatCommand,
  integer,
  materialState,
  numberValue,
  profileCommand,
  profileState,
  record,
  roomKey
} from './controls'
import feedLocales from './feedLocales.json'
import { bufferRows, channelLabel, readNote, routeReady, type SpoolNote } from './feeds'
import icon from './icons/feed_spool.svg'
import MaterialChoice from './MaterialChoice.vue'
import MaterialColors from './MaterialColors.vue'
import MaterialKeyboard from './MaterialKeyboard.vue'
import {
  materialPresets,
  presetOptions,
  sameTemperatures,
  saveProfile,
  spoolDraft
} from './materialProfiles'
import PanelDialog from './PanelDialog.vue'
import PanelNumber from './PanelNumber.vue'
import { panelSession } from './panelSession'
import ScreenIcon from './ScreenIcon.vue'
import { languageId } from './settingsLabels'
import {
  automaticBinding,
  presetNote,
  routeSlot,
  slotBusy,
  spoolLimits,
  spoolName,
  spoolTarget
} from './spoolEditor'
import {
  isParameter,
  parameterInputs,
  temperatureInputs,
  validInput,
  type NumericKey,
  type SpoolInput
} from './spoolFields'
import locales from './spoolLocales.json'
const quiet = { suppressError: true }
type Field = 'name' | 'color' | 'preset'

// Macro dictionaries may arrive with a different key order on a query and a notification.
function profileVersion(state: ReturnType<typeof profileState>, slot: number) {
  const sorted = (value: unknown) => {
    const map = record(value)
    return Object.keys(map)
      .sort()
      .map(k => [k, map[k]])
  }
  return JSON.stringify([sorted(state.bindings), sorted(state.profiles[slot])])
}

@Component({
  components: {
    MaterialChoice,
    MaterialColors,
    MaterialKeyboard,
    PanelDialog,
    PanelNumber,
    ScreenIcon
  }
})
export default class SpoolEditor extends ControlMixin {
  @Prop(Number) readonly tool!: number
  @Prop(Number) readonly slotId!: number
  @Prop(String) readonly tab!: string
  @Prop(Boolean) readonly setupExtrusion!: boolean
  @Prop(Boolean) readonly wide!: boolean
  @Prop(Object) readonly target?: FeedTarget
  @Prop(Object) readonly note!: SpoolNote
  @Prop(Number) readonly remaining?: number
  get weight() {
    return this.remaining == null ? '—' : this.remaining.toFixed(0) + ' g'
  }
  get exhausted() {
    return this.remaining != null && this.remaining < 0
  }
  @Prop(Function) readonly store!: (note: SpoolNote | null) => boolean
  @Prop(Boolean) readonly allowRemove!: boolean
  readonly tabs = ['edit', 'temperature', 'parameters'] as const
  readonly icon = icon
  readonly presets = presetOptions
  numeric: SpoolInput | null = null
  edit: Field | null = null
  status: { title: string; message: string } | null = null
  working = false
  private disposed = false
  private gate?: AbortController
  private snapshot = ''
  get w() {
    return locales[languageId(this.$i18n.locale)]
  }
  get channel() {
    return this.target ? targetRow(this.machine, this.target) : undefined
  }
  get recordLabel() {
    return this.w.spool.replace('%1', String(this.slotId + 1))
  }
  get context() {
    const f = feedLocales[languageId(this.$i18n.locale)]
    const labels = [f.nozzle.replace('%1', String(this.tool + 1))]
    if (this.target && this.channel) {
      labels.push(
        f.bufferName.replace('%1', String(this.tool + 1)),
        f.channel +
          channelLabel(
            this.tool,
            this.channel.channels.findIndex(c => c.name === this.target?.feeder)
          )
      )
    }
    return [...labels, this.recordLabel].join(' · ')
  }
  get notice() {
    if (this.tab === 'parameters') return this.w.parametersNote
    if (this.tab === 'temperature' && this.buffered) return this.w.temperatureNote
    if (!this.target || this.tab !== 'edit') return ''
    if (!this.live || !this.channel) return this.w.waiting
    const n = this.activeSlot(this.tool)
    const active = n == null ? undefined : n === this.slotId ? this.note : this.readLocalNote(n)
    const name = active?.name || active?.kind
    return name && this.channel.active ? this.w.current + name : this.w.noActive
  }
  get configured() {
    return Object.values(this.note).some(v => v !== undefined && v !== '')
  }
  get color() {
    return this.configured ? this.note.color || '#0971ce' : '#40505E'
  }
  get name() {
    return this.note.name || this.note.kind || this.w.empty
  }
  get source() {
    return JSON.stringify([
      this.printerKey,
      this.slotId,
      this.tool,
      this.target,
      spoolTarget(this.machine, this.target),
      this.setupExtrusion ? this.setupPath(this.machine) : null
    ])
  }
  get busy() {
    return this.working || this.pending
  }
  get editable() {
    return (
      !this.busy &&
      !this.disposed &&
      this.safe &&
      this.idle &&
      panelSession.status.ready &&
      this.tools.includes(this.tool) &&
      integer(this.slotId) &&
      (!this.singleTool || this.tool === 0) &&
      this.matches(this.machine)
    )
  }
  get presetEnabled() {
    return (
      this.editable &&
      (!this.materials.supported ||
        (this.materials.ready && this.supports('SET_MATERIAL_TEMPERATURE')))
    )
  }
  get canReset() {
    return !this.setupExtrusion && this.configured && this.presetEnabled
  }
  get canRemove() {
    return !this.setupExtrusion && this.editable && this.allowRemove
  }
  get fields() {
    return [
      {
        key: 'preset' as const,
        value: this.note.kind || this.w.choose,
        enabled: !this.setupExtrusion && this.presetEnabled
      },
      {
        key: 'name' as const,
        value: this.name,
        enabled: !this.setupExtrusion && this.editable && this.configured
      },
      {
        key: 'color' as const,
        value: '—',
        enabled: !this.setupExtrusion && this.editable && this.configured
      }
    ]
  }
  get bindScript() {
    return this.target &&
      this.editable &&
      this.materials.ready &&
      this.supports('BIND_TOOL_MATERIAL')
      ? this.binding(this.machine)
      : undefined
  }
  get limits() {
    return spoolLimits(
      this.machine.configfile.settings,
      this.tools,
      this.materials.bindings,
      this.slotId,
      this.tool
    )
  }
  binding(data: Record<string, unknown>) {
    const state = profileState(data[materialState])
    return this.target && state.ready
      ? automaticBinding(
          bufferRows(data),
          this.target,
          this.slotId,
          state.bindings,
          state.profiles[this.slotId],
          this.limits
        )
      : undefined
  }
  setupPath(data: Record<string, unknown>) {
    const groups = bufferRows(data)
    const slot = boundSlot(profileState(data[materialState]).bindings, this.tool, this.buffered)
    if (slot !== this.slotId || (this.buffered && !routeReady(groups, this.tool))) return ''
    const row = groups.find(r => r.tool === this.tool)
    return JSON.stringify([slot, row?.key, row?.name, row?.active])
  }
  matches(data: Record<string, unknown>) {
    if (this.setupExtrusion) {
      return !!this.setupPath(data) && this.setupPath(data) === this.setupPath(this.machine)
    }
    if (!this.target) return true
    const row = targetRow(data, this.target)
    return (
      !!row &&
      row.powered &&
      spoolTarget(data, this.target) === spoolTarget(this.machine, this.target) &&
      routeSlot(
        bufferRows(data),
        row,
        this.target.feeder,
        profileState(data[materialState]).bindings
      ) === this.slotId
    )
  }
  @Watch('source')
  @Watch('live')
  @Watch('printing')
  @Watch('paused')
  leave() {
    this.disposed = true
    this.gate?.abort()
    this.$emit('close')
  }
  beforeDestroy() {
    this.disposed = true
    this.gate?.abort()
  }
  dismiss() {
    if (!this.working) this.status = null
  }
  show(title: string, message = '') {
    if (!this.disposed) this.status = { title, message }
  }
  fail(message = this.w.retry) {
    this.show(this.w.unknown, message)
  }
  ticket() {
    return JSON.stringify([
      this.source,
      readNote(JSON.stringify(this.note)),
      profileVersion(this.materials, this.slotId)
    ])
  }
  current(ticket: string) {
    return (
      !this.disposed &&
      this.safe &&
      !document.hidden &&
      !this.printing &&
      !this.paused &&
      panelSession.status.ready &&
      ticket === this.ticket() &&
      this.currentNote()
    )
  }
  noteVersion() {
    return JSON.stringify(readNote(JSON.stringify(this.note)))
  }
  currentNote(expected = this.noteVersion()) {
    return (
      this.noteVersion() === expected &&
      JSON.stringify(this.readLocalNote(this.slotId)) === expected
    )
  }
  open(field: Field) {
    if (!this.fields.find(f => f.key === field)?.enabled) return
    this.snapshot = this.ticket()
    this.edit = field
  }
  async ask(title: string, message: string, button: string) {
    if (this.gate || !this.editable) return
    const gate = new AbortController()
    this.gate = gate
    const ticket = this.ticket()
    try {
      const yes = await this.confirmPanel({
        ...this.calibrationPrompt(title, this.context + '\n\n' + message, button),
        signal: gate.signal
      })
      return yes && !gate.signal.aborted && this.editable && this.current(ticket)
        ? ticket
        : undefined
    } finally {
      this.gate = undefined
    }
  }
  saveField(value: string) {
    const field = this.edit
    this.edit = null
    if (!this.editable || !this.configured || !this.current(this.snapshot)) return this.fail()
    const note = { ...this.note }
    if (field === 'name') note.name = spoolName(value, note.kind || this.name)
    else if (field === 'color' && /^#[a-f\d]{6}$/i.test(value)) note.color = value
    else return
    if (this.store(note)) this.show(this.w.saved, this.w.ok)
    else this.fail(this.ui.localError)
  }
  async sample(source: string, chamber = false) {
    const power = 'output_pin POWER_AFS'
    const objects: Record<string, string[] | null> = {
      print_stats: ['state'],
      idle_timeout: ['state'],
      virtual_sdcard: ['is_active']
    }
    if (chamber) objects[roomKey] = ['target']
    if (this.materials.supported) objects[materialState] = null
    if (this.machine.filabuffer) objects.filabuffer = null
    else for (const row of bufferRows(this.machine)) objects[row.key] = null
    if (this.machine[power]) objects[power] = ['value']
    if (this.tool !== 0 && this.machine.save_variables) objects.save_variables = ['variables']
    const data = record((await SocketActions.printerObjectsQuery(objects, quiet)).status)
    if (
      this.disposed ||
      !this.safe ||
      document.hidden ||
      !panelSession.status.ready ||
      this.source !== source ||
      !this.matches(data) ||
      !feedIdle(data) ||
      record(data.print_stats).state === 'paused' ||
      (this.materials.supported && !profileState(data[materialState]).ready) ||
      (this.tool !== 0 && Number(record(record(data.save_variables).variables).single_tool) === 1)
    ) {
      throw Error()
    }
    return data
  }
  async write(command: string, source: string, chamber = false) {
    if (!this.idle || this.disposed || document.hidden || source !== this.source) throw Error()
    const result = await SocketActions.printerGcodeScript(command, {
      ...quiet,
      wait: 'tiertimeControl'
    })
    if (result !== 'ok' || this.disposed || document.hidden || source !== this.source) throw Error()
    return this.sample(source, chamber)
  }
  mounted() {
    if (this.setupExtrusion) this.$nextTick(() => this.editNumber('extrude'))
  }
  get room() {
    return this.machine.heaters?.available_heaters?.includes(roomKey)
      ? this.heatOptions.find(row => row.key === roomKey)
      : undefined
  }
  get parameters() {
    return parameterInputs(this.note, this.remaining)
  }
  get inputs() {
    if (this.tab === 'parameters') return this.parameters
    const room = this.room
    const bed = this.heatOptions.find(row => row.key === 'heater_bed')
    return temperatureInputs(
      this.note,
      this.materials.profiles[this.slotId],
      this.materials.supported,
      this.limits,
      bed?.max ?? 0,
      room && room.editable && this.supports('SET_HEATER_TEMPERATURE')
        ? room.max
        : room
          ? 0
          : undefined
    )
  }
  get numberHint() {
    const key = this.numeric?.key
    if (key === 'weight') return this.w.weightNote
    if (key === 'capacity') return this.w.capacityNote
    if (key === 'pressureAdvance') return ''
    if (key === 'chamber') return this.w.applyHint
    if (key === 'bed' || !this.materials.supported) return ''
    return this.w.tempHelp
  }
  canEnter(input: SpoolInput) {
    if (!this.editable || input.max <= 0 || input.max < input.min) return false
    if (this.setupExtrusion ? input.key !== 'extrude' : !this.configured) return false
    return (
      isParameter(input.key) || input.key === 'chamber' || input.key === 'bed' || this.presetEnabled
    )
  }
  inputFor(key: NumericKey) {
    return (isParameter(key) ? this.parameters : this.inputs).find(row => row.key === key)
  }
  editNumber(key: NumericKey) {
    const input = this.inputFor(key)
    if (!input || !this.canEnter(input)) return
    this.snapshot = this.ticket()
    this.numeric = { ...input }
  }
  async saveNumber(value: number) {
    const input = this.numeric
    this.numeric = null
    if (!input || !this.current(this.snapshot)) return this.fail()
    const now = this.inputFor(input.key)
    if (!now || !this.canEnter(now) || !validInput(input, value) || !validInput(now, value)) {
      return this.fail(this.w.limitChanged)
    }
    const key = input.key
    if (key === 'chamber') return this.applyChamber(value)
    if (isParameter(key) || key === 'bed' || !this.materials.supported) {
      const next = { ...this.note, [key]: value }
      if (key === 'capacity') next.weight = value
      if (this.store(next)) this.show(this.w.saved, this.w.ok)
      else this.fail(this.ui.localError)
      return
    }
    const script = profileCommand(this.slotId, key, value, now.min, now.max)
    if (!script) return this.fail()
    const ticket = this.snapshot
    const source = this.source
    this.working = true
    this.show(this.w.saving, this.w.savingHint)
    try {
      const before = await this.sample(source)
      const field = this.inputs.find(row => row.key === key)
      if (
        !this.current(ticket) ||
        !this.unchanged(before) ||
        !field ||
        !validInput(field, value) ||
        !this.supports('SET_MATERIAL_TEMPERATURE')
      ) {
        throw Error()
      }
      const data = await this.write(script, source)
      const saved = record(profileState(data[materialState]).profiles[this.slotId])
      if (numberValue(saved[key]) !== value) return this.fail(this.w.mismatch)
      this.show(this.w.dataSaved, this.w.verified)
    } catch {
      this.fail()
    } finally {
      this.working = false
    }
  }
  roomCommand(value: number) {
    const item = this.heatRows.find(row => row.key === roomKey)
    return item && this.supports('SET_HEATER_TEMPERATURE') ? heatCommand(item, value) : undefined
  }
  async applyChamber(value: number) {
    const w = this.w
    const script = this.roomCommand(value)
    if (!script) return this.fail(w.limitChanged)
    const ticket = await this.ask(w.chamber, w.applyHint + '\n' + value + ' °C', w.apply)
    if (!ticket) return
    const expected = this.noteVersion()
    const source = this.source
    this.working = true
    this.show(w.applying, w.waitingForTarget)
    try {
      const before = await this.sample(source, true)
      if (
        !this.current(ticket) ||
        !this.unchanged(before) ||
        this.roomCommand(value) !== script ||
        numberValue(record(before[roomKey]).target) == null
      ) {
        throw Error()
      }
      const after = await this.write(script, source, true)
      if (numberValue(record(after[roomKey]).target) !== value || !this.currentNote(expected)) {
        throw Error()
      }
      if (!this.store({ ...this.note, chamber: value })) return this.fail(this.ui.localError)
      this.show(w.roomSaved, w.roomOK)
    } catch {
      this.fail(w.roomFailure)
    } finally {
      this.working = false
    }
  }
  async choosePreset(value: string) {
    this.edit = null
    await this.applyPreset(this.snapshot, value, false)
  }
  async restore() {
    if (!this.canReset) return
    const ticket = await this.ask(this.w.restoreTitle, this.w.restoreHint, this.w.restore)
    if (ticket && this.canReset) await this.applyPreset(ticket, this.note.kind || 'PLA', true)
  }
  async applyPreset(ticket: string, name: string, reset: boolean) {
    if (
      !this.presetEnabled ||
      !this.current(ticket) ||
      !materialPresets.some(p => p.name === name)
    ) {
      return this.fail()
    }
    const expected = this.noteVersion()
    const next = presetNote(name, reset ? {} : this.note)
    if (!this.materials.supported) {
      if (this.store(next)) this.show(this.w.saved, this.w.savedPreset)
      else this.fail(this.ui.localError)
      return
    }
    const draft = spoolDraft(next)
    const command = saveProfile(this.slotId, draft, this.limits.min, this.limits.max)
    if (!command) return this.fail(this.ui.maxTemp + ' ' + this.limits.max + ' °C')
    const source = this.source
    this.working = true
    this.show(this.w.saving, this.w.savingHint)
    try {
      const data = await this.sample(source)
      if (
        !this.current(ticket) ||
        !this.unchanged(data) ||
        !this.supports('SET_MATERIAL_TEMPERATURE') ||
        command !== saveProfile(this.slotId, draft, this.limits.min, this.limits.max)
      ) {
        throw Error()
      }
      const actual = await this.write(command, source)
      if (!sameTemperatures(profileState(actual[materialState]).profiles[this.slotId], draft)) {
        return this.fail(this.w.mismatch)
      }
      if (!this.currentNote(expected)) return this.fail()
      if (!this.store(next)) return this.fail(this.ui.localError)
      this.show(this.w.dataSaved, this.w.verified)
    } catch {
      this.fail()
    } finally {
      this.working = false
    }
  }
  unchanged(data: Record<string, unknown>) {
    const before = profileState(data[materialState])
    return profileVersion(before, this.slotId) === profileVersion(this.materials, this.slotId)
  }
  async remove() {
    if (!this.canRemove) return
    const w = this.w
    const ticket = await this.ask(w.clearTitle, w.clearHint, w.clearRecord)
    if (!ticket || !this.canRemove) return
    this.working = true
    try {
      const data = await this.sample(this.source)
      if (
        !this.current(ticket) ||
        slotBusy(this.slotId, profileState(data[materialState]).bindings, bufferRows(data))
      ) {
        throw Error()
      }
      if (!this.store(null)) return this.fail(this.ui.localError)
      this.show(w.cleared, w.clearDone)
    } catch {
      this.fail()
    } finally {
      this.working = false
    }
  }
  async bind() {
    const command = this.bindScript
    if (!command) return
    const w = this.w
    const ticket = await this.ask(w.bindTitle, w.bindHint, w.load)
    if (!ticket || this.bindScript !== command) return
    const source = this.source
    this.working = true
    this.show(w.binding)
    try {
      const data = await this.sample(source)
      if (
        !this.current(ticket) ||
        !this.unchanged(data) ||
        this.binding(data) !== command ||
        this.binding(this.machine) !== command ||
        !this.supports('BIND_TOOL_MATERIAL')
      ) {
        throw Error()
      }
      const actual = await this.write(command, source)
      if (
        this.binding(actual) !== command ||
        String(profileState(actual[materialState]).bindings[this.tool]) !== String(this.slotId)
      ) {
        throw Error()
      }
      this.show(w.bound)
    } catch {
      this.fail()
    } finally {
      this.working = false
    }
  }
}
</script>
<style scoped lang="scss">
.spool-editor {
  padding: 12px 24px 24px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  flex: 1;
  min-width: 0;
  min-height: 0;
  button {
    font-size: 22px;
    font-weight: 400;
    line-height: 1.2;
    white-space: normal;
    min-height: 64px;
    transition: none;
    overflow-wrap: anywhere;
    &.main-key {
      font-weight: 600;
    }
  }
  small {
    display: block;
    font-size: 14px;
    line-height: 20px;
    color: var(--muted);
  }
  header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    min-height: 86px;
    gap: 12px;
    flex: none;
    > div {
      min-width: 0;
    }
    small,
    h1 {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    small {
      font-size: 13px;
      line-height: 18px;
    }
    h1 {
      font-size: 22px;
      line-height: 34px;
      margin: 2px 0;
    }
    button {
      flex: none;
      width: 112px;
    }
  }
  footer {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    flex: none;
    .danger-key {
      color: var(--red);
      border-color: var(--red);
      background: var(--danger-bg, #35242c);
    }
  }
  .spool-scroll {
    flex: 1;
    min-height: 0;
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-width: none;
    &::-webkit-scrollbar {
      display: none;
    }
  }
  .spool-panels {
    display: grid;
    align-items: start;
    gap: 18px 20px;
    grid-template-columns: minmax(0, 1fr);
  }
  &.spool-landscape .spool-panels {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  article {
    min-width: 0;
    border-radius: 16px;
    background: var(--panel);
    border: 1px solid var(--border);
  }
  .spool-nameplate {
    &.exhausted {
      height: auto;
      min-height: 214px;
      padding: 19px 19px 8px;
      > div {
        flex: 1;
        > div + div,
        small {
          color: var(--warning, #ffbe55);
        }
        button {
          font-size: 16px;
        }
      }
    }
    display: flex;
    padding: 24px 19px 14px;
    gap: 20px;
    height: 144px;
    align-items: center;
    .tt-symbol {
      width: 72px;
      height: 72px;
      flex: none;
    }
    > div {
      min-width: 0;
      display: grid;
      gap: 8px;
      font-size: 26px;
      line-height: 37px;
      > div {
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
      }
      > div + div {
        font-size: 28px;
        line-height: 40px;
      }
    }
  }
  .spool-fields {
    padding: 17px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .spool-tabs {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
    button {
      font-size: 16px;
      padding: 8px;
      min-width: 0;
    }
  }
  .spool-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }
  .spool-field {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    position: relative;
    padding: 15px 39px 10px 17px;
    line-height: 32px;
    min-height: 88px;
    text-align: left;
    gap: 3px;
    small,
    span {
      width: 100%;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    small {
      font-size: 16px;
      line-height: 23px;
    }
    .spool-color {
      max-width: 80px;
      height: 26px;
      border: 1px solid var(--border);
      border-radius: 6px;
    }
    &::after {
      content: '›';
      color: var(--blue);
      font-size: 28px;
      position: absolute;
      top: 50%;
      right: 17px;
      transform: translateY(-50%);
    }
  }
}
@container (max-width:519px) or (max-height:470px) {
  .spool-editor {
    padding: 8px 12px 12px;
    gap: 10px;
    header {
      min-height: 64px;
      h1 {
        font-size: 20px;
        line-height: 24px;
      }
      button {
        width: 88px;
      }
    }
    button {
      min-height: 48px;
      font-size: 17px;
    }
    .spool-nameplate {
      height: 116px;
      &.exhausted {
        padding: 10px 12px;
        min-height: 165px;
      }
      padding: 12px;
      gap: 12px;
      > div {
        font-size: 20px;
        line-height: 25px;
        gap: 3px;
        > div + div {
          font-size: 23px;
          line-height: 28px;
        }
      }
      .tt-symbol {
        width: 54px;
        height: 54px;
      }
    }
    .spool-panels {
      gap: 10px;
    }
    .spool-fields {
      padding: 11px;
      gap: 10px;
    }
    .spool-tabs,
    .spool-grid {
      gap: 6px;
    }
    .spool-tabs button {
      font-size: 15px;
      padding: 4px;
    }
    .spool-field {
      padding: 8px 22px 8px 10px;
      min-height: 70px;
      line-height: 24px;
      &::after {
        right: 8px;
        font-size: 22px;
      }
      small {
        font-size: 14px;
        line-height: 20px;
      }
    }
  }
}
@container (max-width:380px) {
  .spool-editor .spool-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
