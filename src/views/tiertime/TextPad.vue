<template>
  <panel-dialog
    :title="title"
    :accept="ui.confirm"
    :cancel="ui.cancel"
    :width="548"
    :disabled="!valid"
    @close="$emit('close')"
    @accept="accept"
  >
    <div class="tt-text-pad">
      <label>
        <input
          ref="text"
          v-model="draft"
          type="text"
          :aria-label="title"
          :inputmode="embedded ? 'none' : 'text'"
          :maxlength="limit"
          :aria-invalid="!valid"
          autocomplete="off"
          @keydown.enter.prevent="accept"
        />
        <input
          v-if="color && !embedded"
          v-model="draft"
          type="color"
          :aria-label="ui.color"
        />
        <span
          v-else-if="color"
          class="sample"
          :style="{ backgroundColor: valid ? draft : 'transparent' }"
        />
      </label>
      <small v-if="hint !== ''">{{ hint || ui.browserOnly }}</small>
      <div
        v-if="embedded"
        class="keyboard"
        @mousedown.prevent
      >
        <div v-if="color">
          <button
            v-for="swatch in palette"
            :key="swatch"
            type="button"
            :aria-label="swatch"
            :style="{ background: swatch }"
            @click="draft = swatch"
          />
        </div>
        <div
          v-for="row in rows"
          :key="row"
        >
          <button
            v-for="key in row"
            :key="key"
            type="button"
            @click="insert(key)"
            >{{ key }}</button
          >
        </div>
        <div>
          <button
            v-if="!color"
            type="button"
            :aria-pressed="upper"
            :aria-label="ui.switchCase"
            @click="upper = !upper"
            >Aa</button
          >
          <template v-if="pattern">
            <button
              v-for="key in [',', '+']"
              :key="key"
              type="button"
              @click="insert(key)"
              >{{ key }}</button
            >
          </template>
          <button
            v-else-if="!color"
            type="button"
            class="space"
            @click="insert(' ')"
            >{{ ui.inputSpace }}</button
          >
          <button
            type="button"
            @click="draft = color ? '#' : ''"
            >{{ ui.clear }}</button
          >
          <button
            type="button"
            :aria-label="ui.eraseDigit"
            @click="insert('')"
            >⌫</button
          >
        </div>
      </div>
    </div>
  </panel-dialog>
</template>
<script lang="ts">
import { Component, Prop, Vue } from 'vue-property-decorator'
import PanelDialog from './PanelDialog.vue'
import { panelLabels } from './panelLabels'
import { panelSession } from './panelSession'

@Component({ components: { PanelDialog } })
export default class TextPad extends Vue {
  @Prop({ type: String, required: true }) readonly title!: string
  @Prop({ type: String, required: true }) readonly initial!: string
  @Prop({ type: Number, required: true }) readonly limit!: number
  @Prop(Boolean) readonly color!: boolean
  @Prop(String) readonly hint?: string
  @Prop(RegExp) readonly pattern?: RegExp
  draft = ''
  upper = true
  readonly embedded = panelSession.active
  readonly palette = [
    '#f4f6f7',
    '#111820',
    '#788898',
    '#d53544',
    '#f29d38',
    '#ead140',
    '#5ab68a',
    '#3693ea',
    '#7255aa'
  ]
  get ui() {
    return panelLabels(this.$i18n.locale)
  }
  get valid() {
    if (this.pattern) return this.pattern.test(this.draft.trim())
    return !this.color || /^#[0-9a-f]{6}$/i.test(this.draft)
  }
  get rows() {
    if (this.color) return ['0123456789', 'ABCDEF']
    const rows = [
      '1234567890',
      'QWERTYUIOP',
      'ASDFGHJKL',
      this.pattern ? 'ZXCVBNM-_=' : 'ZXCVBNM-_.'
    ]
    return this.upper ? rows : rows.map(row => row.toLowerCase())
  }
  created() {
    this.draft = this.initial
  }
  mounted() {
    this.$nextTick(() => {
      ;(this.$refs.text as HTMLInputElement | undefined)?.select()
    })
  }
  insert(key: string) {
    const input = this.$refs.text as HTMLInputElement
    const end = input.selectionEnd ?? this.draft.length
    let start = input.selectionStart ?? end
    if (!key && start === end) {
      const before = Array.from(this.draft.slice(0, start))
      start -= before.pop()?.length ?? 0
    }
    // The colour keyboard has only hexadecimal keys. Keep the prefix on select-all and erase.
    const first = this.color && this.draft.startsWith('#') ? 1 : 0
    const prefix = (this.color ? '#' : '') + this.draft.slice(first, Math.max(start, first))
    const value = prefix + key + this.draft.slice(Math.max(end, first))
    if (value.length > this.limit) return
    this.draft = value
    const pos = prefix.length + key.length
    this.$nextTick(() => input.setSelectionRange(pos, pos))
  }
  accept() {
    if (this.valid) this.$emit('apply', this.draft.trim())
  }
}
</script>
<style scoped lang="scss">
.tt-text-pad {
  display: grid;
  gap: 12px;
  label,
  .keyboard > div {
    display: flex;
    gap: 6px;
    min-width: 0;
  }
  input[type='text'] {
    flex: 1;
    min-width: 0;
    font-size: 24px;
  }
  input[type='color'],
  .sample {
    width: 56px;
    height: 56px;
    border-radius: 10px;
    border: 1px solid var(--border);
  }
  .keyboard {
    display: grid;
    gap: 8px;
  }
  .keyboard button {
    flex: 1;
    min-height: clamp(42px, 6.2vh, 60px);
    padding: 0;
    font-size: 20px;
    transition: none;
  }
  .keyboard button.space {
    flex: 2;
  }
}
</style>
