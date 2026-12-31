<template>
  <section class="settings-scroll pref-capture">
    <div class="cam-grid">
      <div>
        <settings-row
          :heading="status.active ? words.activeCam : words.camera"
          :detail="status.active ? status.name : selected?.name || words.noSelection"
          :disabled="status.active || !choices.length"
          @click="picker = true"
        />
        <div class="cam-preview">
          <img
            v-if="url"
            :src="url"
            :alt="selected?.name || words.camera"
          />
          <span v-else>{{ previewText }}</span>
        </div>
      </div>
      <div>
        <settings-row
          :heading="words.interval"
          :detail="fmt(words.seconds, interval)"
          :disabled="status.active"
          @click="edit = 'interval'"
        />
        <settings-row
          :heading="words.duration"
          :detail="durationLabel"
          :disabled="status.active"
          @click="edit = 'duration'"
        />
        <button
          class="tall"
          :class="status.active ? 'danger' : 'pref-primary'"
          type="button"
          :disabled="!status.active && (!ready || !connection)"
          @click="status.active ? $emit('stop') : arm()"
        >
          {{ status.active ? words.stop : words.start }}
        </button>
      </div>
    </div>
    <p
      v-if="status.message"
      role="status"
      >{{ words[status.message] }}</p
    >
    <p v-if="status.planned">{{ fmt(words.saved, status.saved, status.planned, status.missed) }}</p>
    <p
      v-if="status.required"
      class="pref-muted"
      >{{
        fmt(words.estimated, quota(status.bytes), quota(status.required), quota(status.free))
      }}</p
    >
    <p class="pref-muted">{{ fmt(words.folder, status.folder || 'gcodes/screenshots') }}</p>

    <number-pad
      v-if="edit"
      :key="edit"
      :title="words[edit]"
      :min="1"
      :max="edit === 'interval' ? 3600 : 10080"
      :wide="wide"
      :capture="edit"
      :initial="edit === 'interval' ? interval : duration"
      @apply="time"
      @close="edit = null"
    />
    <panel-choice
      v-if="picker"
      :title="words.cameraSelect"
      :cancel="words.cancel"
      :wide="wide"
      :options="names"
      :selected="selected ? choices.indexOf(selected) : -1"
      large
      @close="picker = false"
      @choose="choose"
    />
    <panel-dialog
      v-if="confirm"
      :title="words.start"
      variant="operation"
      :message="words.startHint"
      :accept="words.start"
      :cancel="words.cancel"
      :disabled="!ready || !connection || status.active"
      @accept="begin"
      @close="confirm = ''"
    />
  </section>
</template>
<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import NumberPad from './NumberPad.vue'
import PanelChoice from './PanelChoice.vue'
import PanelDialog from './PanelDialog.vue'
import SettingsAccess from './settingsAccess'
import { cameras, readFrame, type Capture } from './settingsCamera'
import { substitute } from './settingsLabels'
import SettingsRow from './SettingsRow.vue'

@Component({ components: { PanelChoice, PanelDialog, NumberPad, SettingsRow } })
export default class SettingsCamera extends SettingsAccess {
  @Prop(Boolean) readonly wide!: boolean
  @Prop({ type: Object, required: true }) readonly status!: Capture['state']
  @Prop({ type: Number, required: true }) readonly interval!: number
  @Prop({ type: Number, required: true }) readonly duration!: number
  readonly fmt = substitute
  picker = false
  edit: 'interval' | 'duration' | null = null
  @Prop({ type: String, default: '' }) readonly preferred!: string
  confirm = ''
  url = ''
  failed = false
  pageVisible = !document.hidden
  private request?: AbortController
  private timer?: ReturnType<typeof setTimeout>

  loading = false
  private generation = 0

