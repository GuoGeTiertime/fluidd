<template>
  <panel-choice
    v-if="!busy && !failed"
    :wide="wide"
    :options="choices"
    :cancel="labels.cancel"
    :title="title"
    :message="reason"
    @close="$emit('close')"
    @choose="choose"
  />
  <panel-action-dialog
    v-else
    :busy="busy"
    :title="labels.archive.replace('%1', job.file)"
    :message="busy ? labels.pending : fileWords.checkResult"
    :cancel="busy ? '' : labels.ok"
    :wide="wide"
    @close="$emit('close')"
  />
</template>
<script lang="ts">
import { Component, Prop, Vue } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import { record } from './controls'
import { fileLabels, type PrintFile } from './fileBrowser'
import PanelActionDialog from './PanelActionDialog.vue'
import PanelChoice from './PanelChoice.vue'
import { printLabels } from './printParameters'
import { archivePath, archiveSource, type JobState } from './printResult'
import { readOnly as manualResponse } from './settingsAccess'

@Component({ components: { PanelChoice, PanelActionDialog } })
export default class PrintResult extends Vue {
  @Prop({ required: true }) readonly job!: JobState
  @Prop({ required: true }) readonly current!: JobState | null
  @Prop(Boolean) readonly wide!: boolean
  @Prop(Boolean) readonly idle!: boolean
  busy = false
  failed = false
  private closed = false
  private original?: Promise<PrintFile | undefined>

  get labels() {
    return printLabels(this.$i18n.locale)
  }
  get fileWords() {
    return fileLabels(this.$i18n.locale)
  }
  get title() {
    return this.job.state === 'complete' ? this.labels.completed : this.labels.failedPrint
  }
  get reason() {
    const value = record(this.$typedState.printer.printer.print_stats).cancel_flag
    return this.job.state === 'cancelled' && typeof value === 'string' ? value : ''
  }
  get choices() {
    const l = this.labels
    return [l.success, l.jam, l.adhesion, l.shift, l.warp, l.runout, l.other]
  }
  mounted() {
    if (!archiveSource(this.job)) return
    // Never take the first snapshot *after* confirming. A name may now belong to another upload.
    this.original = SocketActions.serverFilesList('gcodes', manualResponse)
      .then(list => list.find(f => f.path === this.job.file))
      .catch(() => undefined)
  }
  beforeDestroy() {
    this.closed = true
  }
  valid() {
    return (
      !this.closed &&
      !document.hidden &&
      this.current?.id === this.job.id &&
      this.current.state === this.job.state
    )
  }
  async choose(index: number) {
    if (!this.valid() || this.busy || !this.choices[index]) return
    this.busy = true
    // Keep the result in the local Fluidd console. Never submit print data to a third party.
    this.$typedDispatch('console/onAddConsoleEntry', {
      type: 'response',
      message: this.labels.result.replace('%1', this.choices[index])
    })
    if (index !== 0 || !archiveSource(this.job)) {
      this.$emit('close')
      return
    }
    try {
      const original = await this.original
      if (!original || !this.idle || !this.valid()) throw Error()
      const root = await SocketActions.serverFilesGetDirectory('gcodes', manualResponse)
      const history = root.dirs.find(d => d.dirname.toLowerCase() === 'history')
      if (
        !this.valid() ||
        !this.idle ||
        root.root_info?.permissions !== 'rw' ||
        (history && (history.dirname !== 'History' || history.permissions !== 'rw'))
      ) {
        throw Error()
      }
      if (!history) {
        const files = await SocketActions.serverFilesList('gcodes', manualResponse)
        if (!this.valid() || !this.idle || !archivePath(original, files)) throw Error()
        const created = await SocketActions.serverFilesPostDirectory(
          'gcodes/History',
          manualResponse
        )
        if (
          !this.valid() ||
          !this.idle ||
          created?.action !== 'create_dir' ||
          created.item?.root !== 'gcodes' ||
          created.item.path !== 'History'
        ) {
          throw Error()
        }
      }
      const list = await SocketActions.serverFilesList('gcodes', manualResponse)
      const name = archivePath(original, list)
      if (!name || !this.idle || !this.valid()) throw Error()
      const moved = await SocketActions.serverFilesMove(
        'gcodes/' + original.path,
        'gcodes/' + name,
        manualResponse
      )
      if (
        moved?.action !== 'move_file' ||
        moved.item?.root !== 'gcodes' ||
        moved.item.path !== name
      ) {
        throw Error()
      }
      this.$emit('close')
    } catch {
      this.failed = true
      this.busy = false
    }
  }
}
</script>
