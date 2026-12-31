<template>
  <section
    class="tt-status"
    :class="{ warningState: warning, task: printActive }"
  >
    <template v-if="printActive">
      <div class="task-title">
        <screen-icon :src="jobIcon" />
        <h2 role="status">{{ title }}</h2>
        <img
          class="thumbnail"
          :src="thumbnail || illustration"
          alt=""
        />
      </div>
      <div
        class="filename"
        :title="filename"
        >{{ filename || '—' }}</div
      >
      <strong class="percent">{{ Math.round(progress) }}%</strong>
      <progress
        :value="progress"
        max="100"
        :class="{ paused: printerPaused }"
      />
      <div class="metrics">
        <span>{{ labels.remaining }} {{ remaining }}</span>
        <span v-if="layers > 0">{{ labels.layers }} {{ layer }} / {{ layers }}</span>
        <span
          >{{ labels.elapsed }} {{ $filters.formatCounterSeconds(estimates.printDuration) }}</span
        >
        <span>{{ used }}</span>
      </div>
    </template>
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
        <h2 role="status">{{ landscape && temperatureAlert ? temperatureAlert : title }}</h2>
        <div
          class="message"
          :title="message || filename"
        >
          {{ message || filename || (available ? labels.startHint : labels.waiting) }}
        </div>
        <button
          v-if="temperatureAlert && available"
          type="button"
          class="details"
          @click="$emit('details')"
        >
          {{ landscape ? labels.tapDetails : labels.viewDetails + ' ›' }}
        </button>
        <router-link
          v-else-if="warning"
          class="details"
          :to="{ name: 'console' }"
          >{{ labels.console }} ›</router-link
        >
      </div>
      <img
        v-if="!landscape && available"
        class="preview"
        :src="illustration"
        alt=""
      />
    </div>
    <button
      v-if="printActive && message"
      type="button"
      class="tt-job-notice"
      :title="message"
      @click="temperatureAlert ? $emit('details') : $emit('log')"
    >
      {{ message }}
    </button>
  </section>
</template>

<script lang="ts">
import { Component, Mixins, Prop } from 'vue-property-decorator'
import FilesMixin from '@/mixins/files'
import StateMixin from '@/mixins/state'
import job from './icons/home-print.svg'
import { screenLabels } from './labels'
import printer from './printer.svg'
import ScreenIcon from './ScreenIcon.vue'
import upht300 from './UPHT-300.svg'
import upht1000 from './UPHT-1000.svg'

@Component({ components: { ScreenIcon } })
export default class PrintStatus extends Mixins(StateMixin, FilesMixin) {
  @Prop({ type: Boolean, required: true })
  readonly available!: boolean

  @Prop({ type: String, required: true })
  readonly temperatureAlert!: string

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

  get warning() {
    return !this.available || !!this.temperatureAlert || this.stats?.state === 'error'
  }

  get title() {
    if (!this.available) {
      return this.$typedState.socket.stalled ? this.labels.stale : this.labels.check
    }
    if (this.printerPaused) return this.labels.paused
    if (this.printActive) return this.labels.printing
    const state = this.stats?.state
    if (state === 'complete' || state === 'cancelled' || state === 'error') {
      return this.labels[state]
    }
    if (this.printerState === 'busy' || this.printerState === 'loading') {
      return this.labels[this.printerState]
    }
    return this.labels.idle
  }

  get message() {
    if (!this.available) return this.klippyReady ? '' : this.klippyStateMessage
    if (this.stats?.state === 'error') return this.stats.message
    if (this.temperatureAlert) {
      return this.landscape && !this.printActive ? this.labels.printBlocked : this.temperatureAlert
    }
    return (
      (this.printActive && this.latest) || this.$typedState.printer.printer.display_status?.message
    )
  }

  get filename() {
    return this.available && this.stats?.state !== 'standby' ? this.stats?.filename : undefined
  }

  get illustration() {
    if (this.model === 5002) return upht300
    if (this.model === 5003) return upht1000
    return printer
  }

  get thumbnail() {
    const file = this.$typedGetters['printer/getPrinterFile']
    if (this.filename && file?.thumbnails) {
      return this.getThumbUrl(file, 'gcodes', file.path, true, file.modified)
    }
  }

  get estimates() {
    return this.$typedGetters['printer/getTimeEstimates']
  }
  get layers() {
    return this.$typedGetters['printer/getPrintLayers']
  }
  get layer() {
    return this.$typedGetters['printer/getPrintLayer']
  }
  get progress() {
    if (this.stats?.state === 'complete') return 100
    return Math.min(100, Math.max(0, this.estimates.progress || 0))
  }

  get remaining() {
    const seconds = Math.round((this.estimates.eta - Date.now()) / 1000)
    return seconds > 0 ? this.$filters.formatCounterSeconds(seconds) : '—'
  }

  get used() {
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
  .task-title {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  h2 {
    flex: 1;
    min-width: 0;
  }
  .tt-symbol {
    height: 28px;
    width: 28px;
  }
  .thumbnail {
    width: 84px;
    height: 84px;
    object-fit: contain;
  }
  .filename {
    font-size: 17px;
    white-space: nowrap;
    text-overflow: ellipsis;
    overflow: hidden;
    flex-shrink: 0;
  }
  .percent {
    font-size: 40px;
    font-weight: 500;
  }
  progress {
    width: 100%;
    height: 8px;
    min-height: 8px;
    border: none;
    border-radius: 8px;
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
    display: grid;
    grid-template-columns: auto auto;
    gap: 6px 10px;
    color: var(--muted);
    font-size: 15px;
  }
  .tt-job-notice {
    margin-top: auto;
    min-height: 48px;
    text-align: left;
    padding: 10px;
    border-radius: 10px;
  }
}
.tt-portrait {
  .tt-status:not(.task) {
    background: transparent;
    border: none;
    padding: 0;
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
</style>
