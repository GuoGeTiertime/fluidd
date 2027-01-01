<template>
  <section class="pref-update">
    <div class="settings-scroll pref-update-list">
      <h2>{{ words.software }}</h2>
      <p class="pref-muted">{{ words.softwareHint }}</p>
      <div class="pref-grid pref-update-actions">
        <button
          class="tall"
          type="button"
          :disabled="!connection || busy"
          @click="check(false)"
          >{{ words.network }}</button
        >
        <button
          class="tall"
          type="button"
          :disabled="!connection || busy"
          @click="check(true)"
          >{{ words.scan }}</button
        >
      </div>
      <p class="package-heading">{{ words.packages }} · {{ packages.length }}</p>
      <p
        v-if="!idle"
        class="pref-warn"
        >{{ words.idleHint }}</p
      >
      <p
        v-if="busy"
        role="status"
        class="pref-empty"
        >{{ words.checking }}</p
      >
      <div
        v-else-if="packages.length"
        class="package-list"
      >
        <div
          v-for="item in packages"
          :key="item"
        >
          <span>{{ item }}</span>
          <button
            class="pref-primary tall"
            type="button"
            :disabled="!idle || busy"
            @click="showInstaller(item)"
            >{{ words.install }}</button
          >
        </div>
      </div>
      <p
        v-else
        class="pref-empty"
        >{{ words.noFiles }}<br />{{ words.insert }}</p
      >
    </div>
    <button
      class="tall corner"
      type="button"
      :disabled="busy || !connection || saving"
      @click="$emit('reset')"
      >{{ words.reset }}</button
    >
    <panel-dialog
      v-if="result"
      :title="result.title"
      :message="result.text"
      :accept="words.close"
      variant="confirm"
      @close="result = null"
      @accept="result = null"
    />
  </section>
</template>
<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import { record } from './controls'
import PanelDialog from './PanelDialog.vue'
import SettingsAccess, { readOnly } from './settingsAccess'
import { ttPackage, valueText } from './settingsProfile'

@Component({ components: { PanelDialog } })
export default class SettingsUpdate extends SettingsAccess {
  @Prop({ type: Boolean, required: true }) readonly active!: boolean
  @Prop(Boolean) readonly saving!: boolean
  packages: readonly string[] = []
  busy = false
  result: { title: string; text: string } | null = null
  private revision = 0
  private waiting?: ReturnType<typeof setTimeout>

  private stopWaiting() {
    clearTimeout(this.waiting)
    this.waiting = undefined
    this.$emit('checking', null)
  }

  private waitForUpdate(rev: number) {
    // Avoid flashing a spinner on fast responses. Ignore results after 120 s, as on the screen.
    this.waiting = setTimeout(() => {
      if (!this.active || rev !== this.revision) return
      this.$emit('checking', { title: this.words.checking, message: this.words.updateConnecting })
      this.waiting = setTimeout(() => {
        if (!this.active || rev !== this.revision) return
        this.reset()
        this.result = { title: this.words.network, text: this.words.networkFailed }
      }, 119750)
    }, 250)
  }

  @Watch('active')
  @Watch('connection')
  reset() {
    this.stopWaiting()
    this.revision++
    this.busy = false
    this.packages = []
    this.result = null
  }
  beforeDestroy() {
    this.reset()
  }

  showInstaller(item: string) {
    if (!this.active || !this.idle || !this.packages.includes(item)) return
    // Moonraker's component updater cannot verify or install a native Tiertime archive.
    this.result = { title: item, text: this.words.installNative }
  }

  async check(usb: boolean) {
    if (!this.active || this.busy || !this.connection) return
    this.busy = true
    const rev = ++this.revision
    const title = usb ? this.words.scan : this.words.network
    try {
      if (usb) {
        this.packages = []
        const root = await this.usbFolder()
        if (rev !== this.revision) return
        if (!root) {
          this.result = { title, text: this.words.noUsb }
          return
        }
        const directory = await this.directory(root.name)
        if (rev !== this.revision || directory.root_info.name !== root.name) return
        this.packages = Object.freeze(
          directory.files
            .filter(f => f.permissions && ttPackage(f.filename))
            .map(f => f.filename)
            .sort()
        )
      } else if (this.$typedGetters['server/componentSupport']('update_manager')) {
        this.waitForUpdate(rev)
        const versions = await SocketActions.machineUpdateStatus(true, readOnly)
        if (rev !== this.revision) return
        const lines = Object.entries(versions.version_info || {}).map(([label, entry]) => {
          const data = record(entry)
          return (
            label +
            ' · ' +
            valueText(data.version) +
            ' / ' +
            valueText(data.remote_version ?? data.remote_version_full)
          )
        })
        this.result = {
          title: this.words.networkSource,
          text: lines.length
            ? this.words.updateSource + '\n' + lines.join('\n')
            : this.words.updateNative
        }
      } else this.result = { title, text: this.words.updateNative }
    } catch {
      if (rev === this.revision) {
        this.result = { title, text: usb ? this.words.noUsb : this.words.networkFailed }
      }
    } finally {
      if (rev === this.revision) {
        this.stopWaiting()
        this.busy = false
      }
    }
  }
}
</script>
