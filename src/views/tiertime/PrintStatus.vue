<template>
  <section
    class="tt-status"
    :class="{ warningState: warning, task: printActive }"
  >
    <button
      v-if="printActive"
      type="button"
      class="task-body"
      :aria-label="taskAlert ? labels.viewDetails : words.fullName"
      @click="$emit(taskAlert ? 'details' : 'filename')"
    >
      <span class="task-title">
        <screen-icon :src="jobIcon" />
        <span class="job-heading"
          ><strong
            role="status"
            :class="{ 'task-alert': taskAlert }"
            >{{
              taskAlert ||
              (pendingFile ? words.preparing : printerPaused ? words.paused : words.printing)
            }}</strong
          >
          <small v-if="printerPaused && !landscape">{{ words.checkResume }}</small></span
        >
        <img
          class="thumbnail"
          :src="thumbnail || illustration"
          alt=""
        />
      </span>
      <span
        class="filename"
        :title="filename"
        >{{ filename || '—' }}</span
      >
      <span class="task-progress">
        <strong class="percent">{{ Math.round(readout.progress) }}%</strong>
        <span
          v-if="!landscape"
          class="time-left"
          ><small>{{ printerPaused ? words.beforePause : words.remaining }}</small
          >{{ readout.remaining }}</span
        >
      </span>
      <progress
        :value="readout.progress"
        max="100"
        :class="{ paused: printerPaused }"
      />
      <span
        v-if="landscape"
        class="metrics"
        ><span>{{ words.remaining }} {{ readout.remaining }} · {{ readout.layerText }}</span
        ><span>{{ readout.elapsed }} · {{ readout.used }}</span></span
      >
      <span
        v-else
        class="metrics"
        ><span>{{ readout.elapsed }}</span
        ><span>{{ readout.layerText }} · {{ readout.used }}</span></span
      >
      <span
        v-if="taskAlert"
        class="task-details"
        >{{ labels.tapDetails }}</span
      >
    </button>
    <div
      v-else
      class="idle-summary"
    >
      <div class="summary">
        <span
          v-if="!landscape && available"
          class="badge"
          >{{ warning ? labels.attention : labels.readyPrint }}</span
        >
        <h2 role="status">{{
          landscape && (temperatureAlert || startNotice) ? temperatureAlert || startNotice : title
        }}</h2>
        <div
          class="message"
          :title="message || filename"
        >
          {{ message || filename || (available ? labels.startHint : labels.waiting) }}
        </div>
        <button
          v-if="warning"
          type="button"
          class="details"
          @click="$emit('details')"
        >
          {{ landscape ? labels.tapDetails : labels.viewDetails + ' ›' }}
        </button>
      </div>
      <img
        v-if="!landscape && available"
        class="preview"
        :src="illustration"
        alt=""
      />
    </div>
    <button
      v-if="printActive && landscape && message"
      type="button"
      class="tt-job-notice"
      :class="{ 'start-notice': !!startNotice }"
      :title="message"
      @click="$emit(temperatureAlert || startNotice ? 'details' : feedFault ? 'fault' : 'log')"
    >
      <span>ⓘ {{ words.info }} · {{ message }}</span>
    </button>
  </section>
</template>
<script lang="ts">
import { Component, Mixins, Prop, Watch } from 'vue-property-decorator'
import FilesMixin from '@/mixins/files'
import StateMixin from '@/mixins/state'
import job from './icons/home-print.svg'
import { screenLabels } from './labels'
import printer from './printer.svg'
import { printLabels } from './printParameters'
import ScreenIcon from './ScreenIcon.vue'
import { taskClock, remainingClock } from './taskClock'
import upht300 from './UPHT-300.svg'
import upht1000 from './UPHT-1000.svg'

@Component({ components: { ScreenIcon } })
export default class PrintStatus extends Mixins(StateMixin, FilesMixin) {
  @Prop({ type: Boolean, required: true })
  readonly available!: boolean
  @Prop(Boolean) readonly active!: boolean

  @Prop({ type: String, required: true })
  readonly temperatureAlert!: string
  @Prop({ type: String, default: '' }) readonly startNotice!: string
  @Prop({ type: String, default: '' }) readonly pendingFile!: string
  @Prop({ type: String, default: '' }) readonly feedFault!: string

  @Prop({ type: Boolean, required: true })
  readonly printActive!: boolean

  @Prop({ type: Boolean, required: true }) readonly landscape!: boolean

  @Prop({ type: String, default: '' }) readonly latest!: string
  readonly jobIcon = job

  @Prop({ type: Number })
  readonly model?: number

  get labels() {
    return screenLabels(this.$i18n.locale)
  }
  get stats() {
    return this.$typedState.printer.printer.print_stats
  }

  get taskAlert() {
    return this.landscape
      ? this.temperatureAlert ||
          this.startNotice ||
          (this.feedFault ? this.words.feedAttention : '')
      : ''
  }
  get warning() {
    return (
      !this.available ||
      !!this.startNotice ||
      !!this.feedFault ||
      !!this.temperatureAlert ||
      this.stats?.state === 'error'
    )
  }

