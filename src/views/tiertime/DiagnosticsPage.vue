<template>
  <feed-sensors
    v-if="overview && !details"
    :buffers="buffers"
    :lights="lights"
    :active="active"
    @scope="$emit('scope', $event)"
    @details="showDetails"
  />
  <div
    v-else
    class="stack"
  >
    <div
      v-if="overview"
      class="row-line"
    >
      <h3>{{ ui.opticalSettings }}</h3>
      <button
        type="button"
        :disabled="pending"
        @click="closeDetails"
        >{{ ui.overview }}</button
      >
    </div>
    <div
      v-if="readings.length"
      class="wide-keys"
    >
      <div
        v-for="item in readings"
        :key="item.key"
        class="sensor panel-box stack"
      >
        <small>{{ item.label }}</small><strong>{{ item.value }}</strong>
      </div>
    </div>
    <div
      v-if="feeders.length"
      class="grid-pair stack-mobile"
    >
      <div
        v-for="feeder in feeders"
        :key="feeder.key"
        class="panel-box"
      >
        <div class="row-line"
          ><h3>{{ ui.feeder }} · {{ feeder.name }}</h3
          ><small :class="{ good: feeder.enabled }">{{
            feeder.enabled ? ui.enabled : ui.disabled
          }}</small></div
        >
        <div
          v-for="line in feeder.lines"
          :key="line[0]"
          class="data-line"
          >{{ line[0] }}<strong>{{ line[1] }}</strong></div
        >
      </div>
    </div>
    <div
      v-if="buffers.length"
      class="grid-pair stack-mobile"
    >
      <div
        v-for="buffer in buffers"
        :key="buffer.key"
        class="panel-box"
      >
        <h3>{{ buffer.name }} → T{{ buffer.tool }}</h3>
        <div class="data-line">{{ ui.active }}<strong>{{ buffer.active || '—' }}</strong></div>
        <div class="data-line"
          >{{ ui.state
          }}<strong>{{
            buffer.error ||
            (buffer.jam
              ? ui.jam
              : buffer.runout
                ? ui.empty
                : buffer.low
                  ? ui.low
                  : buffer.full
                    ? ui.full
                    : feedStatus(buffer.mode)) ||
            '—'
          }}</strong></div
        >
        <div
          v-for="route in buffer.channels"
          :key="route.name"
          class="data-line"
          >{{ route.name
          }}<strong>{{ feedStatus(route.state) }} · {{ mm(route.length) }}</strong></div
        >
      </div>
    </div>
    <div
      v-if="lights.length"
      class="grid-pair stack-mobile"
    >
      <optical-card
        v-for="light in lights"
        :key="light.name"
        :name="light.name"
        :reading="light.reading"
        :editable="light.editable"
        @edit="editLight"
        @visibility="trackLight"
      />
    </div>
    <panel-dialog
      v-if="currentLight && !editingThreshold && !confirmingLight"
      :title="ui.threshold + ' · ' + currentLight"
      :message="ui.opticsHint"
      :accept="ui.save"
      :cancel="ui.cancel"
      :disabled="!lightScript"
      @close="closeLight"
      @accept="saveLight"
    >
      <div class="optical-fields">
        <button
          v-for="key in fields"
          :key="key"
          type="button"
          :disabled="lightChanged"
          @click="editingThreshold = key"
        >
          <span>{{ ui[key] }}</span><strong>{{ thresholds[key] }}</strong>
        </button>
        <span
          v-if="lightChanged || !lightScript"
          class="warn"
          role="alert"
          >{{ lightChanged ? ui.thresholdChanged : ui.thresholdOrder }}</span
        >
      </div>
    </panel-dialog>
    <number-pad
      v-if="editingThreshold"
      :title="ui[editingThreshold]"
      :min="editingThreshold === 'jump_threshold' ? 0.01 : 0"
      :max="999999.9"
      :initial="Number(thresholds[editingThreshold])"
      :decimals="editingThreshold === 'jump_threshold' ? 2 : 1"
      :unit="editingThreshold === 'jump_threshold' ? '' : 'lx'"
      @close="editingThreshold = null"
      @apply="applyThreshold"
    />
    <span
      v-if="!lights.length && !readings.length && !feeders.length && !buffers.length"
      class="notice"
      >{{ ui.noData }}</span
    >
  </div>
