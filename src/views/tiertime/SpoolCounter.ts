import type { CreateElement } from 'vue'
import { Component, Watch } from 'vue-property-decorator'
import ControlMixin from './ControlMixin'
import { numberValue, toolKey } from './controls'
import { bufferRows, readNote } from './feeds'
import { recordedUse, usageStep } from './spoolUsage'

// Only present during a job. Observe the existing, coalesced print_stats
// stream separately so material accounting never rerenders the page.
@Component
export default class SpoolCounter extends ControlMixin {
  private reading?: {
    source: string
    key: string
    raw: string
    checkpoint: number
    diameter: number
  }

  render(h: CreateElement) {
    return h()
  }

  get source() {
    const stats = this.machine.print_stats
    const tool = this.activeTool
    if (
      !this.live ||
      !stats?.filename ||
      this.machine.toolhead?.extruder !== toolKey(tool) ||
      !this.tools.includes(tool) ||
      (this.materials.supported && !this.materials.ready)
    ) {
      return ''
    }
    const slot = this.activeSlot(tool)
    if (slot === undefined) return ''
    const row = this.buffered ? bufferRows(this.machine).find(r => r.tool === tool) : undefined
    if (this.buffered && (!row || !row.powered || (!row.manual && !row.active))) return ''
    return JSON.stringify([
      this.noteNamespace,
      stats.filename,
      tool,
      slot,
      row?.key,
      row?.active,
      row?.filamentMode
    ])
  }
  @Watch('source', { immediate: true })
  begin(source: string) {
    this.reading = undefined
    if (!source) return
    const slot = this.activeSlot(this.activeTool)
    const checkpoint = numberValue(this.machine.print_stats?.filament_used)
    if (slot == null || checkpoint == null || checkpoint < 0) return
    try {
      let key = this.noteNamespace + slot
      if (localStorage.getItem(key) == null) key = this.legacyNoteNamespace + slot
      const raw = localStorage.getItem(key)
      if (!raw || readNote(raw).weight == null) return
      const diameter = numberValue(this.toolConfig(this.activeTool).filament_diameter) ?? 1.75
      this.reading = { source, key, raw, checkpoint, diameter }
    } catch {
      // Storage may be unavailable. Keep the printer and its UI independent.
    }
  }

  @Watch('machine.print_stats.filament_used')
  account() {
    const active = this.reading
    if (!active || active.source !== this.source) return
    const stats = this.machine.print_stats
    const used = numberValue(stats?.filament_used)
    if (used == null || used < 0) return
    const finished = stats?.state === 'complete' || stats?.state === 'cancelled'
    const { checkpoint, length } = usageStep(active.checkpoint, used, finished)
    active.checkpoint = checkpoint
    if (!length) return
    try {
      // Stop tracking if another tab corrected or already counted this record.
      if (localStorage.getItem(active.key) !== active.raw) {
        this.reading = undefined
        return
      }
      const next = recordedUse(active.raw, length, active.diameter)
      if (!next) return
      localStorage.setItem(active.key, next)
      active.raw = next
      this.$emit('updated')
    } catch {
      this.reading = undefined
    }
  }
  beforeDestroy() {
    const state = this.machine.print_stats?.state
    if (state === 'complete' || state === 'cancelled') this.account()
  }
}
