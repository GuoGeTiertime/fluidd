<template>
  <div
    ref="list"
    class="net-list"
    @scroll.passive="scroll"
  >
    <div
      v-if="items.length"
      class="net-rows"
      :style="{ height: items.length * step - 10 + 'px', paddingTop: first * step + 'px' }"
    >
      <button
        v-for="row in visible"
        :key="row.ssid"
        class="net-point"
        type="button"
        :disabled="!interactive"
        :title="row.ssid"
        @click="$emit('select', row)"
      >
        <screen-icon
          v-if="!landscape"
          :src="icon"
        />
        <span>
          <span dir="auto">{{ row.ssid }}</span>
          <small
            >{{ row.security === 'open' ? words.open : words.secured }} · {{ signal(row.signal)
            }}{{ landscape && current === row.ssid ? words.suffix : '' }}</small
          >
        </span>
        <span
          v-if="!landscape && (interactive || current === row.ssid)"
          class="net-status"
          >{{ current === row.ssid ? words.connected : words.connect }}</span
        >
      </button>
    </div>
    <div
      v-else
      class="net-empty"
      >{{ empty }}</div
    >
  </div>
</template>

<script lang="ts">
import { Component, Prop, Vue, Watch } from 'vue-property-decorator'
import network from './icons/network.svg'
import type { Hotspot } from './network'
import type { NetworkWords } from './networkLabels'
import ScreenIcon from './ScreenIcon.vue'

@Component({ components: { ScreenIcon } })
export default class NetworkList extends Vue {
  @Prop({ type: Array, required: true }) readonly items!: readonly Hotspot[]
  @Prop({ type: String, required: true }) readonly current!: string
  @Prop({ type: String, required: true }) readonly empty!: string
  @Prop({ type: Object, required: true }) readonly words!: NetworkWords
  @Prop(Boolean) readonly interactive!: boolean
  @Prop(Boolean) readonly landscape!: boolean
  readonly icon = network
  first = 0
  get step() {
    return this.landscape ? 98 : 90
  }
  get visible() {
    return this.items.slice(this.first, this.first + (this.landscape ? 14 : 7))
  }
  signal(value: number) {
    if (/^zh/i.test(this.$i18n.locale)) return value < 50 ? '弱' : value < 75 ? '中' : '强'
    return value + '%'
  }
  @Watch('items')
  @Watch('landscape')
  reset() {
    this.first = 0
    ;(this.$refs.list as HTMLElement).scrollTop = 0
  }
  scroll(event: Event) {
    const pos = (event.target as HTMLElement).scrollTop
    this.first = Math.max(0, Math.min(this.items.length - 1, Math.floor(pos / this.step) - 1))
  }
}
</script>
