<template>
  <section
    class="file-details"
    :class="{ 'detail-wide': wide }"
    :aria-label="labels.details"
  >
    <header>
      <div><span>{{ labels.title }} / {{ folder }}</span><h2>{{ labels.details }}</h2></div>
      <button
        type="button"
        class="file-back"
        @click="$emit('close', copied)"
        >{{ labels.back }}</button
      >
    </header>
    <div
      ref="scroll"
      class="detail-scroll"
    >
      <div
        v-if="wide"
        class="detail-name"
        >{{ entry.name }}</div
      >
      <div
        v-else
        class="detail-hero"
      >
        <div class="detail-image">
          <img
            v-if="entry.thumb && !broken"
            :src="entry.thumb"
            alt=""
            @error="broken = true"
          />
          <screen-icon
            v-else
            :src="icon"
          />
        </div>
        <div class="detail-identity">
          <span>{{ labels.origin.replace('%1', folder) }}</span>
          <strong>{{ entry.name }}</strong>
          <div>{{ entry.path }}</div>
        </div>
      </div>
      <div class="detail-grid">
        <div
          v-for="field in fields"
          :key="field[0]"
          ><span>{{ field[0] }}</span><div>{{ field[1] }}</div></div
        >
      </div>
      <div
        v-if="!wide"
        class="detail-notice"
        :class="{ 'file-warning': !canPrint }"
        >{{ !canPrint ? labels.locked : source === 1 ? labels.copyInfo : labels.verify }}</div
      >
    </div>
    <div
      v-if="wide && !canPrint"
      class="file-warning"
      >{{ labels.wideLocked }}</div
    >
    <footer>
      <button
        type="button"
        class="file-remove"
        :disabled="!canRemove || busy"
        @click="ask('remove')"
        >{{ labels.remove }}</button
      >
      <button
        type="button"
        class="file-start"
        :disabled="!canPrint || busy"
        @click="source === 1 ? copy() : ask('print')"
        >{{ source === 1 ? labels.copy : labels.start }}</button
      >
    </footer>
    <panel-action-dialog
      v-if="prompt"
      :key="prompt.title"
      :wide="wide"
      :title="prompt.title"
      :message="prompt.message"
      :cancel="prompt.cancel"
      :accept="prompt.accept"
      :danger="prompt.action === 'remove'"
      :busy="busy"
      :disabled="!!prompt.action && !permitted"
      @close="close"
      @accept="confirm"
    />
  </section>
