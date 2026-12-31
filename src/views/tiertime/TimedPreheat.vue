<template>
  <v-dialog
    :value="true"
    fullscreen
    hide-overlay
    :transition="false"
    :retain-focus="!edit"
    @input="!$event && close()"
  >
    <div class="tt-pad timer-mask">
      <section
        class="heat-timer"
        :class="{ 'wide-timer': wide }"
        role="dialog"
        aria-modal="true"
        :aria-label="words.title"
      >
        <header>
          <h2>{{ words.title }}</h2>
          <button
            type="button"
            @click="close"
            >{{ words.back }}</button
          >
        </header>
        <div class="timer-scroll">
          <span class="timer-info">{{
            running ? words.remaining + ' · ' + remaining : words.hint
          }}</span>
          <div class="timer-fields">
            <template v-if="!running">
              <button
                v-for="key in temperatures"
                :key="key"
                type="button"
                :disabled="!limits[key]?.editable || !limits[key]?.max"
                @click="edit = key"
              >
                {{ words[key] }} · {{ targets[key] }} °C
              </button>
            </template>
            <button
              type="button"
              @click="edit = 'duration'"
              >{{ wide ? words.durationShort : words.duration }} · {{ targets.duration }}</button
            >
          </div>
          <span
            v-if="running"
            class="warn"
            >{{ words.restart }}</span
          >
        </div>
        <div class="timer-actions">
          <button
            type="button"
            class="main-key"
            :disabled="!command"
            @click="start"
            >{{ running ? (wide ? words.extendShort : words.extend) : words.start }}</button
          >
          <button
            v-if="running"
            type="button"
            class="danger-key"
            :disabled="!canStop"
            @click="stop"
            >{{ words.stop }}</button
          >
        </div>
        <number-pad
          v-if="edit && field"
          :title="words[edit]"
          :min="field.min"
          :max="field.max"
          :initial="targets[edit]"
          :off="edit !== 'duration'"
          :wide="wide"
          :timer="edit"
          @apply="setField"
          @close="edit = null"
        />
      </section>
    </div>
  </v-dialog>
</template>
<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import ControlMixin from './ControlMixin'
import { integer, record, roomKey, timedPreheat, timerState } from './controls'
import NumberPad from './NumberPad.vue'
import locales from './preheatLocales.json'
import { languageId } from './settingsLabels'

const temperatures = ['bed', 'chamber'] as const
type Heater = (typeof temperatures)[number]