  @Watch('connection', { immediate: true })
  async list() {
    const request = ++this.generation
    this.picker = false
    this.edit = null
    this.confirm = ''
    this.loading = !!this.connection && !this.$typedState.webcams.webcams.length
    if (!this.loading) return
    try {
      await SocketActions.serverWebcamsList({ suppressError: true })
    } catch {
      // Older firmware may expose only the local Crowsnest endpoint.
    } finally {
      if (this.generation === request) this.loading = false
    }
  }
  get choices() {
    const projector = this.$typedState.server.system_info?.service_state?.crowsnest
    const service = projector?.active_state
    if (!this.connection || this.loading) return []
    const base = new URL(this.apiUrl || '/', location.href)
    return cameras(this.$typedGetters['webcams/getWebcams'], base.href, service)
  }
  get names() {
    return this.choices.map(c => c.name)
  }
  @Watch('choices')
  closePicker() {
    this.picker = false
  }
  choose(index: number) {
    const camera = this.choices[index]
    if (this.picker && this.pageVisible && this.connection && !this.status.active && camera) {
      this.$emit('select', camera.url)
    }
    this.picker = false
  }
  get selected() {
    return this.choices.find(c => c.url === this.preferred) || this.choices[0]
  }
  get visibleSource() {
    return this.pageVisible && !this.edit && !this.picker && !this.status.active && this.connection
      ? this.selected?.url
      : undefined
  }
  get previewText() {
    if (this.status.active) return this.words.paused
    if (this.loading) return this.words.connecting
    if (!this.visibleSource) return this.words.noCameraAvailable
    return this.failed ? this.words.previewUnavailable : this.words.connecting
  }
  get durationLabel() {
    const hours = Math.floor(this.duration / 60)
    const minutes = this.duration % 60
    return [
      hours ? substitute(this.words.hours, hours) : '',
      minutes ? substitute(this.words.minutes, minutes) : ''
    ]
      .filter(Boolean)
      .join(' ')
  }
  get ready() {
    return !!this.visibleSource && !this.failed && !!this.url && !this.status.active
  }
  quota(bytes: number) {
    return (bytes / 1048576).toFixed(1) + ' MiB'
  }
  time(value: number) {
    if (this.edit && !this.status.active) this.$emit('time', this.edit, value)
    this.edit = null
  }
  arm() {
    if (this.ready && this.selected) this.confirm = this.selected.url
  }
  begin() {
    const before = this.confirm
    this.confirm = ''
    if (this.ready && this.selected && this.selected.url === before) {
      this.$emit('start', this.selected)
    }
  }
  mounted() {
    document.addEventListener('visibilitychange', this.visibility)
    this.restart()
  }
  beforeDestroy() {
    this.generation++
    document.removeEventListener('visibilitychange', this.visibility)
    this.release()
  }
  visibility() {
    this.pageVisible = !document.hidden
    if (!this.pageVisible) this.picker = false
  }
  release() {
    clearTimeout(this.timer)
    this.request?.abort()
    this.request = undefined
    if (this.url) URL.revokeObjectURL(this.url)
    this.url = ''
    this.failed = false
    this.confirm = ''
  }
  @Watch('visibleSource')
  restart() {
    this.release()
    if (this.visibleSource) this.timer = setTimeout(() => this.preview(), 180)
  }
  async preview() {
    const source = this.visibleSource
    if (!source) return
    const request = new AbortController()
    this.request = request
    try {
      const frame = await readFrame(source, request.signal)
      if (request.signal.aborted || source !== this.visibleSource) return
      const old = this.url
      this.url = URL.createObjectURL(frame.blob)
      if (old) URL.revokeObjectURL(old)
      this.failed = false
    } catch {
      if (request.signal.aborted) return
      this.failed = true
      if (this.url) URL.revokeObjectURL(this.url)
      this.url = ''
    } finally {
      if (request === this.request && source === this.visibleSource) {
        this.timer = setTimeout(() => this.preview(), this.failed ? 5000 : 1500)
      }
    }
  }
}
</script>
