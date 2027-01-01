<template>
  <section
    class="tt-print-settings"
    :class="{ 'print-wide': wide }"
    :aria-label="words.settings"
    @keydown.esc="active && !editor && $emit('close')"
  >
    <header
      ><h2>{{ words.settings }}</h2
      ><button
        type="button"
        class="print-back"
        @click="$emit('close')"
        >{{ words.back }}</button
      ></header
    >
    <div
      class="print-filename"
      :title="filename"
      >{{ filename || words.noFile }}</div
    >
    <div class="print-fields">
      <button
        v-for="field in fields"
        :key="field.id"
        type="button"
        :class="'tune-' + field.id"
        :disabled="!ready || sending || field.value === null"
        @click="open(field)"
      >
        <span>{{ field.name }}</span>
        <strong>{{
          field.value === null
            ? '—'
            : field.id === 'pressure'
              ? field.value.toFixed(2)
              : field.value + '%'
        }}</strong>
        <span aria-hidden="true">›</span>
      </button>
    </div>
    <div role="status">{{ failed ? words.ended : message }}</div>
    <panel-number
      v-if="editor"
      :title="editor.title"
      :initial="editor.value"
      :min="editor.id === 'pressure' ? 0 : 10"
      :max="editor.id === 'pressure' ? 0.2 : 200"
      :decimals="editor.id === 'pressure' ? 2 : 0"
      :message="editor.id === 'pressure' ? tool : filename"
      :wide="wide"
      @apply="submit"
      @close="editor = null"
    />
  </section>
</template>

<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import ControlMixin from './ControlMixin'
import PanelNumber from './PanelNumber.vue'
import { panelSession } from './panelSession'
import { parameterCommand, printLabels, reading, type Parameter } from './printParameters'

interface Field {
  id: Parameter
  name: string
  title: string
  value: number | null
}
interface Editor {
  id: Parameter
  title: string
  value: number
  context: string
}

@Component({ components: { PanelNumber } })
export default class PrintSettings extends ControlMixin {
  @Prop(Boolean) readonly active!: boolean
  @Prop(Boolean) readonly wide!: boolean
  message = ''
  sending = false
  editor: Editor | null = null
  visible = !document.hidden
  private generation = 0

  get words() {
    return printLabels(this.$i18n.locale)
  }
  get filename() {
    return this.machine.print_stats?.filename ?? ''
  }
  get tool() {
    return this.machine.toolhead?.extruder ?? ''
  }
  get context() {
    return JSON.stringify([this.$typedState.socket.connectionId, this.filename, this.tool])
  }
  get failed() {
    return panelSession.active && panelSession.status.failed
  }
  get ready() {
    const state = this.machine.print_stats?.state
    return (
      this.visible &&
      this.safe &&
      !this.pending &&
      !!this.filename &&
      (state === 'printing' || state === 'paused') &&
      (!panelSession.active || (panelSession.status.ready && !this.failed))
    )
  }
  fields: Field[] = []
  @Watch('liveFields', { immediate: true })
  updateFields(fields?: Field[]) {
    if (
      fields &&
      fields.some((field, i) => {
        const old = this.fields[i]
        return field.value !== old?.value || field.name !== old?.name || field.title !== old?.title
      })
    ) {
      this.fields = fields
    }
  }
  get liveFields(): Field[] | undefined {
    if (!this.active || !this.visible) return
    const l = this.words
    const move = this.machine.gcode_move
    const tool = this.tool
    return [
      { id: 'speed', name: l.speed, title: l.editSpeed, value: reading(move?.speed_factor) },
      { id: 'flow', name: l.flow, title: l.editFlow, value: reading(move?.extrude_factor) },
      {
        id: 'pressure',
        name: l.pressure + ' · ' + (tool || '—'),
        title: l.editPressure,
        value: tool ? reading(this.machine[tool]?.pressure_advance, true) : null
      }
    ]
  }
  mounted() {
    document.addEventListener('visibilitychange', this.onVisibility)
  }
  beforeDestroy() {
    document.removeEventListener('visibilitychange', this.onVisibility)
    this.generation++
  }
  onVisibility() {
    this.visible = !document.hidden
    if (!this.active) return
    if (!this.visible) this.changed()
    if (panelSession.active) panelSession.show(this.visible ? 'adjust' : 'main')
  }
  @Watch('active')
  onExit() {
    if (this.active) return
    this.editor = null
    this.message = ''
    this.$el.scrollTop = 0
  }
  @Watch('context')
  changed() {
    this.generation++
    this.message = this.active ? this.words.changed : ''
    this.sending = false
    this.editor = null
  }
  open(field: Field) {
    // Keep disabled styles stable while the parent parks the inert sheet.
    // Both action paths still require an active, current subscription.
    if (!this.active || !this.ready || this.sending || field.value === null || this.editor) return
    this.message = ''
    this.editor = { id: field.id, value: field.value, title: field.title, context: this.context }
  }
  async submit(value: number) {
    const edit = this.editor
    this.editor = null
    if (!this.active || !edit || this.sending) return
    if (
      !this.ready ||
      edit.context !== this.context ||
      this.liveFields?.find(f => f.id === edit.id)?.value == null
    ) {
      this.message = this.words.changed
      return
    }
    const command = parameterCommand(edit.id, value, this.tool)
    if (!command) {
      this.message = this.words.failed
      return
    }
    const generation = ++this.generation
    this.sending = true
    this.message = this.words.pending
    try {
      const result = await SocketActions.printerGcodeScript(command, { suppressError: true })
      if (generation === this.generation && this.active) {
        this.message = result === 'ok' ? this.words.sent : this.words.rejected
      }
    } catch {
      if (generation === this.generation && this.active) this.message = this.words.rejected
    } finally {
      if (generation === this.generation) this.sending = false
    }
  }
}
</script>