</template>
<script lang="ts">
import { Component, Prop, Vue, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import { fileLabels, type describeFile, type PrintFile } from './fileBrowser'
import { copiedFile, copyName, printable, sameFile } from './fileOperations'
import icon from './icons/file_black.svg'
import PanelActionDialog from './PanelActionDialog.vue'
import ScreenIcon from './ScreenIcon.vue'
import { readOnly as fileOptions } from './settingsAccess'

type Operation = 'print' | 'remove'
interface Prompt {
  title: string
  message: string
  cancel?: string
  accept?: string
  action?: Operation
  file?: PrintFile
}

@Component({ components: { PanelActionDialog, ScreenIcon } })
export default class FileDetails extends Vue {
  @Prop({ type: Object, required: true }) readonly entry!: ReturnType<typeof describeFile> & {
    thumb: string
    file: PrintFile
  }
  @Prop({ type: Number, required: true }) readonly source!: number
  @Prop({ type: String, required: true }) readonly session!: string
  @Prop(Boolean) readonly wide!: boolean
  @Prop(Boolean) readonly permitted!: boolean
  readonly icon = icon
  broken = false
  busy = false
  copied = false
  prompt: Prompt | null = null
  private revision = 0

  get labels() {
    return fileLabels(this.$i18n.locale)
  }
  get folder() {
    return [this.labels.local, this.labels.usb, this.labels.history][this.source]
  }
  get canPrint() {
    return this.permitted && printable(this.entry.path)
  }
  get canRemove() {
    return this.permitted && this.entry.file.permissions === 'rw'
  }
  get fields() {
    const l = this.labels
    const f = this.entry
    const size = [l.size, f.size]
    const modified = [l.modified, f.modified]
    const material = [l.material, f.material]
    return this.wide
      ? [
          [l.wideDuration, f.duration],
          [l.wideWeight, f.weight],
          [l.height, f.layer],
          material,
          size,
          modified
        ]
      : [
          [l.layersField, f.layer + ' / ' + f.layers],
          [l.duration, f.duration],
          material,
          [l.weight, f.weight],
          size,
          modified
        ]
  }
  beforeDestroy() {
    this.revision++
  }
  @Watch('session')
  invalidate() {
    this.revision++
    this.busy = false
    this.copied = false
    this.prompt = null
    const scroll = this.$refs.scroll as HTMLElement | undefined
    if (scroll) scroll.scrollTop = 0
  }
  close() {
    if (this.busy) return
    this.prompt = null
    if (this.copied) this.$emit('close', true)
  }
  ask(action: Operation, file = this.entry.file) {
    if (!this.session || this.busy || !(action === 'print' ? this.canPrint : this.canRemove)) return
    const l = this.labels
    this.prompt =
      action === 'print'
        ? {
            title: l.askPrint,
            message: (this.copied ? l.copied : l.askPath) + file.path,
            cancel: l.back,
            accept: l.confirmPrint,
            action,
            file
          }
        : {
            title: l.askRemove,
            message: file.path + '\n\n' + l.cannotUndo,
            cancel: l.keep,
            accept: l.confirmRemove,
            action,
            file
          }
  }
  failure(title: string, message: string) {
    this.busy = false
    this.prompt = { title, message, accept: this.labels.ok }
  }
  async copy() {
    if (!this.session || this.busy || !this.canPrint || this.source !== 1) return
    const revision = ++this.revision
    const file = this.entry.file
    const l = this.labels
    this.busy = true
    this.prompt = { title: l.copying, message: file.path + '\n' + l.waitForCopy }
    try {
      const list = await SocketActions.serverFilesList('gcodes', fileOptions)
      if (revision !== this.revision) return
      const name = copyName(file, list)
      if (!name || !this.permitted || document.hidden) {
        const exists = list.some(item => item.path.toLowerCase() === this.entry.name.toLowerCase())
        const message = exists
          ? this.$i18n.locale.startsWith('zh')
            ? '本地已有同名文件，未覆盖。'
            : 'A file with this name already exists. No copy was made.'
          : l.checkStorage
        this.failure(l.copyFailed, file.path + '\n\n' + message)
        return
      }
      const result = await SocketActions.serverFilesCopy(
        'gcodes/' + file.path,
        'gcodes/' + name,
        fileOptions
      )
      if (revision !== this.revision) return
      this.copied = true
      const current = await SocketActions.serverFilesList('gcodes', fileOptions)
      if (revision !== this.revision) return
      const target = copiedFile(name, file.size, result, current)
      if (!target) {
        this.failure(l.uncertainCopy, l.checkLocal)
        return
      }
      if (!this.canPrint || document.hidden) {
        this.failure(l.noPrint, l.busy)
        return
      }
      this.busy = false
      this.ask('print', target)
    } catch {
      if (revision === this.revision) {
        this.failure(
          this.copied ? l.uncertainCopy : l.copyFailed,
          this.copied ? l.checkLocal : l.checkStorage
        )
      }
    }
  }
  async confirm() {
    if (!this.session || this.busy) return
    const { action, file } = this.prompt ?? {}
    if (!action || !file) {
      this.close()
      return
    }
    const remove = action === 'remove'
    if (!this.permitted || document.hidden) return
    this.busy = true
    const revision = ++this.revision
    const l = this.labels
    if (remove) this.prompt = { title: l.deleting, message: file.path }
    try {
      // A mobile client can replace the file while the confirmation is open.
      const list = await SocketActions.serverFilesList('gcodes', fileOptions)
      if (revision !== this.revision) return
      if (!this.permitted || document.hidden || !sameFile(file, list, remove)) {
        this.failure(remove ? l.deleteFailed : l.noPrint, file.path + '\n\n' + l.checkResult)
        return
      }
      if (remove) {
        const result = await SocketActions.serverFilesDeleteFile('gcodes/' + file.path, fileOptions)
        if (revision !== this.revision) return
        if (
          result?.action !== 'delete_file' ||
          result.item?.root !== 'gcodes' ||
          result.item.path !== file.path
        ) {
          this.failure(l.uncertainDeletion, l.checkResult)
          return
        }
        this.$emit('close', true)
      } else if (printable(file.path)) {
        // The dashboard owns the request until actual print_stats feedback arrives.
        this.busy = false
        this.$emit('submit-print', file.path)
      }
    } catch {
      if (revision === this.revision) {
        this.failure(
          remove ? l.uncertainDeletion : l.noPrint,
          remove ? l.checkResult : l.checkPrinter
        )
      }
    }
  }
}
</script>
<style scoped lang="scss" src="./fileDetails.scss"></style>
