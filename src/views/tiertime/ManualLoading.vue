<template>
  <material-choice
    v-if="edit === 'type' || edit === 'purge'"
    :title="edit === 'type' ? labels.type : labels.choosePurge"
    :context="context"
    :options="edit === 'type' ? presets : purgeOptions"
    @select="selectChoice"
    @close="edit = null"
  />
  <material-colors
    v-else-if="edit === 'color'"
    :title="labels.color"
    :context="context"
    :initial="draft.color"
    :wide="wide"
    @close="edit = null"
    @select="updateText"
  />
  <section
    v-else-if="row"
    class="feed-mode-guide manual-load"
  >
    <header
      ><div
        ><h1>{{ labels.loadTitle }}</h1
        ><small>{{ context }}{{ done ? '' : ' → ' + labels.targetManual }}</small></div
      >
      <button
        type="button"
        :disabled="busy"
        @click="close"
        >{{ labels.back }}</button
      ></header
    >
    <div class="mode-scroll">
      <div class="mode-info">{{
        done ? (transparent ? labels.transparent_manual : labels.manual) : labels.loadHint
      }}</div>
      <div
        v-if="!transparent"
        class="mode-state"
        :class="{ alarm: row.jam }"
        >{{ row.jam ? labels.jam : outletLabel }}</div
      >
      <template v-if="!done">
        <button
          type="button"
          data-load="expand"
          class="mode-field"
          @click="expanded = !expanded"
        >
          <small>{{ expanded ? labels.collapse : labels.material }}</small
          ><span>{{ draft.name }}</span>
        </button>
        <button
          type="button"
          data-load="purge"
          :disabled="!canPurge"
          @click="edit = 'purge'"
          >{{ labels.purge }}</button
        >
        <div
          v-if="expanded"
          class="manual-fields"
        >
          <button
            v-for="item in fields"
            :key="item.key"
            type="button"
            :data-load="item.key"
            class="mode-field"
            :disabled="!canUse"
            @click="edit = item.key"
            ><small>{{ labels[item.key] }}</small><span>{{ item.value }}</span></button
          >
          <button
            type="button"
            data-load="save"
            :disabled="!canSave || saved != null"
            @click="save(false)"
            >{{ saved != null ? labels.saved : labels.save }}</button
          >
        </div>
      </template>
    </div>
    <div
      v-if="operating || notice || warning"
      class="mode-notice"
      role="status"
      >{{ operating ? words.waitForDevice : notice || warning }}</div
    >
    <footer v-if="!done"
      ><button
        type="button"
        class="main-key"
        data-load="confirm"
        :disabled="!canLoad"
        @click="save(true)"
        >{{ labels.load }}</button
      ></footer
    >
    <material-keyboard
      v-if="edit === 'name'"
      :title="labels.name"
      :initial="draft.name"
      :context="context"
      :wide="wide"
      @close="edit = null"
      @apply="updateText"
    />
    <panel-number
      v-if="numeric"
      :title="labels[numeric.key]"
      :context="context"
      :min="numeric.min"
      :max="numeric.max"
      :initial="numeric.initial"
      :wide="wide"
      :accept="labels.item"
      @apply="updateNumber"
      @close="edit = null"
    />
  </section>
</template>
<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import {
  boundSlot,
  hardwareLimit,
  integer,
  materialState,
  numberValue,
  profileState,
  record,
  temperatureFields,
  toolKey
} from './controls'
import { feedIdentity } from './feedModes'
import { bufferRows } from './feeds'
import MaterialChoice from './MaterialChoice.vue'
import MaterialColors from './MaterialColors.vue'
import MaterialKeyboard from './MaterialKeyboard.vue'
import {
  manualPath,
  manualSlot,
  manualStart,
  materialLimits,
  presetOptions,
  purgeScript,
  sameTemperatures,
  saveProfile,
  spoolDraft,
  type SpoolDraft
} from './materialProfiles'
import ModeControl from './ModeControl'
import PanelNumber from './PanelNumber.vue'

const descriptors = ['type', 'name', 'color'] as const