<style scoped lang="scss">
.tt-print-settings {
  grid-area: 1/1/-1/-1;
  z-index: 2;
  padding: 12px clamp(14px, 4vw, 24px) 24px;
  background: var(--bg);
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  gap: 16px;
  color: var(--muted);
  overflow: auto;
  font-size: clamp(14px, 2.67cqw, 16px);
  contain: layout paint;
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  h2 {
    font-size: clamp(20px, 4cqw, 24px);
    color: var(--text);
  }
  button {
    border: 1px solid var(--border);
    border-radius: 12px;
    font-size: clamp(18px, 3.67cqw, 22px);
    color: var(--text);
    background: var(--surface);
    line-height: 1.15;
    &:enabled:active {
      background: var(--raised);
    }
    &:disabled {
      opacity: 0.42;
    }
  }
  .print-back {
    width: min(35%, 112px);
    height: clamp(48px, 10.67vw, 64px);
  }
  .print-filename {
    line-height: 23px;
    text-overflow: ellipsis;
    white-space: nowrap;
    overflow: hidden;
    flex-shrink: 0;
  }
  .print-fields {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
  }
  &.print-wide .print-fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .print-fields button {
    padding: 14px 17px 8px;
    text-align: left;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    height: 80px;
    gap: 4px;
    span:first-child {
      font-size: clamp(14px, 2.67cqw, 16px);
      color: var(--muted);
      text-overflow: ellipsis;
      white-space: nowrap;
      overflow: hidden;
    }
    strong {
      font-weight: 400;
    }
    span:last-child {
      grid-area: 1/2/3/3;
      color: var(--blue);
      font-size: 28px;
    }
  }
  [role='status'] {
    font-size: 18px;
    overflow-wrap: anywhere;
  }
}
.tt-local-panel .tt-print-settings {
  padding-bottom: var(--stop-space);
}
@container (max-height:420px) {
  .tt-phone.tt-landscape .tt-print-settings.print-wide {
    padding: 6px 10px;
    gap: 6px;
    h2 {
      font-size: 20px;
    }
    .print-back {
      font-size: 16px;
      height: 40px;
      width: 86px;
    }
    .print-filename {
      line-height: 20px;
      font-size: 14px;
    }
    .print-fields {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.8fr);
      gap: 6px;
      button {
        padding: 6px 8px;
        height: clamp(68px, 32cqh, 80px);
        font-size: 18px;
        span:first-child {
          font-size: 14px;
          white-space: normal;
          overflow-wrap: anywhere;
          line-height: 16px;
        }
      }
    }
    [role='status'] {
      font-size: 14px;
    }
  }
}
</style>
