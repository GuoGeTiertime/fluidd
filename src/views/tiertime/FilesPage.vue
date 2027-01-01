<template>
  <section
    class="tt-files"
    :class="{ 'files-wide': wide }"
    :aria-label="labels.title"
  >
    <header
      :inert="covered ? '' : null"
      :aria-hidden="covered"
    >
      <div><h2>{{ labels.title }}</h2><span v-if="!wide">{{ labels.subtitle }}</span></div>
      <button
        v-if="wide"
        type="button"
        class="receive"
        :disabled="!writable"
        @click="port = true"
        >{{ labels.wideReceive }}</button
      >
      <button
        type="button"
        class="refresh"
        :disabled="loading || !connection"
        @click="reload()"
        >{{ labels.refresh }}</button
      >
    </header>
    <div class="file-body">
      <div
        :inert="covered ? '' : null"
        :aria-hidden="covered"
        class="sources"
      >
        <button
          v-for="(name, index) in [labels.local, labels.usb, labels.history]"
          :key="index"
          :aria-pressed="source === index"
          type="button"
          @click="select(index, 0)"
          >{{ name }}</button
        >
        <span v-if="wide">{{ labels.wideCount.replace('%1', String(files.length)) }}</span>
      </div>
      <div
        v-if="!wide"
        :inert="covered ? '' : null"
        :aria-hidden="covered"
        class="file-tools"
      >
        <span
          >{{ files.length }}{{ labels.count
          }}<template v-if="!writable"><br />{{ labels.browse }}</template></span
        >
        <button
          class="receive"
          type="button"
          :disabled="!writable"
          @click="port = true"
          >{{ labels.receive }}</button
        >
      </div>
      <div class="file-columns">
        <div
          :inert="covered ? '' : null"
          :aria-hidden="covered"
          class="file-left"
        >
          <div
            ref="rows"
            class="file-rows"
            :aria-busy="loading"
          >
            <div
              v-if="loading || failed || !rows.length"
              class="file-status"
              role="status"
            >
              <div :class="{ warning: failed }">{{
                loading ? labels.reading : failed ? labels.error : labels.empty
              }}</div>
              <span v-if="loading || (!failed && source === 1)">{{
                loading ? labels.waiting : labels.hint
              }}</span>
              <button
                v-if="!wide && !loading"
                type="button"
                :disabled="!connection"
                @click="reload()"
                >{{ labels.retry }}</button
              >
            </div>
            <template v-else>
              <button
                v-for="row in rows"
                :key="row.path"
                type="button"
                class="file-row"
                :aria-pressed="wide && selected === row.path"
                @click="inspect(row.path)"
              >
                <span
                  v-if="!wide"
                  class="file-icon"
                >
                  <img
                    v-if="row.thumb"
                    :src="row.thumb"
                    alt=""
                    @error="row.thumb = ''"
                  />
                  <screen-icon
                    v-else
                    :src="fileIcon"
                  />
                </span>
                <span class="file-description"
                  ><strong>{{ row.name }}</strong><small>{{ row.summary }}</small></span
                >
                <span
                  v-if="!wide"
                  class="file-next"
                  >›</span
                >
              </button>
            </template>
          </div>
          <footer>
            <button
              type="button"
              class="file-previous"
              :disabled="loading || failed || page === 0"
              @click="select(source, page - 1)"
              >{{ wide ? labels.widePrevious : labels.previous }}</button
            >
            <span
              >{{ wide || pages ? page + 1 : 0 }} / {{ wide ? Math.max(1, pages) : pages }}</span
            >
            <button
              type="button"
              class="file-forward"
              :disabled="loading || failed || page + 1 >= pages"
              @click="select(source, page + 1)"
              >{{ wide ? labels.wideNext : labels.next }}</button
            >
          </footer>
        </div>
        <file-details
          v-if="detail"
          :key="detail.path"
          :class="{ 'detail-stowed': !selected }"
          :inert="selected ? null : ''"
          :aria-hidden="!selected"
          :entry="detail"
          :wide="wide"
          :source="source"
          :permitted="writable"
          :session="selected ? session : ''"
          @close="leaveDetails"
          @submit-print="$emit('submit-print', $event)"
        />
        <aside
          v-else-if="wide"
          class="file-preview"
          ><h3>{{ labels.details }}</h3><div>{{ labels.pick }}</div></aside
        >
      </div>
    </div>
    <panel-choice
      v-if="port"
      :title="labels.port"
      :wide="wide"
      :message="labels.pickAction"
      :options="[labels.calibrate, labels.receiveFile]"
      :cancel="labels.cancel"
      @choose="explainPort"
      @close="closePort"
    />
    <panel-action-dialog
      v-if="portAction !== null"
      :wide="wide"
      :title="labels.unavailable"
      :message="portHint"
      :accept="labels.ok"
      @close="closePort"
      @accept="closePort"
    />
  </section>