@Component({ components: { MaterialChoice, MaterialColors, PanelNumber, MaterialKeyboard } })
export default class ManualLoading extends ModeControl {
  @Prop(Boolean) readonly wide!: boolean
  @Prop(Array) readonly reserved!: number[]
  readonly presets = presetOptions
  draft = spoolDraft()
  edit: keyof SpoolDraft | 'custom' | 'purge' | null = null
  expanded = false
  done = false
  saved: number | null = null
  previous?: number
  private initialSlot?: number
  private original?: { slot: number; original: SpoolDraft }
  get storageKey() {
    return this.noteNamespace + 'manual.' + this.target.name
  }
  get transparent() {
    return this.row?.filamentMode === 'transparent_manual'
  }
  get minimum() {
    return this.minExtrusion(this.target.tool)
  }
  get maximum() {
    return hardwareLimit(toolKey(this.target.tool), this.toolConfig(this.target.tool))
  }
  get fields() {
    return [
      ...descriptors.map(key => ({ key, value: this.draft[key] })),
      ...temperatureFields.map(key => ({ key, value: this.draft[key] + ' °C' }))
    ]
  }
  get numeric() {
    const key = this.edit
    if (key === 'custom') {
      return {
        key: 'extrude' as const,
        min: this.minimum,
        max: this.maximum,
        initial: numberValue(this.purgeOptions[0]?.value) ?? this.minimum
      }
    }
    if (!key || key === 'purge' || key === 'name' || key === 'type' || key === 'color') return
    return { key, initial: this.draft[key], ...materialLimits(key, this.minimum, this.maximum) }
  }
  get warning() {
    if (!this.materials.ready || !this.supports('SET_MATERIAL_TEMPERATURE')) {
      return this.words.waiting
    }
    if (!saveProfile(0, this.draft, this.minimum, this.maximum)) {
      return this.labels.checkMaterial + ' (' + this.minimum + '–' + this.maximum + ' °C)'
    }
    return ''
  }
  get canSave() {
    return (
      this.canUse &&
      !this.done &&
      !this.warning &&
      this.row?.manual === true &&
      this.activeSlot(this.target.tool) === this.initialSlot
    )
  }
  get canLoad() {
    if (!this.canSave || !this.row || !this.supports('BIND_TOOL_MATERIAL')) return false
    const command = manualStart(this.row)
    return command != null && (!command || this.supports('FILA_BUFFER_START'))
  }
  get purgeOptions() {
    const list: { label: string; value: string }[] = []
    const add = (label: string, value?: number) => {
      if (integer(value, this.minimum, this.maximum)) {
        list.push({ label: label + ' · ' + value + ' °C', value: String(value) })
      }
    }
    add(this.labels.previous, this.previous)
    add(this.labels.nextMaterial, this.draft.extrude)
    list.push({ label: this.labels.custom, value: 'custom' })
    return list
  }
  get canPurge() {
    return (
      this.canUse &&
      !this.done &&
      this.row &&
      this.materials.ready &&
      this.supports('UI_EXTRUDE') &&
      this.activeSlot(this.target.tool) === this.initialSlot &&
      !!purgeScript(
        this.row,
        this.machine.toolhead.homed_axes,
        this.minimum,
        this.minimum,
        this.maximum
      )
    )
  }
  created() {
    const { tool, buffer } = this.target
    this.initialSlot = this.activeSlot(tool)
    this.previous =
      this.initialSlot == null
        ? undefined
        : numberValue(record(this.materials.profiles[this.initialSlot]).extrude)
    let slot: number | undefined
    try {
      slot = numberValue(localStorage.getItem(this.storageKey))
    } catch {
      this.notice = this.ui.localError
    }
    const own = integer(slot, 1000) && Object.hasOwn(this.materials.profiles, slot)
    if (!own) {
      const offset = bufferRows(this.machine)
        .filter(r => r.tool < tool)
        .reduce((n, r) => n + r.channels.length, 0)
      slot = integer(this.initialSlot, 1000) ? this.initialSlot : offset
    }
    if (slot == null || !this.row?.manual || this.row.key !== buffer) {
      this.close()
      return
    }
    const profile = this.materials.profiles[slot]
    const note = this.readLocalNote(slot)
    this.draft = spoolDraft(note, profile)
    if (own && sameTemperatures(profile, this.draft) && note.kind) {
      this.saved = slot
      this.original = { slot, original: this.draft }
    }
  }
  @Watch('source')
  changed() {
    this.close()
  }
  selectChoice(value: string) {
    const key = this.edit
    this.edit = null
    if (!this.canUse) return
    if (key === 'type' && this.presets.some(p => p.value === value)) {
      this.update(spoolDraft({ kind: value, color: this.draft.color }))
    } else if (key === 'purge' && this.canPurge && this.purgeOptions.some(p => p.value === value)) {
      if (value === 'custom') this.edit = 'custom'
      else this.purge(Number(value))
    }
  }
  updateText(value: string) {
    const key = this.edit
    this.edit = null
    if (key === 'color' && /^#[a-f\d]{6}$/i.test(value)) {
      this.update({ ...this.draft, color: value })
    }
    if (key === 'name') {
      this.update({ ...this.draft, name: value.trim().slice(0, 42) || this.draft.type })
    }
  }
  updateNumber(value: number) {
    const field = this.numeric
    const custom = this.edit === 'custom'
    this.edit = null
    if (!field || !integer(value, field.min, field.max)) return
    if (custom) this.purge(value)
    else this.update({ ...this.draft, [field.key]: value })
  }
  update(draft: SpoolDraft) {
    if (!this.canUse || this.done) return
    this.draft = draft
    this.saved = null
    this.notice = ''
  }

