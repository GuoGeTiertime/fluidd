<template>
  <v-dialog
    :value="true"
    :max-width="392"
    :transition="false"
    @input="close"
  >
    <form
      class="tt-pad"
      :aria-label="title"
      @submit.prevent="apply"
    >
      <div class="row-line">
        <h2>{{ title }}</h2>
        <button
          type="button"
          :aria-label="ui.cancel"
          class="pad-close"
          @click="close"
          ><v-icon>$close</v-icon></button
        >
      </div>
      <label>
        <span :class="valid ? 'muted' : 'warn'">
          <template v-if="off && max < min">{{ ui.noHeat }}</template>
          <template v-else
            >{{ ui.range }} · {{ off && min > 1 ? '0 / ' : '' }}{{ off && min === 1 ? 0 : min }} –
            {{ max }} {{ unit }}</template
          >
        </span>
        <input
          ref="input"
          v-model="raw"
          :aria-label="title"
          :aria-invalid="!valid"
          type="text"
          inputmode="none"
          autocomplete="off"
          :maxlength="maxLength"
          @focus="selectAll"
          @click="replace = false"
          @input="replace = false"
        />
      </label>
      <div class="pad-grid">
        <button
          v-for="key in keys"
          :key="key"
          type="button"
          :aria-label="key === 'C' ? ui.clear : key === '⌫' ? ui.eraseDigit : key"
          @click="press(key)"
        >
          <v-icon
            v-if="key === '⌫'"
            :aria-label="ui.clear"
            >{{ backspace }}</v-icon
          >
          <template v-else>{{ key }}</template>
        </button>
      </div>
      <button
        v-if="decimals"
        type="button"
        class="pad-clear"
        @click="press('C')"
        >{{ ui.clear }}</button
      >
      <div class="inline-tools">
        <button
          v-if="off"
          type="button"
          class="danger-key"
          @click="
            raw = '0';
            replace = true
          "
          >{{ ui.off }}</button
        >
        <button
          type="button"
          @click="close"
          >{{ ui.cancel }}</button
        >
        <button
          type="submit"
          class="main-key"
          :disabled="!valid"
          >{{ ui.confirm }}</button
        >
      </div>
    </form>
  </v-dialog>
</template>
<script lang="ts">
import { mdiBackspaceOutline } from '@mdi/js'
import { Component, Prop, Vue } from 'vue-property-decorator'
import { integer } from './controls'
import { panelLabels } from './panelLabels'

@Component
export default class NumberPad extends Vue {
  @Prop({ required: true, type: String }) readonly title!: string
  @Prop({ required: true, type: Number }) readonly max!: number
  @Prop({ type: Number, default: 0 }) readonly min!: number
  @Prop({ type: Number, default: 0 }) readonly initial!: number
  @Prop({ type: String, default: '°C' }) readonly unit!: string
  @Prop({ type: Boolean, default: false }) readonly off!: boolean

  @Prop({ type: Number, default: 0 }) readonly decimals!: number
  get maxLength() {
    return this.decimals ? 7 + this.decimals : 6
  }
  get keys() {
    return ['1', '2', '3', '4', '5', '6', '7', '8', '9', this.decimals ? '.' : 'C', '0', '⌫']
  }
  readonly backspace = mdiBackspaceOutline
  raw = ''
  replace = true

  created() {
    this.raw = String(this.initial)
  }

  get ui() {
    return panelLabels(this.$i18n.locale)
  }
  get valid() {
    const value = Number(this.raw)
    if (this.decimals) {
      const pattern = this.decimals === 1 ? /^\d{1,6}(?:\.\d)?$/ : /^\d{1,6}(?:\.\d{1,2})?$/
      return pattern.test(this.raw) && value >= this.min && value <= this.max
    }
    return (
      /^\d{1,6}$/.test(this.raw) &&
      ((this.off && value === 0) || integer(value, this.min, this.max))
    )
  }

  selectAll() {
    const input = this.$refs.input as HTMLInputElement
    input.select()
    this.replace = true
  }

  press(key: string) {
    if (key === 'C') this.raw = ''
    else if (key === '⌫') this.raw = this.raw.slice(0, -1)
    else if (key === '.' && this.decimals) {
      if (this.replace || !this.raw) this.raw = '0.'
      else if (!this.raw.includes('.')) this.raw += '.'
    } else if (this.raw.length < this.maxLength || this.replace) {
      const digits = this.raw.split('.')[1]
      if (!this.replace && digits != null && digits.length >= this.decimals) return
      this.raw = (this.replace || this.raw === '0' ? '' : this.raw) + key
    }
    this.replace = false
  }

  apply() {
    if (this.valid) this.$emit('apply', Number(this.raw))
  }

  close() {
    this.$emit('close')
  }
}
</script>
<style scoped lang="scss">
.tt-pad {
  display: grid;
  gap: 14px;
  padding: 20px;
  border-radius: 16px;
  border: 1px solid var(--border);
  --touch: clamp(44px, 7dvh, 60px);
}
.tt-pad .pad-close {
  min-height: 38px;
  padding: 5px;
}
.tt-pad input[type='text'] {
  font-size: 30px;
  text-align: right;
  margin-top: 8px;
  padding: 8px 16px;
}
.pad-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.pad-grid button {
  font-size: 23px;
}
@media (max-height: 580px) {
  .tt-pad {
    padding: 12px;
    gap: 6px;
    --touch: 40px;
  }
  .pad-grid {
    gap: 5px;
  }
  .pad-grid button {
    padding: 5px;
  }
}
</style>
