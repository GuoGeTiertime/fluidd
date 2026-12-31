<template>
  <div class="net-overview">
    <article class="net-card net-summary">
      <div class="net-summary-scroll">
        <h2>{{ heading }}</h2>
        <span v-if="landscape">{{ wifi ? ssid : link.available ? 'LAN' : w.missing }}</span>
        <button
          class="net-mode"
          type="button"
          :disabled="!editable || !link.available"
          :title="reason"
          @click="$emit('choose')"
          >{{ w.change }}</button
        >
        <span class="net-mode-label"
          >{{ w.mode }}{{ label
          }}{{ !landscape && wifi && link.mode !== 'off' ? ' · ' + ssid : '' }}</span
        >
        <div class="net-ip"><span>{{ w.ip }}</span><span>{{ link.ip || '—' }}</span></div>
      </div>
      <button
        v-if="landscape && (!wifi || link.mode !== 'off')"
        type="button"
        class="net-details"
        @click="$emit('details')"
        >{{ w.details }}</button
      >
    </article>
    <button
      v-if="!landscape && wifi && link.mode !== 'off'"
      type="button"
      class="net-details"
      @click="$emit('details')"
      >{{ w.connection }}</button
    >
    <div
      v-if="wifi && (landscape || showNetworks)"
      class="net-available"
    >
      <div class="net-line">
        <strong>{{ landscape ? w.available : w.networks }}</strong>
        <button
          type="button"
          :disabled="!editable || !showNetworks || !link.available"
          :title="reason"
          @click="$emit('scan')"
          >{{
            scanning ? (landscape ? w.looking : w.scanning) : landscape ? w.scan : w.refreshList
          }}</button
        >
      </div>
      <network-list
        :items="networks"
        :current="link.ssid"
        :empty="listHint"
        :interactive="editable && showNetworks"
        :landscape="landscape"
        :words="w"
        @select="$emit('connect', $event)"
      />
    </div>
    <div
      v-if="!wifi"
      class="net-card net-addresses"
    >
      <div
        v-for="name in names"
        :key="name"
        class="net-address"
        ><span>{{ w[name] }}</span><span>{{ link[name] || '—' }}</span></div
      >
    </div>
    <button
      v-if="!landscape && !wifi && staticMode"
      type="button"
      @click="$emit('details')"
      >{{ w.ipTitle }}</button
    >
    <p
      v-if="!supported && !loading && !wifi"
      class="net-hint"
      >{{ w.noService }}</p
    >
  </div>
</template>

<script lang="ts">
import { Component, Prop, Vue } from 'vue-property-decorator'
import { addressFields, type Hotspot, type Link } from './network'
import type { NetworkWords } from './networkLabels'
import NetworkList from './NetworkList.vue'

@Component({ components: { NetworkList } })
export default class NetworkOverview extends Vue {
  @Prop({ type: Object, required: true }) readonly w!: NetworkWords
  @Prop({ type: Object, required: true }) readonly link!: Link
  @Prop({ type: Array, required: true }) readonly networks!: readonly Hotspot[]
  @Prop({ type: String, required: true }) readonly label!: string
  @Prop({ type: String, required: true }) readonly reason!: string
  @Prop(Boolean) readonly supported!: boolean
  @Prop(Boolean) readonly wifi!: boolean
  @Prop(Boolean) readonly landscape!: boolean
  @Prop(Boolean) readonly editable!: boolean
  @Prop(Boolean) readonly scanning!: boolean
  @Prop(Boolean) readonly loading!: boolean
  readonly names = [...addressFields, 'mac'] as const
  get ssid() {
    return this.link.mode === 'off' ? '—' : this.link.ssid || '—'
  }
  get staticMode() {
    return this.link.mode === 'static' || this.link.mode === 'usblink'
  }
  get showNetworks() {
    return this.link.mode !== 'off' && this.link.mode !== 'hotspot'
  }
  get listHint() {
    if (this.link.mode === 'off') return this.w.turnOn
    if (this.link.mode === 'hotspot') return this.w.apHint
    if (this.loading || this.scanning) return this.landscape ? this.w.looking : this.w.scanning
    if (!this.supported) return this.w.noService
    return this.link.available ? this.w.noNetworks : this.w.missing
  }
  get heading() {
    if (!this.wifi) return this.landscape ? this.w.ethernet : this.w.lan
    if (this.supported && !this.link.available) return this.w.missing
    if (this.link.mode === 'off') return this.w.wifiOff
    if (this.link.mode === 'hotspot') return this.w.hotspot
    if (!this.supported && !this.link.ip) return this.w.wifi
    return this.link.ssid || this.link.ip ? this.w.linked : this.w.unlinked
  }
}
</script>