@Component({ components: { NumberPad } })
export default class TimedPreheat extends ControlMixin {
  @Prop(Boolean) readonly wide!: boolean
  @Prop(Boolean) readonly running!: boolean
  @Prop({ type: String, required: true }) readonly remaining!: string
  readonly temperatures = temperatures
  edit: Heater | 'duration' | null = null
  targets = { bed: 0, chamber: 0, duration: 120 }
  get words() {
    return locales[languageId(this.$i18n.locale)]
  }
  get limits() {
    return {
      bed: this.heatOptions.find(row => row.key === 'heater_bed'),
      chamber: this.heatOptions.find(row => row.key === roomKey)
    }
  }
  get field() {
    if (!this.edit) return
    return this.edit === 'duration' ? { min: 1, max: 1440 } : this.limits[this.edit]
  }
  get slot() {
    return this.activeSlot(this.activeTool)
  }
  created() {
    if (this.running) return
    const note = this.slot == null ? undefined : this.readLocalNote(this.slot)
    for (const key of temperatures) {
      const heater = this.limits[key]
      if (!heater?.editable) continue
      const target = note?.[key] ?? (key === 'bed' ? 60 : 0)
      this.targets[key] = Math.min(heater.max, Math.max(0, Math.round(target)))
    }
  }
  get timer() {
    return record(this.machine[timerState])
  }
  get available() {
    return (
      this.safe &&
      !this.pending &&
      Number(this.timer.enabled) === 1 &&
      Number(this.timer.active) === Number(this.running) &&
      Number(this.timer.handoff_pending) !== 1
    )
  }
  // A confirmation may outlive a tool change, timer replacement or loss of control.
  get context() {
    return [
      this.printerKey,
      this.activeTool,
      this.slot,
      this.running,
      this.timer.deadline,
      this.available,
      this.printing,
      this.paused,
      ...temperatures.map(key => {
        const item = this.limits[key]
        return item && [item.min, item.max, item.editable].join('/')
      })
    ].join('|')
  }
  @Watch('context')
  close() {
    this.cancelConfirmation()
    this.$emit('close')
  }
  setField(value: number) {
    if (this.edit && this.field && this.available) this.targets[this.edit] = value
    this.edit = null
  }
  get command() {
    const { bed, chamber, duration } = this.targets
    if (!this.available || !this.idle || !integer(duration, 1, 1440)) return
    if (this.running) {
      return this.supports('EXTEND_PREHEAT')
        ? 'EXTEND_PREHEAT DURATION=' + duration * 60
        : undefined
    }
    return this.supports('START_PREHEAT')
      ? timedPreheat(this.limits.bed, this.limits.chamber, [bed, chamber], duration)
      : undefined
  }
  get canStop() {
    return this.running && this.available && this.supports('STOP_PREHEAT')
  }
  async start() {
    const { bed, chamber, duration } = this.targets
    const w = this.words
    const info = this.running
      ? w.extend
      : w.start + ' · ' + w.bed + ' ' + bed + ' °C / ' + w.chamber + ' ' + chamber + ' °C'
    if (
      await this.runChecked(
        () => this.command,
        info + ' · ' + duration + ' ' + this.ui.minutes + '?'
      )
    ) {
      this.close()
    }
  }
  async stop() {
    if (
      await this.runChecked(
        () => (this.canStop ? 'STOP_PREHEAT' : undefined),
        this.words.stop + '?'
      )
    ) {
      this.close()
    }
  }
}
</script>
<style scoped lang="scss">
.tt-pad.timer-mask {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  background: rgba(0, 0, 0, 0.725);
}
.heat-timer {
  width: min(500px, 100% - 32px);
  max-height: calc(100dvh - 32px);
  display: flex;
  flex-direction: column;
  gap: 12px;
  background: var(--surface);
  border-radius: 20px;
  box-shadow: inset 0 0 0 1px var(--border);
  padding: 12px 24px 24px;
  font-size: 20px;
  line-height: 29px;
  header {
    display: flex;
    align-items: center;
    gap: 12px;
    button {
      flex: 0 0 112px;
    }
  }
  h2 {
    font-size: 23px;
    flex: 1;
    overflow-wrap: anywhere;
  }
  button {
    font-size: 22px;
    min-height: 64px;
    font-weight: 400;
    padding: 7px 10px 5px;
    &:disabled {
      opacity: 0.42;
    }
  }
  .timer-scroll {
    overflow: auto;
    scrollbar-width: thin;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .timer-scroll > * {
    flex: none;
  }
  .timer-info {
    color: var(--muted);
  }
  .timer-fields,
  .timer-actions {
    display: grid;
    gap: 12px;
  }
  .timer-actions button {
    min-height: 80px;
  }
  .main-key {
    font-weight: 600;
  }
  .danger-key {
    --danger-border: var(--red);
  }
  &.wide-timer {
    width: min(760px, 100% - 32px);
    height: 480px;
    .timer-scroll {
      flex: 1;
      gap: 16px;
    }
    .timer-fields {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      button {
        min-height: 80px;
      }
    }
    .timer-actions {
      grid-auto-flow: column;
      grid-auto-columns: minmax(0, 1fr);
      .danger-key {
        order: -1;
      }
    }
  }
}
@media (max-width: 530px), (max-height: 520px) {
  .heat-timer {
    max-height: calc(100dvh - 98px);
    padding: 12px 16px 16px;
    font-size: 17px;
    line-height: 22px;
    h2 {
      font-size: 20px;
    }
    header button {
      flex-basis: 90px;
    }
    button,
    .timer-actions button,
    &.wide-timer .timer-fields button {
      font-size: 18px;
      min-height: 54px;
    }
    &.wide-timer .timer-scroll {
      gap: 12px;
    }
  }
}
@media (max-height: 425px) {
  .heat-timer.wide-timer {
    gap: 6px;
    max-height: calc(100dvh - 20px);
    padding: 8px 12px 12px;
  }
  .wide-timer .timer-actions {
    padding-inline-start: 102px;
  }
}
</style>
