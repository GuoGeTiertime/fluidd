<template>
  <button
    type="button"
    class="feed-signal"
    :class="{ flag: point.compact }"
    :data-point="point.id"
    :data-lamp="point.light?.name"
    @click="$emit('open', point)"
  >
    <span>{{ point.label }}</span>
    <span>{{ point.state }}{{ display }}</span>
  </button>
</template>
<script lang="ts">
import { Component, Prop, Vue } from 'vue-property-decorator'
import { numberValue } from './controls'
import type { Signal } from './feedSensors'
@Component
export default class FeedSignal extends Vue {
  @Prop({ type: Object, required: true }) readonly point!: Signal
  @Prop(Boolean) readonly live!: boolean
  get display() {
    if (!this.live || !this.point.light) return ''
    const value = numberValue(this.point.light.reading.lux)
    return value === undefined ? '' : ' · ' + value.toFixed(2) + ' lx'
  }
}
</script>
