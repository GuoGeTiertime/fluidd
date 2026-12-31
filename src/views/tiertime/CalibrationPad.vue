<template>
  <form
    class="cal-pad"
    :aria-label="title"
    role="dialog"
    @submit.prevent="apply"
    @keydown.esc.prevent="$emit('close')"
  >
    <div class="pad-readout">
      <h2>{{ title }}</h2>
      <div class="warn"
        >{{ context ? context + ' · ' : '' }}{{ ui.range }}: {{ min }} ~ {{ max }}</div
      >
      <div class="pad-entry">
        <input
          ref="input"
          v-model="raw"
          type="text"
          :aria-label="title"
          inputmode="none"
          :aria-invalid="!valid"
          autocomplete="off"
          :maxlength="decimal ? 8 : 6"
          @focus="selectText"
          @click="replace = false"
          @input="replace = false"
        />
        <button
          type="button"
          :aria-label="ui.eraseDigit"
          @click="erase"
        >
          <svg
            width="28"
            height="28"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              :d="backspace"
              fill="currentColor"
            />
          </svg>
        </button>
      </div>
      <small :class="{ warn: !valid }">{{ ui.range }}: {{ min }} ~ {{ max }} {{ unit }}</small>
    </div>
    <div class="pad-keys">
      <button
        v-for="key in keys"
        :key="key"
        type="button"
        :disabled="(key === '−' && min >= 0) || (key === '.' && !decimal)"
        @click="press(key)"
      >
        {{ key }}
      </button>
    </div>
    <div class="pad-actions">
      <button
        type="button"
        @click="$emit('close')"
        >{{ ui.cancel }}</button
      >
      <button
        type="submit"
        class="main-key"
        :disabled="!valid"
        >{{ action || ui.confirm }}</button
      >
    </div>
  </form>
</template>

<script lang="ts">
import { mdiBackspaceOutline } from '@mdi/js'
import { Component, Prop, Vue } from 'vue-property-decorator'
import { panelLabels } from './panelLabels'

@Component
export default class CalibrationPad extends Vue {
  @Prop({ type: String, required: true }) readonly title!: string
  @Prop({ type: Number, required: true }) readonly initial!: number
  @Prop({ type: Number, required: true }) readonly min!: number
  @Prop({ type: Number, required: true }) readonly max!: number
  @Prop({ type: String, required: true }) readonly unit!: string
  @Prop({ type: String, default: '' }) readonly action!: string
  @Prop({ type: String, default: '' }) readonly context!: string
  @Prop(Boolean) readonly decimal!: boolean
  readonly keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '−', '0', '.']
  readonly backspace = mdiBackspaceOutline
  raw = ''
  replace = true

  get ui() {
    return panelLabels(this.$i18n.locale)
  }
  created() {
    this.raw = this.decimal && !this.initial && this.min > 0 ? '' : String(this.initial)
  }
  mounted() {
    const input = this.$refs.input as HTMLInputElement
    input.focus({ preventScroll: true })
  }
  get valid() {
    const pattern = this.decimal ? /^\d{1,4}(?:\.\d{1,3})?$/ : /^\d{1,6}$/
    const digits = this.min < 0 ? this.raw.replace(/^-/, '') : this.raw
    return pattern.test(digits) && Number(this.raw) >= this.min && Number(this.raw) <= this.max
  }
  selectText() {
    const input = this.$refs.input as HTMLInputElement
    input.select()
    this.replace = true
  }
  erase() {
    this.raw = this.raw.slice(0, -1)
    this.replace = false
  }
  press(key: string) {
    if (key === '−') {
      if (this.min >= 0) return
      if (this.replace) this.raw = '-'
      else this.raw = this.raw.startsWith('-') ? this.raw.slice(1) : '-' + this.raw
      this.replace = false
      return
    }
    if (key === '.' && !this.decimal) return
    let next = this.replace ? '' : this.raw
    if (key === '.') {
      if (next.includes('.')) return
      next = (next === '-' ? '-0' : next || '0') + '.'
    } else next = (next === '-0' ? '-' : next === '0' ? '' : next) + key
    if (next.length <= (this.decimal ? 8 : 6)) this.raw = next
    this.replace = false
  }
  apply() {
    if (this.valid) this.$emit('apply', Number(this.raw))
  }
}
</script>