</template>

<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import {
  bySource,
  describeFile,
  fileLabels,
  fileThumb,
  pageSize,
  type FileMeta,
  type PrintFile
} from './fileBrowser'
import FileDetails from './FileDetails.vue'
import fileIcon from './icons/file_black.svg'
import PanelActionDialog from './PanelActionDialog.vue'
import PanelChoice from './PanelChoice.vue'
import { isPanel } from './panelSession'
import ScreenIcon from './ScreenIcon.vue'
import SettingsAccess, { readOnly } from './settingsAccess'

@Component({ components: { FileDetails, PanelActionDialog, PanelChoice, ScreenIcon } })
export default class FilesPage extends SettingsAccess {
  @Prop(Boolean) readonly active!: boolean
  @Prop(Boolean) readonly wide!: boolean
  @Prop(Boolean) readonly launchPending!: boolean
  get writable() {
    // The cached pane is inert. Changing its controls on every exit forces
    // WebKit to rasterize the hidden file list again.
    return this.visible && !this.launchPending && this.canChange
  }
  readonly fileIcon = fileIcon
  folders = bySource([])
  source = 0
  page = 0
  loading = true
  failed = false
  visible = !document.hidden
  selected = ''
  port = false
  portAction: number | null = null
  get portHint() {
    const action = this.portAction === 0 ? this.labels.calibrate : this.labels.receiveFile
    const explanation = this.$i18n.locale.startsWith('zh')
      ? '网页未连接 USB 串口接收程序。请在 ScreenQML 中使用此功能。U 盘文件可在「U盘」中浏览。'
      : 'The web panel has no USB serial receiver. Use ScreenQML for this operation. Open the USB tab to browse a flash drive.'
    return action + '\n' + explanation
  }
  explainPort(index: number) {
    this.port = false
    this.portAction = index
  }
  closePort() {
    this.port = false
    this.portAction = null
    if (this.dirty) this.reload()
  }
  rows: (ReturnType<typeof describeFile> & { thumb: string; file: PrintFile })[] = []
  private revision = 0
  private loadRevision = 0
  private listSession = ''
  private metadataTimer = 0
  private refresh = 0
  private unsubscribe?: () => void

  get labels() {
    return fileLabels(this.$i18n.locale)
  }
  get session() {
    return this.active && this.visible ? this.connection : ''
  }
  get files() {
    return this.folders[this.source]
  }
  get pages() {
    return Math.ceil(this.files.length / pageSize)
  }
  // Keep the last portrait preview for at most one quick return. The list
  // retains its scroll position under the opaque preview. A closed preview
  // has no session, pending action or input focus.
  private preview = ''
  private previewTimer = 0
  get covered() {
    return !this.wide && !!this.selected
  }
  inspect(path = '') {
    window.clearTimeout(this.previewTimer)
    this.preview = ''
    this.selected = path
  }
  leaveDetails(refresh: boolean) {
    const reuse = !this.wide && !refresh && !this.dirty && isPanel(this.$route.query.panel)
    if (reuse) {
      this.preview = this.selected
      this.previewTimer = window.setTimeout(() => {
        this.preview = ''
      }, 650)
    }
    this.selected = ''
    if (refresh || this.dirty) this.reload()
  }
  private dirty = false
  get inspecting() {
    return !!this.selected || this.port || this.portAction !== null
  }
  get detail() {
    const path = this.selected || (!this.wide && this.preview)
    return path && this.rows.find(row => row.path === path)
  }

  mounted() {
    document.addEventListener('visibilitychange', this.visibility)
    this.reconnect()
  }
  beforeDestroy() {
    document.removeEventListener('visibilitychange', this.visibility)
    this.cancel()
  }
  visibility() {
    this.visible = !document.hidden
  }
  cancel() {
    this.revision++
    this.loadRevision++
    this.inspect()
    this.unsubscribe?.()
    this.unsubscribe = undefined
    window.clearTimeout(this.metadataTimer)
    window.clearTimeout(this.refresh)
  }