  get title() {
    if (!this.available) {
      return this.$typedState.socket.stalled ? this.labels.stale : this.labels.check
    }
    if (this.printerPaused) return this.labels.paused
    if (this.printActive) return this.labels.printing
    const state = this.stats?.state
    if (state === 'error') return this.words.lastFailed
    if (state === 'complete' || state === 'cancelled') {
      return this.labels[state]
    }
    if (this.printerState === 'busy' || this.printerState === 'loading') {
      return this.labels[this.printerState]
    }
    return this.warning ? this.words.standby : this.labels.idle
  }

  get message() {
    if (!this.available) return this.klippyReady ? '' : this.klippyStateMessage
    if (this.startNotice && !this.temperatureAlert) return this.startNotice
    if (this.stats?.state === 'error') return this.stats.message
    if (this.temperatureAlert) {
      return this.landscape && !this.printActive ? this.labels.printBlocked : this.temperatureAlert
    }
    if (this.feedFault) return this.words.feedAttention
    return (
      (this.printActive && this.latest) || this.$typedState.printer.printer.display_status?.message
    )
  }

  get filename() {
    if (this.pendingFile) return this.pendingFile
    return this.available && this.stats?.state !== 'standby' ? this.stats?.filename : undefined
  }

  get illustration() {
    if (this.model === 5002) return upht300
    if (this.model === 5003) return upht1000
    return printer
  }

  get thumbnail() {
    if (this.pendingFile) return
    const file = this.$typedGetters['printer/getPrinterFile']
    if (this.filename && file?.thumbnails) {
      return this.getThumbUrl(file, 'gcodes', file.path, true, file.modified)
    }
  }

  get words() {
    return printLabels(this.$i18n.locale)
  }
  // Unsubscribe the covered card from progress and layer updates. Returning
  // from the editor reads one fresh snapshot without remounting the card.
  readout = { layerText: '', elapsed: '', used: '', remaining: '', progress: 0 }
  get metrics() {
    if (!this.printActive || !this.active) return
    return {
      progress: this.progress,
      layerText: this.layerText,
      elapsed: this.elapsed,
      remaining: this.remaining,
      used: this.used
    }
  }
  @Watch('metrics', { immediate: true })
  refresh(metrics?: typeof this.readout) {
    if (metrics) Object.assign(this.readout, metrics)
  }
  get layerText() {
    if (this.pendingFile) return '— / —'
    const info = this.stats?.info
    if (info && (info.total_layer ?? 0) > 0 && info.current_layer != null) {
      return info.current_layer + ' / ' + info.total_layer
    }
    const count = this.$typedGetters['printer/getPrintLayers']
    const layer = this.$typedGetters['printer/getPrintLayer']
    return (layer ?? '—') + ' / ' + (count || '—')
  }
  get elapsed() {
    return this.words.elapsed.replace(
      '%1',
      taskClock(this.pendingFile ? 0 : this.stats?.total_duration)
    )
  }
  get progress() {
    if (this.pendingFile) return 0
    const amount = this.$typedState.printer.printer.virtual_sdcard?.progress
    return typeof amount === 'number' && Number.isFinite(amount)
      ? Math.min(100, Math.max(0, amount * 100))
      : 0
  }
  get remaining() {
    if (this.pendingFile) return this.words.calculating
    const file = this.$typedGetters['printer/getPrinterFile']
    return remainingClock(file?.estimated_time, this.progress) ?? this.words.calculating
  }
  get used() {
    if (this.pendingFile) return '—'
    const mm = this.stats?.filament_used
    return mm != null && Number.isFinite(mm) ? (mm / 1000).toFixed(1) + ' m' : '—'
  }
}
</script>

