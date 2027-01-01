<template>
  <v-dialog
    :value="true"
    fullscreen
    hide-overlay
    :transition="false"
    @input="!$event && $emit('close')"
  >
    <form
      class="tt-pad panel-number"
      :class="{ 'number-wide': wide, 'number-local': local, 'number-material': context != null }"
      :aria-label="title"
      @submit.prevent="apply"
    >
      <div class="number-summary">
        <h2>{{ title }}</h2>
        <div
          v-if="context"
          class="number-context"
          >{{ context }}</div
        >
        <div
          v-if="message"
          class="number-message"
          >{{ message }}</div
        >
        <div class="number-field">
          <input
            ref="input"
            :aria-label="title"
            :aria-invalid="value === undefined"
            type="text"
            :inputmode="local ? 'none' : 'decimal'"
            autocomplete="off"
            :value="raw"
            :placeholder="edited ? '' : String(initial)"
            maxlength="10"
            @input="change"
          />
          <button
            type="button"
            :aria-label="words.backspace"
            @mousedown.prevent
            @click="press('⌫')"
            ><v-icon
              color="inherit"
              size="28"
              >{{ backspace }}</v-icon
            ></button
          >
        </div>
        <span
          >{{ words.range }}{{ off ? (min > 1 && max >= min ? '0 / ' + min : 0) : min }} ~
          {{ max }}</span
        >
      </div>
      <div class="number-keys">
        <button
          v-for="key in keys"
          :key="key"
          type="button"
          :disabled="key === '−' ? min >= 0 : key === '.' && !decimals"
          @mousedown.prevent
          @click="press(key)"
          >{{ key }}</button
        >
      </div>
      <div class="number-actions">
        <button
          type="button"
          @click="$emit('close')"
          >{{ words.cancel }}</button
        >
        <button
          type="submit"
          :disabled="value === undefined"
          >{{ accept || words.ok }}</button
        >
      </div>
    </form>
  </v-dialog>
</template>
<script lang="ts">
import { mdiBackspaceOutline } from '@mdi/js'
import { Component, Prop, Vue } from 'vue-property-decorator'
import { editEntry, parseEntry } from './numberEntry'
import locales from './numberLocales.json'
import { isPanel } from './panelSession'
import { languageId } from './settingsLabels'