  async sample(source: string, expected = this.initialSlot) {
    const { row, status } = await this.refresh()
    const state = profileState(status[materialState])
    const actual = boundSlot(state.bindings, row.tool, true)
    if (
      source !== this.source ||
      source !== feedIdentity(row) ||
      !state.ready ||
      actual !== expected ||
      !row.manual ||
      row.busy ||
      row.error ||
      !this.tools.includes(row.tool) ||
      ((this.singleTool ||
        Number(record(record(status.save_variables).variables).single_tool) === 1) &&
        row.tool !== 0)
    ) {
      throw Error()
    }
    return { row, state, homed: record(status.toolhead).homed_axes }
  }
  async purge(value: number) {
    if (!this.canPurge || !this.row) return
    const w = this.labels
    const script = purgeScript(
      this.row,
      this.machine.toolhead.homed_axes,
      value,
      this.minimum,
      this.maximum
    )
    if (
      !script ||
      !(await this.askMode(w.purgeTitle, w.purgeHint.replace('%1', String(value)), w.heat)) ||
      !this.canPurge
    ) {
      return
    }
    this.operating = true
    this.notice = ''
    try {
      const { row, homed } = await this.sample(this.source)
      if (
        !this.row ||
        !this.supports('UI_EXTRUDE') ||
        purgeScript(row, homed, value, this.minimum, this.maximum) !== script ||
        purgeScript(
          this.row,
          this.machine.toolhead.homed_axes,
          value,
          this.minimum,
          this.maximum
        ) !== script
      ) {
        throw Error()
      }
      await this.sendMode(script)
      this.notice = w.extruded
    } catch {
      this.notice = w.extrudeError
    } finally {
      this.operating = false
    }
  }
  remember(slot: number) {
    const { type, name, color, extrude } = this.draft
    localStorage.setItem(
      this.noteNamespace + slot,
      JSON.stringify({ kind: type, name, color, extrude })
    )
    localStorage.setItem(this.storageKey, String(slot))
    this.saved = slot
    this.$emit('saved', slot)
  }
  async save(load: boolean) {
    if (load ? !this.canLoad : !this.canSave || this.saved != null) return
    const w = this.labels
    if (
      load &&
      (!(await this.askMode(w.loadConfirm, this.transparent ? w.reached : w.through, w.load)) ||
        !this.canLoad)
    ) {
      return
    }
    const source = this.source
    this.operating = true
    this.notice = ''
    let error = w.saveError
    try {
      let sample = await this.sample(source)
      let slot = this.saved
      if (load && !manualPath(sample.row)) throw Error()
      if (slot == null) {
        slot = manualSlot(sample.state, this.reserved, this.original) ?? null
        if (slot == null || !this.supports('SET_MATERIAL_TEMPERATURE')) throw Error()
        const script = saveProfile(slot, this.draft, this.minimum, this.maximum)
        if (!script || manualSlot(this.materials, this.reserved, this.original) !== slot) {
          throw Error()
        }
        await this.sendMode(script)
        sample = await this.sample(source)
        if (!sameTemperatures(sample.state.profiles[slot], this.draft)) throw Error()
        this.original = { slot, original: this.draft }
        error = this.ui.localError
        this.remember(slot)
        this.notice = w.saved
      }
      if (!load) return
      error = w.checkMaterial
      const tool = this.target.tool
      const start = manualStart(sample.row)
      if (
        start == null ||
        !this.row ||
        manualStart(this.row) !== start ||
        !this.supports('BIND_TOOL_MATERIAL') ||
        (start && !this.supports('FILA_BUFFER_START')) ||
        !sameTemperatures(sample.state.profiles[slot], this.draft) ||
        !saveProfile(slot, this.draft, this.minimum, this.maximum) ||
        Object.entries(sample.state.bindings).some(
          ([key, id]) => key !== String(tool) && numberValue(id) === slot
        )
      ) {
        throw Error()
      }
      error = w.bindError
      if (this.initialSlot !== slot) {
        await this.sendMode('BIND_TOOL_MATERIAL TOOL=' + tool + ' FILAMENT=' + slot)
        sample = await this.sample(source, slot)
        if (!sameTemperatures(sample.state.profiles[slot], this.draft)) throw Error()
        this.initialSlot = slot
      }
      if (!manualPath(sample.row) || !this.row || !manualPath(this.row)) throw Error()
      if (start) {
        error = w.startError
        if (
          manualStart(sample.row) !== start ||
          manualStart(this.row) !== start ||
          !this.supports('FILA_BUFFER_START')
        ) {
          throw Error()
        }
        await this.sendMode(start)
        sample = await this.sample(source, slot)
        if (sample.row.mode !== 'work' || !manualPath(sample.row)) throw Error()
      }
      this.done = true
      this.notice = w.loaded
    } catch {
      this.notice = error
    } finally {
      this.operating = false
    }
  }
}
</script>
<style lang="scss" scoped src="./modeGuide.scss"></style>
<style lang="scss" scoped>
.manual-load .mode-scroll {
  scrollbar-width: none;
  &::-webkit-scrollbar {
    display: none;
  }
  .mode-field {
    padding: 15px 40px 5px 16px;
    gap: 3px;
    small,
    span {
      width: 100%;
      white-space: nowrap;
      text-overflow: ellipsis;
      overflow: hidden;
    }
    &::after {
      content: '›';
      font-size: 28px;
    }
  }
}
.manual-fields {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
</style>
