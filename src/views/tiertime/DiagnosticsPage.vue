<template>
  <feed-sensors
    v-if="overview"
    :buffers="buffers"
    :lights="lights"
    :active="active"
    @scope="$emit('scope', $event)"
  />
  <div
    v-else
    class="stack"
  >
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
    <span
      v-if="!lights.length && !readings.length && !feeders.length && !buffers.length"
      class="notice"
      >{{ ui.noData }}</span
    >
  </div>
</template>
<script lang="ts">
import { Component, Prop } from 'vue-property-decorator'
import ControlMixin from './ControlMixin'
import { numberValue } from './controls'
import { bufferRows } from './feeds'
import FeedSensors from './FeedSensors.vue'
import { panelSession } from './panelSession'

@Component({ components: { FeedSensors } })
export default class DiagnosticsPage extends ControlMixin {
  @Prop({ type: Boolean, default: true }) readonly active!: boolean
  get overview() {
    return !!(
      this.buffers.length ||
      this.lights.length ||
      (this.readings.length && !this.feeders.length)
    )
  }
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
    if (!this.active) return []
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
    if (!this.active) return []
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
    if (!this.active) return []
    const prefix = 'filament_light_sensor '
    return Object.entries(this.sensorChannels).flatMap(([key, reading]) =>
      key.startsWith(prefix) && reading ? [{ name: key.slice(prefix.length), reading }] : []
    )
  }
}
</script>
<style scoped lang="scss">
.sensor {
  gap: 6px;
  overflow-wrap: anywhere;
}
.sensor strong {
  font-size: 21px;
}
</style>