<style scoped lang="scss">
.tt-status {
  grid-area: status;
  min-width: 0;
  padding: 14px;
  border: 1px solid var(--line);
  background: var(--panel);
  border-radius: 12px;
  overflow: auto;
  scrollbar-width: thin;
  color: var(--text);
  h2 {
    font-size: 23px;
    line-height: 1.3;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  &.warningState h2 {
    color: var(--amber);
  }
}
.idle-summary {
  display: flex;
  gap: 12px;
}
.summary {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
}
.message,
.tt-job-notice {
  line-height: 1.45;
  font-size: 16px;
  color: var(--muted);
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.details {
  color: var(--blue);
  font-size: 14px;
  text-align: left;
  text-decoration: none;
}
.badge {
  padding: 8px 12px;
  border-radius: 20px;
  background: var(--ok-bg, #163e32);
  color: var(--green);
  font-size: 16px;
}
.tt-job-notice {
  color: var(--text);
  background: var(--selected);
}
.warningState .badge,
.warningState .tt-job-notice {
  color: var(--amber);
  background: var(--warn-bg, #463821);
}
.preview {
  width: 128px;
  height: 128px;
  object-fit: contain;
}
.task {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
  padding: 13px;
  .task-body {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    text-align: left;
    min-height: fit-content;
  }
  .task-title {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    height: 80px;
    flex: none;
  }
  .job-heading {
    min-width: 0;
    flex: 1;
    font-size: 23px;
  }
  .task-alert {
    display: -webkit-box;
    font-size: 17px;
    line-height: 1.45;
    max-height: 75px;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
    color: var(--amber);
  }
  .task-details {
    font-size: 15px;
    color: var(--blue);
  }
  .job-heading small {
    display: block;
    color: var(--amber);
    font-size: 14px;
  }
  .tt-symbol {
    height: 28px;
    width: 28px;
  }
  .thumbnail {
    width: 80px;
    height: 80px;
    object-fit: contain;
  }
  .filename {
    font-size: 17px;
    white-space: nowrap;
    text-overflow: ellipsis;
    overflow: hidden;
    flex: none;
    width: 100%;
    line-height: 28px;
  }
  .task-progress {
    height: 38px;
    flex: none;
    width: 100%;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .time-left {
    font-size: 20px;
    text-align: right;
    line-height: 1.35;
    max-width: 62%;
  }
  .time-left small {
    display: block;
    color: var(--muted);
    font-size: 14px;
  }
  .percent {
    line-height: 1;
    font-size: 32px;
    font-weight: 400;
  }
  progress {
    width: 100%;
    height: 6px;
    flex: none;
    border: 0;
    overflow: hidden;
    appearance: none;
    background: var(--raised);
    color: var(--blue);
    &.paused {
      color: var(--amber);
    }
    &::-webkit-progress-bar {
      background: var(--raised);
    }
    &::-webkit-progress-value {
      background: currentColor;
    }
    &::-moz-progress-bar {
      background: currentColor;
    }
  }
  .metrics {
    display: flex;
    width: 100%;
    flex-direction: column;
    gap: 6px;
    color: var(--muted);
    font-size: 15px;
  }
  .tt-job-notice {
    &.start-notice {
      color: var(--text);
    }
    &.start-notice span {
      font-size: 16px;
      white-space: normal;
      line-height: 1.3;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
    }
    margin-top: auto;
    min-height: 64px;
    text-align: center;
    padding: 10px;
    border-radius: 12px;
    font-size: clamp(14px, 1.96cqw, 20px);
    span {
      display: block;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
}
.tt-portrait .task {
  height: 254px;
  flex: none;
  background: var(--surface);
  border-radius: 16px;
  padding: 13px;
  .task-title {
    height: 92px;
  }
  .thumbnail {
    height: 92px;
    width: min(33%, 92px);
  }
  .job-heading {
    font-size: clamp(20px, 4.67cqw, 28px);
  }
  .filename {
    font-weight: 700;
    font-size: clamp(16px, 3.34cqw, 20px);
  }
  .task-progress {
    height: 48px;
  }
  .percent {
    font-size: clamp(32px, 8cqw, 48px);
  }
  progress {
    height: 8px;
    border-radius: 4px;
  }
  .metrics {
    flex-direction: row;
    justify-content: space-between;
    font-size: clamp(12px, 2.34cqw, 14px);
  }
}
.tt-portrait {
  .tt-status:not(.task) {
    background: transparent;
    border: none;
    padding: 0;
  }
  .tt-status:not(.task).warningState {
    overflow: visible;
    padding-top: clamp(0px, calc(12vh - 106px), 18px);
  }
  .idle-summary {
    min-height: 184px;
    align-items: center;
    justify-content: space-between;
  }
  .summary {
    gap: 10px;
  }
  .summary h2 {
    font-size: 32px;
    color: var(--text);
  }
  .details {
    font-size: 16px;
  }
  .message {
    font-size: 20px;
  }
}
@container (max-height:540px) {
  .tt-landscape .task {
    gap: 6px;
    padding: 12px;
    .thumbnail {
      width: 56px;
      height: 56px;
    }
    .percent {
      font-size: 34px;
    }
  }
}
@container (max-width:519px) {
  .preview {
    display: none;
  }
  .tt-portrait .idle-summary {
    min-height: 118px;
  }
  .tt-portrait .summary {
    gap: 6px;
  }
  .tt-portrait .summary h2 {
    font-size: 25px;
  }
  .tt-portrait .message {
    font-size: 16px;
  }
  .badge {
    font-size: 14px;
    padding: 6px 10px;
  }
  .task .thumbnail {
    width: 55px;
    height: 55px;
  }
  .task .metrics {
    font-size: 14px;
  }
}
@media (max-height: 598px) and (orientation: landscape) {
  .tt-phone.tt-landscape .tt-status {
    padding: 6px;
    h2,
    .job-heading {
      font-size: 17px;
      overflow-wrap: anywhere;
    }
    .message,
    .metrics {
      font-size: 13px;
    }
    .task-body,
    .task-title,
    .summary {
      gap: 4px;
    }
    .task-title {
      height: auto;
      min-height: 22px;
    }
    .tt-symbol {
      width: 22px;
      height: 22px;
    }
    .thumbnail {
      width: 36px;
      height: 36px;
    }
    .filename {
      font-size: 14px;
      line-height: 18px;
    }
    .task-progress {
      height: 26px;
    }
    .percent {
      font-size: 24px;
    }
  }
}
@container (max-width:640px) {
  .tt-phone.tt-landscape .tt-status .thumbnail {
    display: none;
  }
}
</style>