</template>
<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import ControlMixin from './ControlMixin'
import { identifier, numberValue } from './controls'
import { bufferRows } from './feeds'
import FeedSensors from './FeedSensors.vue'
import NumberPad from './NumberPad.vue'
import OpticalCard from './OpticalCard.vue'
import PanelDialog from './PanelDialog.vue'
import { panelSession } from './panelSession'

const fields = ['lux_present', 'lux_runout', 'jump_threshold'] as const

@Component({ components: { FeedSensors, NumberPad, PanelDialog, OpticalCard } })
export default class DiagnosticsPage extends ControlMixin {
  @Prop({ type: Boolean, default: true }) readonly active!: boolean
  @Watch('active')
  resetPanel() {
    if (this.active) return
    clearTimeout(this.lightTimer)
    this.visibleLights.clear()
    this.closeLight()
    this.details = false
  }
  get overview() {
    return !!(
      this.buffers.length ||
      this.lights.length ||
      (this.readings.length && !this.feeders.length)
    )
  }
  showDetails() {
    this.details = true
    this.$emit('scope', 'filament')
  }
  details = false
  private readonly visibleLights = new Set<string>()
  private lightTimer?: ReturnType<typeof setTimeout>
  trackLight(name: string, visible: boolean) {
    if (!this.active || !panelSession.active) return
    if (visible) this.visibleLights.add(name)
    else this.visibleLights.delete(name)
    clearTimeout(this.lightTimer)
    this.lightTimer = setTimeout(() => {
      if (this.active && (this.details || !this.buffers.length)) {
        const lights = this.lights
          .filter(item => this.visibleLights.has(item.name))
          .map(item => item.name)
        const current = panelSession.status.lightScope
        if (
          current
            ? current.length === lights.length && lights.every((v, i) => v === current[i])
            : lights.length === this.lights.length
        ) {
          return
        }
        panelSession.show({ lights })
      }
    }, 240)
  }
  beforeDestroy() {
    clearTimeout(this.lightTimer)
  }
  closeDetails() {
    clearTimeout(this.lightTimer)
    this.visibleLights.clear()
    this.$emit('scope', { lights: [], readingsOnly: true })
    this.closeLight()
    this.details = false
  }
  readonly fields = fields
  currentLight = ''
  confirmingLight = false
  private originalThresholds = ''
  editingThreshold: (typeof fields)[number] | null = null
  thresholds = { lux_present: '', lux_runout: '', jump_threshold: '' }

