<template>
  <calibration-frame
    class="xyz-page"
    :title="words.title"
    :subtitle="message"
    @back="$emit('back')"
  >
    <div class="xyz-body">
      <div class="xyz-tabs">
        <button
          v-for="name in tabs"
          :key="name"
          type="button"
          :data-xyz="name"
          :aria-pressed="tab === name"
          :disabled="busy || (name !== 'camera' && name !== 'jog')"
          @click="tab = name"
          >{{ words[name] }}</button
        >
      </div>
      <xyz-camera
        v-if="tab === 'camera' && camera"
        :key="camera.path"
        :url="active ? camera.url : ''"
        :label="cameraLabel"
        :count="cameras.length"
        :status="summary"
        :locked="busy"
        :zoom="zoom"
        :guides="guides"
        :tip="tip"
        @zoom="zoom = $event"
        @step="stepCamera"
        @unavailable="tip = null"
      />
      <xyz-jog
        v-else-if="tab === 'jog'"
        :step="step"
        :enabled="operable"
        @step="step = $event"
        @edit="editStep = true"
        @moving="tip = null"
      />
    </div>
    <template
      v-if="editStep"
      #keypad
    >
      <calibration-pad
        :title="words.step"
        :initial="step"
        :min="0.01"
        :max="50"
        unit="mm"
        decimal
        @apply="changeStep"
        @close="editStep = false"
      />
    </template>
    <template
      v-if="tab === 'camera'"
      #actions
    >
      <button
        class="xyz-action"
        type="button"
        :disabled="!canDetect"
        @click="detect"
        >{{ words.once }}</button
      >
    </template>
  </calibration-frame>
</template>