  @Watch('session')
  reconnect() {
    this.cancel()
    this.port = false
    this.portAction = null
    // Reuse only the first page on the same connection. Leaving invalidates
    // pending reads. Every file action still verifies the live directory.
    const reuse =
      this.visible &&
      !!this.listSession &&
      this.listSession === this.connection &&
      !this.dirty &&
      !this.failed &&
      !this.loading &&
      !this.source &&
      !this.page &&
      !!this.rows.length
    if (!reuse) {
      this.listSession = ''
      this.folders = bySource([])
      this.rows = []
      this.loading = true
      this.source = this.page = 0
    }
    if (!this.session) return
    this.unsubscribe = this.$store.subscribeAction(({ type, payload }) => {
      if (type !== 'socket/notifyFilelistChanged' || payload?.item?.root !== 'gcodes') return
      if (this.inspecting) {
        this.dirty = true
        return
      }
      window.clearTimeout(this.refresh)
      this.refresh = window.setTimeout(() => {
        if (this.inspecting) this.dirty = true
        else this.reload()
      }, 220)
    })
    this.refresh = window.setTimeout(() => this.reload(reuse), reuse ? 550 : 90)
  }

  async reload(revalidate = false) {
    if (!this.session) return
    if (revalidate && this.inspecting) {
      this.dirty = true
      return
    }
    window.clearTimeout(this.refresh)
    const request = ++this.loadRevision
    const session = this.session
    this.revision++
    window.clearTimeout(this.metadataTimer)
    this.dirty = false
    this.loading = !revalidate
    this.failed = false
    this.inspect()
    const accept = () => {
      if (request !== this.loadRevision || session !== this.session) return false
      if (this.inspecting) {
        this.dirty = true
        return false
      }
      return true
    }
    try {
      const list = await SocketActions.serverFilesList('gcodes', readOnly)
      if (!accept()) return
      this.listSession = session
      this.folders = bySource(list)
      this.loading = false
      this.select(this.source, Math.min(this.page, Math.max(0, this.pages - 1)), revalidate)
    } catch {
      if (!accept()) return
      this.listSession = ''
      this.loading = false
      this.failed = true
      this.rows = []
      this.folders = bySource([])
    }
  }

  @Watch('labels')
  relabel() {
    this.select(this.source, this.page)
  }

  select(source: number, page: number, reuse = false) {
    this.source = source
    this.page = page
    this.inspect()
    if (!this.session || this.loading || this.failed) return
    if (this.dirty) {
      this.reload()
      return
    }
    const revision = ++this.revision
    window.clearTimeout(this.metadataTimer)
    const offset = page * pageSize
    const files = this.files.slice(offset, offset + pageSize)
    this.rows = files.map((file, i) => {
      const row = reuse && this.rows[i]
      if (
        row &&
        row.path === file.path &&
        row.file.size === file.size &&
        row.file.modified === file.modified &&
        row.file.permissions === file.permissions
      ) {
        return row
      }
      return { ...describeFile(file, {}, this.labels), file, thumb: '' }
    })
    const list = this.$refs.rows as HTMLElement | undefined
    if (list) list.scrollTop = 0
    // Coalesce fast page changes. Never ask Moonraker for the following pages.
    this.metadataTimer = window.setTimeout(() => {
      files.forEach((file, index) => {
        this.readRow(file, index, revision)
      })
    }, 110)
  }

  async readRow(file: PrintFile, index: number, revision: number) {
    const session = this.session
    const current = () => revision === this.revision && !!session && session === this.session
    if (!current()) return
    try {
      const meta: FileMeta = await SocketActions.serverFilesMetadata(file.path, readOnly)
      if (!current()) return
      const row = this.rows[index]
      Object.assign(row, describeFile(file, meta, this.labels))
      const thumb = fileThumb(meta)
      if (!thumb || this.wide) return
      const folder = ('gcodes/' + file.path).split('/').slice(0, -1).join('/')
      const url = await this.createFileUrlWithToken(thumb, folder, file.modified)
      if (current()) row.thumb = url
    } catch {
      // Fresh uploads can still be waiting for the slicer metadata scan.
    }
  }
}
</script>

<style scoped lang="scss" src="./files.scss"></style>
