<template>
  <div
    class="setup-wifi"
    :class="{ typing: !!passwordInput }"
  >
    <div class="wifi-summary">
      <span>{{ status }}</span>
      <button
        type="button"
        :disabled="busy || !active || blocked"
        class="setup-refresh"
        @click="scan"
        >{{ scanning ? t.scan : off ? w.enable : t.refresh }}</button
      >
    </div>
    <div
      v-if="message"
      class="wifi-message"
      role="status"
      >{{ message }}</div
    >
    <div
      v-if="networks.length"
      ref="rows"
      class="wifi-rows"
      @scroll.passive="scroll"
    >
      <div :style="{ height: networks.length * 92 - 12 + 'px', paddingTop: first * 92 + 'px' }">
        <button
          v-for="item in visibleRows"
          :key="item.ssid"
          type="button"
          class="wifi-row"
          :class="{
            joined: item.ssid === data.wifi.ssid,
            'long-ssid': item.ssid.length > 26 && !landscape
          }"
          :aria-current="item.ssid === data.wifi.ssid ? 'true' : undefined"
          :disabled="!editable || blocked"
          @click="select(item)"
          >{{ label(item) }}</button
        >
      </div>
    </div>
    <div
      v-else
      class="wifi-empty"
      >{{ scanning ? t.scanning : !fresh && !attempted && !failure ? w.waiting : t.empty }}</div
    >
    <div
      v-if="passwordInput"
      class="tt-network setup-keys"
      :class="{ 'net-wide': landscape }"
    >
      <network-keyboard
        :input="passwordInput"
        :words="keyboardWords"
        @cancel="dismiss"
        @confirm="accept"
      />
    </div>
    <panel-dialog
      v-else-if="choice"
      variant="operation"
      :title="t.wifi"
      :message="confirmText"
      :accept="choice === 'enable' ? w.enable : t.connect"
      :cancel="t.cancel"
      :disabled="!editable"
      @close="dismiss"
      @accept="accept('')"
    />
  </div>
</template>

<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import { type Hotspot, type NetworkOperation, validPassword } from './network'
import NetworkAccess from './networkAccess'
import PanelDialog from './PanelDialog.vue'
import { languageId, substitute } from './settingsLabels'
import locales from './setupLocales.json'

@Component({ components: { PanelDialog, NetworkKeyboard: () => import('./NetworkKeyboard.vue') } })
export default class SetupWifi extends NetworkAccess {
  @Prop({ type: String, required: true }) readonly locale!: string
  choice: Hotspot | 'enable' | null = null
  first = 0
  failure = ''
  target = ''
  attempted = false

