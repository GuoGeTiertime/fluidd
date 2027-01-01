<template>
  <section class="net-remote net-stack">
    <div class="net-services">
      <article
        v-for="service in info.providers"
        :key="service.id"
        class="net-card net-provider"
      >
        <div class="net-line">
          <h2>{{ service.name }}</h2>
          <span :class="{ 'net-status': !landscape && service.enabled }">{{
            !service.known ? '—' : service.enabled ? words.enabled : words.disabled
          }}</span>
        </div>
        <div
          v-if="!landscape"
          class="net-url"
          >{{
            !service.known
              ? words.unavailable
              : service.enabled
                ? service.url || words.noSn
                : words.noAccess
          }}</div
        >
        <div class="net-actions">
          <button
            type="button"
            :class="{ 'net-primary': !landscape && !service.enabled }"
            :disabled="!local || !service.known"
            :title="local ? words.nativeOnly : words.readonlyMode"
            @click="$emit('native', service.name)"
            >{{ service.enabled ? words.disable : words.enable }}</button
          >
          <button
            type="button"
            :disabled="!service.url"
            @click="$emit('qr', service.url)"
            >{{ words.qr }}</button
          >
        </div>
      </article>
    </div>
    <div class="net-manage">
      <button
        type="button"
        :disabled="!local"
        :title="local ? '' : words.readonlyMode"
        @click="$emit('users')"
        >{{ words.users }}  ·  {{ count ?? '—' }}</button
      >
      <button
        type="button"
        @click="$emit('trusted')"
        >{{ words.trusted }}</button
      >
    </div>
    <p>{{ landscape ? words.wideRemoteHint : words.remoteHint }}</p>
  </section>
</template>

<script lang="ts">
import { Component, Prop, Vue } from 'vue-property-decorator'
import type { remoteInfo } from './network'
import type { NetworkWords } from './networkLabels'

@Component
export default class NetworkRemote extends Vue {
  @Prop({ type: Object, required: true }) readonly info!: ReturnType<typeof remoteInfo>
  @Prop({ type: Object, required: true }) readonly words!: NetworkWords
  @Prop({ type: Number }) readonly count?: number
  @Prop(Boolean) readonly local!: boolean
  @Prop(Boolean) readonly landscape!: boolean
}
</script>
