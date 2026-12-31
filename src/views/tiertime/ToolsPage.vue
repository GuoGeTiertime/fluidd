<template>
  <div class="tt-maint tt-classic tt-calibration tt-tool-deck">
    <component
      :is="entry.key"
      v-for="entry in views"
      :key="entry.key"
      class="tt-tool-view"
      :class="{ 'tt-parked': page !== entry.key }"
      :inert="page !== entry.key || !ready ? '' : null"
      :aria-hidden="page !== entry.key"
      :active="page === entry.key"
      v-bind="entry.key === 'deviceDetails' ? {} : { landscape }"
      @back="$emit('back')"
    />
  </div>
</template>
<script lang="ts">
import { Component, Prop, Vue, Watch } from 'vue-property-decorator'
import DeviceReport from './DeviceReport.vue'
import { panelSession } from './panelSession'
import SmartDetection from './SmartDetection.vue'
import ToolSensors from './ToolSensors.vue'

export const toolEntries = [
  { key: 'sensorStatus', detail: 'sensorHint' },
  { key: 'smart', detail: 'smartHint' },
  { key: 'deviceDetails', detail: 'deviceHint' }
] as const
export type ToolPage = (typeof toolEntries)[number]['key']

@Component({
  components: { deviceDetails: DeviceReport, smart: SmartDetection, sensorStatus: ToolSensors }
})
export default class ToolsPage extends Vue {
  @Prop({ type: String, default: null }) readonly page!: ToolPage | null
  @Prop({ type: Boolean, required: true }) readonly landscape!: boolean
  readonly visited: ToolPage[] = []
  get ready() {
    return panelSession.status.ready
  }
  @Watch('page', { immediate: true })
  remember() {
    if (panelSession.active && this.page && !this.visited.includes(this.page)) {
      this.visited.push(this.page)
    }
  }
  get views() {
    return toolEntries.filter(entry => entry.key === this.page || this.visited.includes(entry.key))
  }
}
</script>
