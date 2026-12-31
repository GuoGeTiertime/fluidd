<template>
  <section class="phone-connect">
    <h2>{{ wizard ? t.wizardTitle : t.title }}</h2>
    <div class="connection-hint">{{ t.hint }}</div>
    <div class="connection-fields">
      <button
        type="button"
        class="connection-field connection-host"
        :disabled="saving"
        @click="edit('host')"
      >
        <span>{{ t.host }}</span><strong>{{ host || t.edit }}</strong>
      </button>
      <div
        v-if="target"
        class="connection-preview"
        >{{ target.url }}</div
      >
      <button
        type="button"
        class="connection-field connection-key"
        :disabled="saving"
        @click="edit('secret')"
      >
        <span>{{ t.secret }}</span
        ><strong>{{ secret ? (reveal ? secret : '••••••••') : '—' }}</strong>
      </button>
      <button
        type="button"
        class="connection-reveal"
        :disabled="saving"
        @click="reveal = !reveal"
        >{{ reveal ? t.hide : t.show }}</button
      >
      <div
        class="connection-status"
        :class="{ online: socketReady, fault: !!error }"
        role="status"
      >
        {{ error || (socketReady ? t.online : t.offline) }}
      </div>
      <div class="connection-hint">{{ t.help }}</div>
    </div>
    <button
      type="button"
      class="connection-save"
      :disabled="busy"
      @click="ask"
      >{{ wizard ? t.apply : t.save }}</button
    >
    <button
      v-if="wizard"
      type="button"
      class="connection-skip"
      :disabled="saving"
      @click="$emit('done')"
      >{{ t.skip }}</button
    >
    <panel-dialog
      v-if="editing"
      :title="t[editing]"
      :message="editing === 'host' ? t.hostHint : t.keyHint"
      :accept="t.ok"
      :cancel="t.cancel"
      @close="dismiss"
      @accept="apply"
    >
      <input
        ref="draft"
        v-model="draft"
        :aria-label="t[editing]"
        class="connection-draft"
        :type="editing === 'secret' ? 'password' : 'text'"
        maxlength="128"
        autocomplete="off"
        autocapitalize="off"
        autocorrect="off"
        :spellcheck="false"
        @keydown.enter.prevent="apply"
      />
    </panel-dialog>
    <panel-dialog
      v-if="confirming"
      :title="wizard ? t.apply : t.save"
      :message="confirmation"
      :accept="t.connect"
      :cancel="t.cancel"
      :disabled="busy"
      @close="dismiss"
      @accept="connect"
    />
  </section>
</template>

<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import { appInit } from '@/init'
import StateMixin from '@/mixins/state'
import locales from './connectionLocales.json'
import { preparePrinterLogin, printerAddress, printerKeyText } from './mobileConnection'
import PanelDialog from './PanelDialog.vue'
import { languageId } from './settingsLabels'

@Component({ components: { PanelDialog } })
export default class PrinterConnection extends StateMixin {
  @Prop(Boolean) readonly blocked!: boolean
  @Prop(Boolean) readonly wizard!: boolean
  host = ''
  secret = ''
  reveal = false
  error = ''
  saving = false
  draft = ''
  confirming = ''
  editing: 'host' | 'secret' | null = null

  get t() {
    return locales[languageId(this.$i18n.locale)]
  }
  get busy() {
    return this.saving || this.blocked
  }
  get target() {
    return printerAddress(this.host)
  }
  get confirmation() {
    const zh = languageId(this.$i18n.locale).startsWith('zh')
    const info = zh
      ? '密钥仅用于这次连接。请核对目标地址。'
      : 'Check the destination. The key is used for this connection only.'
    const local = zh ? '局域网使用未加密的连接。' : 'The LAN connection is unencrypted.'
    return [this.confirming, info, this.target?.remote ? '' : local].filter(Boolean).join('\n')
  }
  @Watch('busy')
  closeBusy() {
    if (this.busy) this.dismiss()
  }
  @Watch('$typedState.config.apiUrl', { immediate: true })
  reset() {
    this.dismiss()
    this.secret = ''
    this.host = printerAddress(this.$typedState.config.apiUrl)?.name ?? ''
    this.error = ''
    this.saving = false
  }
  mounted() {
    document.addEventListener('visibilitychange', this.hidden)
  }
  beforeDestroy() {
    document.removeEventListener('visibilitychange', this.hidden)
    this.secret = ''
    this.dismiss()
  }
  hidden() {
    if (document.hidden) {
      this.dismiss()
      this.secret = ''
    }
  }
  dismiss() {
    this.draft = ''
    this.editing = null
    this.reveal = false
    this.confirming = ''
  }
  edit(field: 'host' | 'secret') {
    if (this.saving) return
    this.dismiss()
    this.draft = this[field]
    this.editing = field
    this.$nextTick(() => {
      const input = this.$refs.draft as HTMLInputElement | undefined
      input?.focus()
      input?.select()
    })
  }
  apply() {
    if (!this.editing || this.saving) return
    const value = this.draft.trim()
    if (this.editing === 'host' && value !== this.host) this.secret = ''
    this[this.editing] = value
    this.dismiss()
    this.error = ''
  }
  ask() {
    this.dismiss()
    if (this.busy || document.hidden) return
    const target = this.target
    if (!target || !printerKeyText(this.secret)) {
      this.error = this.t.invalid
      return
    }
    if (!target.remote && window.location.protocol === 'https:') {
      this.error = this.$t('app.endpoint.error.mixed_content').toString()
      return
    }
    this.error = ''
    this.confirming = target.url
  }
  async connect() {
    const url = this.confirming
    this.dismiss()
    if (!url || this.busy || document.hidden || url !== this.target?.url) return
    const config = this.$filters.getApiUrls(url)
    if (!preparePrinterLogin(config.socketUrl, this.secret)) {
      this.error = this.t.invalid
      return
    }
    this.secret = ''
    this.saving = true
    if (this.wizard) this.$emit('done')
    await appInit(config, this.$typedState.config.hostConfig)
  }
}
</script>