  get t() {
    return locales[languageId(this.locale)]
  }
  get off() {
    return this.data.wifi.mode === 'off' || this.data.wifi.mode === 'hotspot'
  }
  get networks() {
    return this.off ? [] : this.data.networks
  }
  // Limit each offscreen buffer to a few touch targets. Status, power and
  // password changes do not require another network scan.
  get visibleRows() {
    return this.networks.slice(this.first, this.first + 14)
  }
  scroll(event: Event) {
    const el = event.currentTarget as HTMLElement
    this.first = Math.max(0, Math.floor(el.scrollTop / 92) - 2)
  }
  @Watch('data.networks')
  resetScroll() {
    this.first = 0
    const rows = this.$refs.rows as HTMLElement | undefined
    if (rows) rows.scrollTop = 0
    this.dismiss()
  }
  get status() {
    if (this.target) return substitute(this.t.joining, this.target)
    if (this.off) return this.data.wifi.mode === 'off' ? this.w.wifiOff : this.w.apHint
    return this.data.wifi.ssid ? substitute(this.t.onWifi, this.data.wifi.ssid) : this.t.choose
  }
  get message() {
    if (this.failure) return this.failure
    if (this.busy || (!this.fresh && !this.attempted)) return ''
    if (!this.data.supported || !this.local) return this.reason
    if (!this.data.wifi.available) return this.w.missing
    return ''
  }
  get blocked() {
    return !!this.choice || this.saving || this.scanning
  }
  @Watch('blocked')
  lock() {
    this.$emit('blocked', this.blocked)
  }
  @Watch('loading')
  gotResponse(loading: boolean) {
    if (!loading) this.attempted = true
  }
  @Watch('editable')
  revoke(ready: boolean) {
    if (!ready) this.dismiss()
  }
  dismiss() {
    this.choice = null
  }
  label(item: Hotspot) {
    const tag =
      item.ssid === this.data.wifi.ssid
        ? this.t.connected
        : item.security === 'open'
          ? ''
          : this.t.secured
    return item.ssid + (tag ? ' · ' + tag : '')
  }
  get passwordInput() {
    const item = this.choice
    return item && item !== 'enable' && item.security !== 'open'
      ? { title: this.t.password, hint: item.ssid, mode: 'password', max: 63 }
      : null
  }
  get keyboardWords() {
    return { ...this.w, confirm: this.t.connect, cancel: this.t.cancel, enter: this.w.warning }
  }
  get confirmText() {
    const item = this.choice
    return item === 'enable'
      ? this.w.turnOn + '\n' + this.w.warning
      : (item?.ssid ?? '') + '\n' + this.w.openWarning
  }
  scan() {
    if (this.blocked || this.loading || !this.showing) return
    this.failure = ''
    if (!this.editable || !this.data.wifi.available) {
      this.refresh()
      return
    }
    if (this.off) {
      if (this.data.wifi.protected) this.failure = this.w.protectedLink
      else this.choice = 'enable'
    } else this.send({ action: 'scan', kind: 'wifi' })
  }
  select(item: Hotspot) {
    if (
      !this.editable ||
      this.blocked ||
      !this.networks.includes(item) ||
      item.ssid === this.data.wifi.ssid
    ) {
      return
    }
    this.failure = ''
    if (this.data.wifi.protected) this.failure = this.w.protectedLink
    else if (!this.data.wifi.available || item.security === 'unsupported') {
      this.failure = this.w.unsupported
    } else this.choice = item
  }
  accept(password: string) {
    const item = this.choice
    this.dismiss()
    if (
      !item ||
      !this.editable ||
      this.data.wifi.protected ||
      !this.data.wifi.available ||
      document.hidden
    ) {
      return
    }
    if (item === 'enable') {
      if (this.off) this.send({ action: 'mode', kind: 'wifi', mode: 'dhcp' })
      return
    }
    if (!this.networks.includes(item) || item.security === 'unsupported') return
    if (item.security !== 'open' && !validPassword(password)) {
      this.failure = this.w.passwordHint
      return
    }
    this.send({
      action: 'connect',
      kind: 'wifi',
      ssid: item.ssid,
      password,
      security: item.security
    })
  }
  async send(command: NetworkOperation) {
    if (!this.editable || document.hidden) return
    this.target = command.action === 'connect' ? command.ssid : ''
    const result = await this.execute(command)
    this.target = ''
    if (!this.showing || result === 'aborted' || result === 'ok') return
    this.failure =
      result === 'protected'
        ? this.w.protectedLink
        : result === 'unsupported'
          ? this.w.unsupported
          : result === 'busy'
            ? this.w.busy
            : result === 'stale'
              ? this.w.disconnected
              : command.action === 'connect'
                ? this.t.failed
                : this.w.problem
  }
}
</script>

<style lang="scss" src="./network.scss"></style>
<style scoped lang="scss">
.setup-wifi {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.wifi-summary {
  display: flex;
  align-items: center;
  gap: 8px;
  span {
    flex: 1;
    overflow-wrap: anywhere;
  }
}
.wifi-summary button,
.wifi-row {
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--border);
  font-size: 22px;
  border-radius: 12px;
  overflow-wrap: anywhere;
  &:disabled {
    opacity: 0.5;
  }
}
.setup-refresh {
  flex: none;
  width: 128px;
  height: 64px;
}
.wifi-message {
  color: var(--red);
}
.wifi-empty {
  margin: auto 0;
  color: var(--muted);
  text-align: center;
}
.wifi-rows {
  overflow: auto;
  scrollbar-width: none;
  min-height: 0;
  flex: 1;
  contain: layout paint;
  &::-webkit-scrollbar {
    display: none;
  }
}
.wifi-row {
  display: block;
  width: 100%;
  height: 80px;
  padding: 0 10px;
  & + .wifi-row {
    margin-top: 12px;
  }
  &.joined {
    background: var(--blue);
    color: var(--on-blue);
    font-weight: 600;
    border: none;
  }
}
.setup-wifi.typing::before {
  content: '';
  position: absolute;
  grid-area: auto;
  inset: 0;
  background: var(--bg);
  z-index: 2;
}
@media (min-width: 481px) and (min-height: 541px) {
  .wifi-row.long-ssid {
    font-size: clamp(16px, 3.34vw, 20px);
  }
}
.setup-keys.tt-network {
  grid-area: auto;
  position: absolute;
  inset: 0 0 var(--stop-space);
  z-index: 3;
  &.net-wide {
    inset: 0 0 0 clamp(92px, 10.94vw, 112px);
  }
}
@media (max-width: 480px), (max-height: 540px) {
  .wifi-summary,
  .wifi-message,
  .wifi-empty,
  .wifi-summary button,
  .wifi-row {
    font-size: 16px;
  }
  .setup-refresh {
    width: 94px;
    height: 52px;
  }
}
</style>