@Component
export default class PanelNumber extends Vue {
  @Prop({ type: String, required: true }) readonly title!: string
  @Prop({ type: String, default: '' }) readonly message!: string
  @Prop({ type: String, default: '' }) readonly accept!: string
  @Prop({ type: Number, required: true }) readonly min!: number
  @Prop({ type: Number, required: true }) readonly max!: number
  @Prop({ type: Number, required: true }) readonly initial!: number
  @Prop({ type: Number, default: 0 }) readonly decimals!: number
  @Prop(Boolean) readonly off!: boolean
  @Prop(Boolean) readonly wide!: boolean
  @Prop(String) readonly context?: string
  readonly backspace = mdiBackspaceOutline
  readonly keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '−', '0', '.']
  edited = false
  raw = ''
  get words() {
    return locales[languageId(this.$i18n.locale)]
  }
  get local() {
    return isPanel(this.$route.query.panel)
  }
  get value() {
    return parseEntry(
      this.edited ? this.raw : String(this.initial),
      this.min,
      this.max,
      this.decimals,
      this.off
    )
  }
  change(event: Event) {
    this.edited = true
    this.raw = (event.target as HTMLInputElement).value
  }
  press(key: string) {
    const input = this.$refs.input as HTMLInputElement
    const start = input.selectionStart ?? this.raw.length
    const end = input.selectionEnd ?? start
    const next = editEntry(this.raw, start, end, key, this.decimals, this.min < 0)
    if (!next) return
    this.edited = true
    this.raw = next.value
    this.$nextTick(() => input.setSelectionRange(next.cursor, next.cursor))
  }
  apply() {
    if (this.value !== undefined) this.$emit('apply', this.value)
  }
}
</script>
<style scoped lang="scss">
.tt-pad.panel-number {
  display: grid;
  height: 100%;
  min-height: 0;
  --edge: clamp(12px, 4vw, 24px);
  --space: clamp(8px, 2vw, 12px);
  --cell: clamp(42px, min(10.67vw, 10.667vh), 64px);
  --action: clamp(52px, min(13.34vw, 13.34vh), 80px);
  padding: var(--edge);
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: minmax(204px, calc(31.25vh - var(--edge) - 16px)) auto 1fr auto;
  gap: 16px;
  background: var(--overlay, #101923e6);
  font-family: 'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif;
  overflow: auto;
  button,
  input {
    font-size: clamp(18px, 3.67vw, 22px);
    border-radius: 12px;
    background: var(--surface);
    border: 1px solid var(--border);
    color: var(--text);
    min-width: 0;
    touch-action: manipulation;
    line-height: 1.15;
    &:active {
      background: var(--raised);
    }
    &:disabled {
      opacity: 0.42;
    }
  }
  .number-summary {
    display: flex;
    flex-direction: column;
    gap: 8px;
    overflow: auto;
    color: var(--muted);
    font-size: clamp(14px, 2.67vw, 16px);
    h2 {
      font-weight: 400;
      color: var(--text);
      font-size: clamp(22px, 4.67vw, 28px);
      line-height: 1.43;
      margin: 0;
    }
    .number-message {
      font-size: clamp(16px, 3.34vw, 20px);
      line-height: 1.45;
      color: var(--amber);
      overflow-wrap: anywhere;
    }
  }
  .number-field {
    display: grid;
    min-height: var(--action);
    grid-template-columns: minmax(0, 1fr) var(--action);
    gap: var(--space);
    input {
      background: var(--bar, #14212e);
      padding: 0 16px;
      font-size: clamp(24px, 5.34vw, 32px);
      &:focus {
        outline: 0;
        border-color: var(--blue);
      }
      &::placeholder {
        color: var(--muted);
        opacity: 1;
      }
    }
    button {
      font-size: 28px;
    }
  }
  .number-keys {
    button {
      min-height: 0;
      height: var(--cell);
      padding: 0;
    }
    display: grid;
    gap: var(--space);
    grid-template-columns: repeat(3, minmax(0, 1fr));
    grid-template-rows: repeat(4, var(--cell));
    align-self: start;
  }
  .number-actions {
    display: grid;
    grid-row: 4;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space);
    min-height: var(--action);
    button[type='submit'] {
      color: var(--on-blue, #071e33);
      background: var(--blue);
      border-color: var(--blue);
      font-weight: 700;
    }
  }
  &.number-wide {
    grid-template-columns: minmax(0, 1fr) min(48%, 420px);
    grid-template-rows: minmax(calc(var(--cell) * 4 + var(--space) * 3), 1fr) auto;
    .number-actions {
      grid-area: 2/1/3/3;
      justify-self: end;
      width: min(100%, 464px);
    }
  }
  &.number-local:not(.number-wide) .number-actions {
    margin-right: 16.667vw;
  }
  &.number-local.number-wide .number-actions {
    max-width: calc(100% - 100px);
  }
}
@media (max-height: 700px) and (orientation: portrait) {
  .tt-pad.panel-number {
    grid-template-rows: minmax(146px, 1fr) auto 0 auto;
    gap: 8px;
  }
}
.tt-pad.panel-number.number-material {
  background: var(--bg, #101923);
  .number-context {
    font-size: 18px;
    line-height: 27px;
    overflow-wrap: anywhere;
  }
  .number-field input {
    font-size: 32px;
  }
  .number-keys button,
  .number-actions button:first-child {
    font-weight: 400;
  }
}
@media (min-width: 456px) and (min-height: 460px) {
  .tt-pad.panel-number.number-material {
    --edge: 24px;
    --cell: 64px;
    --action: 80px;
    --space: 12px;
    .number-summary {
      font-size: 16px;
      h2 {
        font-size: 28px;
      }
    }
    .number-keys button,
    .number-actions button {
      font-size: 22px;
    }
    &.number-wide {
      grid-template-columns: minmax(0, 1fr) min(50.875vw, 420px);
    }
  }
}
@media (min-width: 456px) and (orientation: portrait) and (min-height: 720px) and (max-height: 859px) {
  .tt-pad.panel-number.number-material:not(.number-wide) {
    &.number-local .number-actions {
      grid-template-columns: minmax(0, 0.82fr) minmax(0, 1.18fr);
      button {
        font-size: 20px;
      }
    }
    grid-template-rows: minmax(178px, calc(50vh - 222px)) auto 1fr auto;
    gap: 8px;
    .number-summary {
      gap: 4px;
      h2 {
        font-size: 24px;
        line-height: 34px;
      }
      .number-context {
        font-size: 17px;
        line-height: 23px;
      }
    }
  }
}

// Fluidd shows its fixed 36px stop button 16px from the left on xs screens.
@media (max-width: 599.98px) {
  .tt-pad.panel-number:not(.number-local) .number-actions {
    justify-self: end;
    width: min(464px, 100% - 64px + var(--edge));
  }
}
</style>