<style lang="scss" scoped>
.phone-connect {
  height: 100%;
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
  color: var(--text);
  container: phone / size;
  h2 {
    margin: 0;
    font-size: 28px;
    font-weight: 400;
    line-height: 1.42;
  }
  button {
    border: 1px solid var(--border);
    border-radius: 12px;
    font-size: 22px;
    line-height: 1.3;
    text-align: center;
    overflow-wrap: anywhere;
    min-width: 0;
    min-height: 64px;
    background: var(--surface);
    color: var(--text);
    &:disabled {
      opacity: 0.42;
    }
    &:active:enabled {
      background: var(--raised);
    }
  }
  .connection-hint,
  .connection-preview {
    color: var(--muted);
    font-size: 16px;
    line-height: 1.45;
    overflow-wrap: anywhere;
  }
  .connection-preview {
    color: var(--blue);
  }
  .connection-fields {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: start;
    align-content: start;
    gap: 12px;
    overflow: auto;
    scrollbar-width: none;
    &::-webkit-scrollbar {
      display: none;
    }
  }
  .connection-field {
    height: 80px;
    padding: 12px 44px 12px 15px;
    background: var(--panel);
    text-align: left;
    position: relative;
    span,
    strong {
      display: block;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    span {
      font-size: 16px;
      line-height: 26px;
      color: var(--muted);
    }
    strong {
      font-weight: 400;
    }
    &::after {
      position: absolute;
      content: '›';
      right: 15px;
      top: 50%;
      transform: translateY(-50%);
      font-size: 28px;
      color: var(--blue);
    }
  }
  .connection-status {
    color: var(--muted);
    font-size: 20px;
    line-height: 1.45;
    overflow-wrap: anywhere;
    &.online {
      color: var(--green);
    }
    &.fault {
      color: var(--red);
    }
  }
  .connection-skip {
    flex: none;
  }
  .connection-save {
    flex: none;
    height: 80px;
    color: var(--on-blue);
    background: var(--blue);
    font-weight: 600;
    border: none;
  }
}
.connection-draft {
  display: block;
  width: 100%;
  min-width: 0;
  height: 60px;
  font-size: 20px;
  color: var(--text);
  background: var(--panel);
  border: 1px solid var(--blue);
  border-radius: 12px;
  padding: 8px 12px;
}
@container phone (min-aspect-ratio:1/1) and (min-width:540px) {
  .phone-connect .connection-fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .phone-connect .connection-skip,
  .phone-connect .connection-save {
    width: 320px;
    align-self: flex-end;
  }
}
@container phone (max-width:470px) or (max-height:345px) {
  .phone-connect {
    h2 {
      font-size: 21px;
    }
    button {
      font-size: 16px;
      min-height: 48px;
    }
    .connection-hint,
    .connection-preview,
    .connection-field span {
      font-size: 14px;
    }
    .connection-status {
      font-size: 16px;
    }
    .connection-field {
      height: 64px;
      padding: 5px 30px 5px 10px;
    }
    .connection-save {
      height: 54px;
    }
  }
}
@container tt-pref (max-height:320px) and (min-width:430px) {
  .phone-connect {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
    grid-template-rows: auto minmax(0, 1fr) 48px;
    gap: 6px 14px;
    > .connection-hint {
      overflow: auto;
    }
    .connection-fields {
      grid-area: 1/2/-1/3;
      grid-template-columns: minmax(0, 1fr);
      gap: 8px;
    }
    &.phone-setup {
      grid-template-rows: auto minmax(0, 1fr) 48px 48px;
    }
    .connection-skip,
    .connection-save {
      width: 100%;
      height: 48px;
    }
  }
}
@container tt-pref (max-height:320px) and (max-width:429px) {
  .phone-connect {
    gap: 5px;
    > .connection-hint {
      display: none;
    }
    > h2 {
      font-size: 17px;
    }
    .connection-save {
      height: 44px;
      min-height: 44px;
    }
  }
}
</style>
