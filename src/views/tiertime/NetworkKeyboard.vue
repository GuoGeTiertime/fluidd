<template>
  <div
    class="net-keyboard"
    role="dialog"
    aria-modal="true"
    :aria-label="input.title"
    @keydown.esc.stop="$emit('cancel')"
  >
    <div class="net-line">
      <span
        >{{ input.title }}<template v-if="rows && hint"><br />{{ hint }}</template></span
      >
      <button
        v-if="!rows && !hideBack"
        type="button"
        class="net-back"
        @click="$emit('cancel')"
        >{{ words.back }}</button
      >
    </div>
    <div class="net-key-input">
      <span
        v-if="hint && !rows"
        :class="{ warn: !valid }"
        >{{ hint }}</span
      >
      <div class="net-line">
        <input
          ref="field"
          :type="secret && !revealed ? 'password' : 'text'"
          :value="text"
          autocomplete="off"
          autocorrect="off"
          autocapitalize="off"
          :spellcheck="false"
          inputmode="none"
          :aria-label="input.title"
          :placeholder="placeholder"
          :maxlength="input.max"
          :aria-invalid="!valid"
          @input="edit"
          @keydown.enter.prevent="accept"
        />
        <button
          v-if="secret"
          type="button"
          @click="revealed = !revealed"
          >{{ revealed ? words.hide : words.show }}</button
        >
      </div>
      <small v-if="!rows">{{ words.enter }}</small>
    </div>
    <div
      class="net-key-scroll"
      :class="{ 'net-numeric': numeric }"
    >
      <template v-if="rows">
        <div
          v-for="(group, index) in layout"
          :key="index"
          class="keyboard-row"
        >
          <button
            v-for="key in group"
            :key="key"
            type="button"
            :aria-label="key === '⇧' ? words.shift : key === '⌫' ? words.backspace : undefined"
            :aria-pressed="key === '⇧' ? shifted : undefined"
            :class="{ 'net-primary': key === '⇧' && shifted }"
            @mousedown.prevent
            @click="press(key)"
          >
            <screen-icon
              v-if="key === '⇧' || key === '⌫'"
              :src="key === '⇧' ? shift : erase"
            />
            <template v-else>{{ shifted ? key.toUpperCase() : key }}</template>
          </button>
        </div>
      </template>
      <div
        v-else
        class="net-keys"
      >
        <button
          v-for="key in keys"
          :key="key"
          type="button"
          @mousedown.prevent
          @click="insert(key)"
          >{{ shifted ? key.toUpperCase() : key }}</button
        >
      </div>
      <div class="net-utility">
        <button
          v-if="!rows && !numeric && !symbols"
          type="button"
          :aria-label="words.shift"
          :aria-pressed="shifted"
          :class="{ 'net-primary': shifted }"
          @click="shifted = !shifted"
          ><screen-icon :src="shift"
        /></button>
        <button
          v-if="!numeric"
          type="button"
          @click="symbols = !symbols"
          >{{ symbols ? 'ABC' : '?123' }}</button
        >
        <button
          v-if="symbols"
          type="button"
          @click="second = !second"
          >{{ second ? '2/2' : '1/2' }}</button
        >
        <button
          type="button"
          @mousedown.prevent
          @click="insert(' ')"
          >{{ words.space }}</button
        >
        <button
          type="button"
          @click="reset"
          >{{ words.clear }}</button
        >
        <button
          v-if="!rows"
          type="button"
          :aria-label="words.backspace"
          @mousedown.prevent
          @click="insert('')"
          ><screen-icon :src="erase"
        /></button>
      </div>
    </div>
    <div class="net-key-actions">
      <button
        type="button"
        @click="$emit('cancel')"
        >{{ words.cancel }}</button
      >
      <button
        type="button"
        class="net-primary"
        :disabled="!valid"
        @click="accept"
        >{{ words.confirm }}</button
      >
    </div>
  </div>
</template>

<script lang="ts">
import { Component, Prop, Vue } from 'vue-property-decorator'
import shift from './icons/arrow-up.svg'
import erase from './icons/backspace.svg'
import type { Keyboard } from './network'
import type { NetworkWords } from './networkLabels'
import ScreenIcon from './ScreenIcon.vue'

@Component({ components: { ScreenIcon } })
export default class NetworkKeyboard extends Vue {
  @Prop({ required: true, type: Object }) readonly input!: Keyboard
  @Prop({ required: true, type: Object }) readonly words!: NetworkWords
  @Prop(RegExp) readonly pattern?: RegExp
  @Prop(String) readonly warning?: string
  @Prop(Boolean) readonly hideBack!: boolean
  @Prop(Boolean) readonly rows!: boolean
  readonly shift = shift
  readonly erase = erase
  text = ''
  edited = false
  shifted = false
  symbols = false
  second = false
  revealed = false

  get valid() {
    return !this.pattern || this.pattern.test(this.edited ? this.text : (this.input.value ?? ''))
  }
  get hint() {
    return this.valid ? this.input.hint : this.warning
  }
  get secret() {
    return this.input.mode === 'password'
  }
  get numeric() {
    return this.input.mode === 'ip'
  }
  get placeholder() {
    if (this.edited) return ''
    const value = this.input.value ?? ''
    return this.secret && !this.revealed ? '•'.repeat(value.length) : value
  }
  get keys() {
    if (this.numeric) return [...'1234567890./,-']
    if (!this.symbols) return [..."qwertyuiopasdfghjkl'zxcvbnm"]
    return [...(this.second ? '[]{}<>\\|~\x60:;"\'!@#$%&*()-_=+.' : '1234567890!@#$%^&*()-_=+.,/?')]
  }
  get layout() {
    const keys = this.keys
    const count = this.numeric ? 5 : 10
    return [
      keys.slice(0, count),
      keys.slice(count, count * 2),
      [...(this.numeric || this.symbols ? [] : ['⇧']), ...keys.slice(count * 2), '⌫']
    ]
  }
  press(key: string) {
    if (key === '⇧') this.shifted = !this.shifted
    else this.insert(key === '⌫' ? '' : key)
  }
  get field() {
    return this.$refs.field as HTMLInputElement
  }
  mounted() {
    this.field.focus({ preventScroll: true })
  }
  beforeDestroy() {
    this.text = ''
    this.revealed = false
  }
  edit() {
    this.edited = true
    this.text = this.field.value
  }
  reset() {
    this.edited = true
    this.text = ''
    this.cursor(0)
  }
  insert(key: string) {
    const field = this.field
    let from = field.selectionStart ?? this.text.length
    const to = field.selectionEnd ?? from
    if (!key && from === to) from -= Array.from(this.text.slice(0, from)).at(-1)?.length ?? 0
    const value = this.shifted ? key.toUpperCase() : key
    const next = this.text.slice(0, from) + value + this.text.slice(to)
    if (next.length > this.input.max) return
    this.edited = true
    this.text = next
    this.cursor(from + value.length)
  }
  cursor(position: number) {
    this.$nextTick(() => {
      if (!this.field) return
      this.field.focus({ preventScroll: true })
      this.field.setSelectionRange(position, position)
    })
  }
  accept() {
    if (!this.valid) return
    const result = this.edited ? this.text : (this.input.value ?? '')
    this.text = ''
    this.revealed = false
    this.$emit('confirm', result)
  }
}
</script>