<script lang="ts">
import { Component, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import CalibrationFrame from './CalibrationFrame.vue'
import CalibrationPad from './CalibrationPad.vue'
import ControlMixin from './ControlMixin'
import { record } from './controls'
import { panelSession } from './panelSession'
import { languageId } from './settingsLabels'
import {
  cameraList,
  detectCommand,
  readDetection,
  type Algorithm,
  type Detection
} from './xyzCamera'
import XyzCamera from './XyzCamera.vue'
import { xyzHomed } from './xyzJog'
import XyzJog from './XyzJog.vue'
import locales from './xyzLocales.json'

const tabs = ['camera', 'jog', 'calibrate', 'more', 'reports'] as const
type Tab = (typeof tabs)[number]
const quiet = { suppressError: true }

@Component({ components: { CalibrationFrame, CalibrationPad, XyzCamera, XyzJog } })
export default class XyzPage extends ControlMixin {
  readonly tabs = tabs
  tab: Tab = 'camera'
  cameraIndex = 0
  step = 1
  editStep = false
  zoom = 1
  guides = true
  algorithm: Algorithm = 'r16'
  tip: Detection | null = null
  busy = false
  message = ''
  visible = !document.hidden
  private epoch = 0
  get words() {
    return locales[languageId(this.$i18n.locale)]
  }
  get active() {
    return this.visible && this.live && !this.singleTool && this.tools.length > 1
  }
  get cameras() {
    return cameraList(this.$typedState.config.apiUrl, this.$typedState.webcams.webcams)
  }
  get camera() {
    return this.cameras[this.cameraIndex] ?? this.cameras[0]
  }
  get cameraLabel() {
    const cam = this.camera
    if (!cam) return this.words.noCamera
    return cam.name + ' (' + (this.cameras.indexOf(cam) + 1) + '/' + this.cameras.length + ')'
  }
  get homed() {
    return xyzHomed(this.machine.toolhead)
  }
  changeStep(value: number) {
    if (
      this.editStep &&
      this.operable &&
      this.homed &&
      Number.isFinite(value) &&
      value >= 0.01 &&
      value <= 50
    ) {
      this.step = Math.round(value * 100) / 100
    }
    this.editStep = false
  }
  @Watch('operable')
  closeJogInput(allowed: boolean) {
    if (!allowed) this.editStep = false
  }
  get operable() {
    return (
      this.active &&
      this.idle &&
      !this.busy &&
      panelSession.status.ready &&
      !this.machine.virtual_sdcard?.is_active
    )
  }
  get canDetect() {
    return (
      this.operable &&
      this.homed &&
      this.tab === 'camera' &&
      !!this.camera &&
      this.supports('XYZCAL_DETECT')
    )
  }
  get summary() {
    const r = this.tip
    const status = this.busy ? this.words.busy : r?.ok ? 'OK' : '—'
    const values = [
      status,
      (r?.confidence ?? 0).toFixed(2),
      r?.ok ? ' r=' + Math.round(r.radius) : '',
      r?.ok ? ' cx=' + Math.round(r.x) + ' cy=' + Math.round(r.y) : '',
      ' 50.0px/mm',
      ' klip'
    ]
    return this.words.confidence.replace(/%([1-6])/g, (_, i: string) => values[Number(i) - 1])
  }
  get viewKey() {
    return [
      this.active,
      this.camera?.path,
      this.printerKey,
      this.$typedState.socket.connectionId
    ].join('|')
  }
  @Watch('viewKey')
  discard() {
    this.editStep = false
    this.epoch++
    this.tip = null
    this.message = ''
    this.busy = false
  }
  get tipPosition() {
    return this.tip ? this.machine.gcode_move?.gcode_position?.slice(0, 3).join() : ''
  }
  @Watch('tipPosition')
  clearAfterMovement(now: string, last: string) {
    if (last && last !== now) this.tip = null
  }
  mounted() {
    document.addEventListener('visibilitychange', this.visibility)
    if (this.active && !this.$typedState.webcams.webcams.length) {
      SocketActions.serverWebcamsList(quiet).catch(() => {})
    }
  }
  beforeDestroy() {
    document.removeEventListener('visibilitychange', this.visibility)
    this.epoch++
  }
  visibility() {
    this.visible = !document.hidden
  }
  stepCamera(delta: number) {
    if (this.busy || !this.cameras.length) return
    this.cameraIndex =
      (this.cameras.indexOf(this.camera) + delta + this.cameras.length) % this.cameras.length
  }
  async readDetector() {
    const { status } = await SocketActions.printerObjectsQuery({ xyzcal_detect: null }, quiet)
    return record(record(status).xyzcal_detect)
  }
  async detect() {
    if (!this.canDetect) return
    const command = detectCommand(this.camera.path, this.algorithm)
    if (!command) return
    const epoch = ++this.epoch
    const position = this.machine.gcode_move?.gcode_position?.slice(0, 3).join()
    const key = this.viewKey
    this.message = ''
    this.tip = null
    this.busy = true
    try {
      const before = await this.readDetector()
      if (epoch !== this.epoch || key !== this.viewKey) return
      const seq = Number(before.detect_seq)
      if (
        before.api_ready !== true ||
        before.busy !== false ||
        !Number.isSafeInteger(seq) ||
        seq < 0 ||
        !this.idle ||
        !this.homed ||
        !this.active ||
        !panelSession.status.ready ||
        this.machine.virtual_sdcard?.is_active
      ) {
        throw Error()
      }
      await SocketActions.printerGcodeScript(command, { ...quiet, wait: 'tiertimeControl' })
      if (epoch !== this.epoch || key !== this.viewKey) return
      const result = readDetection(await this.readDetector(), seq)
      if (epoch !== this.epoch || key !== this.viewKey) return
      if (
        !result ||
        !this.idle ||
        !this.homed ||
        position !== this.machine.gcode_move?.gcode_position?.slice(0, 3).join()
      ) {
        throw Error()
      }
      this.tip = result
      if (!result.ok) this.message = this.words.failed
    } catch {
      if (epoch === this.epoch) this.message = this.words.failed
    } finally {
      if (epoch === this.epoch) this.busy = false
    }
  }
}
</script>

<style lang="scss" scoped>
.xyz-page {
  .xyz-body {
    height: 100%;
    min-height: 270px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .xyz-tabs {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    flex: none;
    > button {
      min-width: 0;
      height: 64px;
      font-size: 16px;
      border: none;
      border-radius: 0;
      padding: 2px;
      color: var(--muted);
      background: transparent;
      white-space: normal;
      line-height: 1.2;
      overflow-wrap: anywhere;
      &[aria-pressed='true'] {
        color: var(--blue);
        box-shadow: inset 0 -3px var(--blue);
      }
    }
  }
  button.xyz-action {
    width: min(440px, 100%);
  }
}
.tt-portrait .xyz-page button.xyz-action {
  width: 100%;
}
@container (max-height:470px) or (max-width:500px) {
  .xyz-page {
    .xyz-body {
      gap: 8px;
      min-height: 235px;
    }
    .xyz-tabs > button {
      height: 50px;
      font-size: clamp(11px, 3cqw, 15px);
    }
  }
}
</style>