  asState(value: unknown, positive = this.ui.trigger, negative = this.ui.open) {
    if (value === 1 || value === true || value === 'PRESSED' || value === 'TRIGGERED') {
      return positive
    }
    if (value === 0 || value === false || value === 'RELEASED' || value === 'open') return negative
    return '—'
  }
  mm(value: unknown) {
    const distance = numberValue(value)
    return distance != null ? distance.toFixed(1) + ' mm' : '—'
  }
  get readings() {
    return this.$typedGetters['printer/getRunoutSensors'].map(sensor => ({
      key: sensor.name,
      label: sensor.prettyName,
      value:
        sensor.enabled === false
          ? this.ui.disabled
          : this.asState(sensor.filament_detected, this.ui.detected, this.ui.empty)
    }))
  }
  get sensorChannels() {
    return panelSession.active ? panelSession.status.channels : this.machine
  }
  get feeders() {
    return Object.entries(this.sensorChannels).flatMap(([key, value]) => {
      if (!key.startsWith('feeder ') || !value) return []
      return [
        {
          key,
          name: key.slice(7),
          enabled: !!value.enable,
          lines: [
            [this.ui.state, this.asState(value.inited, this.ui.initialized, this.ui.uninitialized)],
            [this.ui.inlet, this.asState(value.fila_state, this.ui.detected, this.ui.empty)],
            [this.ui.switch, this.asState(value.switch_state)],
            [this.ui.runoutPosition, this.mm(value.runout_pos)],
            [this.ui.currentLength, this.mm(value.cur_feed_len)],
            [this.ui.totalLength, this.mm(value.total_feed_len)]
          ]
        }
      ]
    })
  }
  get buffers() {
    return bufferRows(this.machine)
  }
  get lights() {
    return Object.entries(this.sensorChannels).flatMap(([key, value]) => {
      if (!key.startsWith('filament_light_sensor ') || !value) return []
      const name = key.slice('filament_light_sensor '.length)
      const linked = this.buffers.find(row => row.name === value.filabuffer)
      const stopped =
        value.filabuffer == null || (linked && linked.mode === 'disabled' && !linked.busy)
      const editable =
        !!stopped &&
        this.idle &&
        identifier(name) &&
        this.supports('SET_AFS_LIGHT_THRESHOLD') &&
        fields.every(field => numberValue(value[field]) !== undefined)
      return [
        {
          name,
          editable,
          get value() {
            return numberValue(value.lux) ?? '—'
          },
          get min() {
            return numberValue(value.lux_min) ?? '—'
          },
          get max() {
            return numberValue(value.lux_max) ?? '—'
          },
          reading: value
        }
      ]
    })
  }
  editLight(name: string) {
    const item = this.lights.find(light => light.name === name)
    if (!item?.editable) return
    this.currentLight = name
    for (const field of fields) this.thresholds[field] = String(item.reading[field])
    this.originalThresholds = JSON.stringify(fields.map(field => item.reading[field]))
  }
  get lightChanged() {
    const item = this.lights.find(light => light.name === this.currentLight)
    return (
      !item?.editable ||
      this.originalThresholds !== JSON.stringify(fields.map(field => item.reading[field]))
    )
  }
  @Watch('lightChanged')
  cancelChanged(changed: boolean) {
    if (changed && this.confirmingLight) this.cancelConfirmation()
  }
  closeLight() {
    this.cancelConfirmation()
    this.currentLight = ''
    this.editingThreshold = null
    this.originalThresholds = ''
  }
  @Watch('live')
  @Watch('printerKey')
  @Watch('printing')
  resetOptics() {
    if (this.currentLight) this.closeLight()
  }
  applyThreshold(value: number) {
    if (this.editingThreshold && !this.lightChanged) {
      this.thresholds[this.editingThreshold] = String(value)
    }
    this.editingThreshold = null
  }
  get lightScript() {
    if (this.lightChanged) return
    const light = this.lights.find(item => item.name === this.currentLight)
    if (!light?.editable) return
    const [present, runout, jump] = fields.map(field => numberValue(this.thresholds[field]))
    if (
      present == null ||
      runout == null ||
      jump == null ||
      present < 0 ||
      present >= runout ||
      runout > 999999.9 ||
      jump < 0.01 ||
      jump > 999999.9 ||
      Number(present.toFixed(1)) >= Number(runout.toFixed(1))
    ) {
      return
    }
    return (
      'SET_AFS_LIGHT_THRESHOLD SENSOR=' +
      light.name +
      ' LUX_PRESENT=' +
      present.toFixed(1) +
      ' LUX_RUNOUT=' +
      runout.toFixed(1) +
      ' JUMP_THRESHOLD=' +
      jump.toFixed(2)
    )
  }
  async saveLight() {
    const values = fields.map(key => this.ui[key] + ' ' + this.thresholds[key]).join(' · ')
    if (this.confirmingLight || !this.lightScript) return
    this.confirmingLight = true
    const sent = await this.runChecked(
      () => this.lightScript,
      this.calibrationPrompt(
        this.ui.threshold + ' · ' + this.currentLight,
        values + '\n' + this.ui.safetyConfirm,
        this.ui.save
      )
    )
    this.confirmingLight = false
    if (sent) this.closeLight()
  }
}
</script>
<style scoped lang="scss">
.optical-fields {
  display: grid;
  gap: 12px;
  button {
    justify-content: space-between;
    font-size: 18px;
    transition: none;
  }
  strong {
    color: var(--blue);
  }
}
.sensor {
  gap: 6px;
  overflow-wrap: anywhere;
}
.sensor strong {
  font-size: 21px;
}
</style>
