<template>
  <section
    class="tt-network"
    :class="{ 'net-wide': landscape }"
    @keydown.esc.stop="escape"
  >
    <div
      class="net-workspace"
      :inert="blocked ? '' : null"
      :aria-hidden="blocked"
    >
      <header class="net-header net-line">
        <div v-if="main">
          <h1>{{ w.network }}</h1>
          <small>{{ w.subtitle }}</small>
        </div>
        <div
          v-else
          class="net-path"
        >
          <small>{{ path }}</small>
          <h1>{{ title }}</h1>
        </div>
        <button
          v-if="!main"
          type="button"
          class="net-back"
          @click="back"
          >{{ w.back }}</button
        >
        <button
          v-else-if="tab !== 'remote'"
          class="net-refresh"
          type="button"
          :disabled="busy || !session"
          @click="refresh()"
          >{{ w.refresh }}</button
        >
      </header>
      <div
        v-show="main"
        class="net-main"
        :class="{ 'net-switching': switching }"
      >
        <div class="net-tabs">
          <button
            v-for="name in tabs"
            :key="name"
            type="button"
            :aria-pressed="tab === name"
            @click="select(name)"
            >{{ w[name] }}</button
          >
        </div>
        <div class="net-pages">
          <section
            v-for="name in visited"
            :key="name"
            :data-network="name"
            class="net-sheet"
            :class="{ 'net-away': name !== tab }"
            :inert="name === tab ? null : ''"
            :aria-hidden="name !== tab"
          >
            <div class="net-scroll">
              <network-overview
                v-if="name !== 'remote'"
                :w="w"
                :wifi="name === 'wifi'"
                :link="data[name]"
                :networks="data.networks"
                :supported="data.supported"
                :label="modeName(data[name].mode)"
                :reason="reason"
                :landscape="landscape"
                :editable="editable && name === tab"
                :scanning="scanning && name === 'wifi'"
                :loading="loading && name === tab"
                @details="details"
                @choose="choose"
                @scan="scan"
                @connect="connect"
              />
              <network-remote
                v-else
                :info="remote"
                :count="userCount"
                :landscape="landscape"
                :words="w"
                :local="editable && name === tab"
                @native="notice($event, w.nativeOnly)"
                @users="openUsers"
                @trusted="go('trusted')"
                @qr="showQr"
              />
            </div>
            <footer
              v-if="name === 'lan'"
              class="net-footer"
            >
              <button
                type="button"
                class="net-primary"
                :disabled="busy || !data.lan.available"
                @click="refresh()"
                >{{ w.reload }}</button
              >
            </footer>
          </section>
        </div>
      </div>
      <div
        v-if="!main"
        ref="content"
        class="net-content"
      >
        <div
          v-if="view === 'info'"
          class="net-card net-addresses"
        >
          <div
            v-for="name in names"
            :key="name"
            class="net-address"
            ><span>{{ w[name] }}</span><span>{{ link[name] || '—' }}</span></div
          >
        </div>
        <div
          v-else-if="view === 'form'"
          class="net-form net-stack"
        >
          <p>{{ targetMode === 'usblink' ? w.preset : landscape ? w.wideEdit : w.editHint }}</p>
          <button
            v-for="key in fields"
            :key="key"
            type="button"
            class="net-address"
            :disabled="!editable || link.protected"
            @click="editField(key)"
          >
            <span>{{ w[key] }}</span><span>{{ draft[key] || '—' }}</span>
          </button>
          <p v-if="!editable || link.protected">{{ link.protected ? w.protectedLink : reason }}</p>
        </div>
        <div
          v-else-if="view === 'users'"
          class="net-users"
        >
          <div
            v-for="user in users"
            :key="user"
            class="net-card net-line"
          >
            <span>{{ user }}</span>
            <button
              type="button"
              class="net-delete"
              :disabled="!editable || user === currentUser || lastUser"
              @click="removeUser(user)"
              >{{ w.remove }}</button
            >
          </div>
          <div
            v-if="!users.length"
            class="net-empty"
          >
            <span>{{ usersFailed ? w.failedUsers : loading ? w.loading : w.empty }}</span>
            <button
              v-if="usersFailed"
              type="button"
              @click="refresh()"
              >{{ w.retry }}</button
            >
          </div>
        </div>
        <div
          v-else-if="view === 'add'"
          class="net-account net-stack"
        >
          <button
            v-for="key in userFields"
            :key="key"
            type="button"
            class="net-address"
            :disabled="!editable"
            @click="editUser(key)"
          >
            <span>{{ w[key] }}</span
            ><span>{{
              key === 'username' ? account.username || '—' : account[key] ? '••••••••' : '—'
            }}</span>
          </button>
        </div>
        <div
          v-else-if="view === 'trusted'"
          class="net-stack net-trusted"
        >
          <p>{{ landscape ? w.wideTrustedHint : w.trustedHint }}</p>
          <button
            type="button"
            class="net-address"
            disabled
            ><span>{{ w.cidr }}</span><span>{{ remote.trusted || '—' }}</span></button
          >
          <p>{{ local ? w.nativeOnly : w.readonlyMode }}</p>
        </div>
      </div>
      <footer
        v-if="!main"
        class="net-footer"
        :class="{ 'net-create': view === 'add' }"
      >
        <button
          type="button"
          class="net-primary"
          :disabled="footerDisabled"
          @click="submit"
          >{{ footer }}</button
        >
      </footer>
    </div>
    <network-keyboard
      v-if="keyboard"
      :key="dialogRevision"
      :input="keyboard"
      :words="w"
      @cancel="dismiss"
      @confirm="acceptKey"
    />
    <div
      v-else-if="blocked"
      :key="dialogRevision"
      class="net-shade"
      role="dialog"
      aria-modal="true"
      :aria-label="dialogTitle"
    >
      <div
        v-if="picker"
        class="net-popup net-picker"
      >
        <h1>{{ w.choose }}</h1>
        <button
          v-for="mode in choices"
          :key="mode"
          type="button"
          :disabled="(mode === 'usblink' && !link.usb) || (mode === 'hotspot' && !link.ap)"
          @click="chooseMode(mode)"
          >{{ modeName(mode) }}</button
        >
        <button
          type="button"
          class="net-cancel"
          @click="dismiss"
          >{{ w.cancel }}</button
        >
      </div>
      <div
        v-else-if="qr"
        class="net-popup net-qr"
      >
        <h1>{{ w.qrTitle }}</h1>
        <div class="net-code"
          ><app-qr-code
            :value="qr"
            :size="210"
        /></div>
        <span>{{ qr }}</span>
        <button
          type="button"
          @click="dismiss"
          >{{ w.close }}</button
        >
      </div>
      <div
        v-else
        class="net-popup net-message"
      >
        <h1>{{ dialogTitle }}</h1>
        <p v-if="message">{{ message }}</p>
        <template v-if="!saving">
          <button
            v-if="question"
            type="button"
            @click="dismiss"
            >{{ w.cancel }}</button
          >
          <button
            type="button"
            class="net-primary"
            @click="accept"
            >{{ question ? w.confirm : w.ok }}</button
          >
        </template>
      </div>
    </div>
  </section>
</template>

<script lang="ts">
import { Component, Watch } from 'vue-property-decorator'
import {
  address,
  addressFields,
  validAddress,
  validPassword,
  validSsid,
  type AddressKey,
  type Change,
  type NetworkOperation,
  type Hotspot,
  type Keyboard,
  type Kind,
  type Mode,
  type Section
} from './network'
import NetworkAccess from './networkAccess'
import NetworkOverview from './NetworkOverview.vue'
import NetworkRemote from './NetworkRemote.vue'

type View = 'main' | 'info' | 'form' | 'users' | 'add' | 'trusted'
const emptyUser = () => ({ username: '', password: '', confirmPassword: '' })
type UserField = keyof ReturnType<typeof emptyUser>

@Component({
  components: {
    NetworkOverview,
    NetworkRemote,
    NetworkKeyboard: () => import('./NetworkKeyboard.vue')
  }
})
export default class NetworkPage extends NetworkAccess {
  switching = false
  private settle?: ReturnType<typeof setTimeout>
  visited: Section[] = ['wifi']
  readonly tabs = ['wifi', 'lan', 'remote'] as const
  readonly names = [...addressFields, 'mac'] as const
  readonly fields = addressFields
  readonly userFields = ['username', 'password', 'confirmPassword'] as const
  view: View = 'main'
  targetMode: 'static' | 'usblink' = 'static'
  draft = address(null)
  account = emptyUser()
  keyboard: Keyboard | null = null
  private onInput?: (value: string) => void
  picker = false
  qr = ''
  headingText = ''
  message = ''
  question = false
  dialogRevision = 0
  private onConfirm?: () => void

  get wifi() {
    return this.tab === 'wifi'
  }
  get kind(): Kind {
    return this.wifi ? 'wifi' : 'lan'
  }
  get link() {
    return this.data[this.kind]
  }
  get main() {
    return this.view === 'main'
  }
  get staticMode() {
    return this.link.mode === 'static' || this.link.mode === 'usblink'
  }
  get showNetworks() {
    return this.data.wifi.mode !== 'off' && this.data.wifi.mode !== 'hotspot'
  }
  get path() {
    if (this.view === 'add') return this.w.accountPath
    if (this.tab === 'remote') return this.w.remotePath
    return this.wifi ? this.w.wifiPath : this.w.lanPath
  }
  get title() {
    if (this.view === 'add' || this.view === 'users' || this.view === 'trusted') {
      return this.w[this.view]
    }
    return this.wifi ? this.w.info : this.w.ipTitle
  }
  get choices(): Mode[] {
    return this.wifi ? ['off', 'dhcp', 'static', 'hotspot'] : ['dhcp', 'static', 'usblink']
  }
  modeName(mode: Mode | '') {
    if (!mode) return '—'
    if (mode === 'dhcp') return 'DHCP'
    if (mode === 'usblink') return 'USBLink'
    return this.w[mode]
  }
  get dirty() {
    return (
      this.view === 'form' &&
      (this.targetMode !== this.link.mode ||
        this.fields.some(k => this.draft[k] !== this.link.draft[k]))
    )
  }
  get footer() {
    if (this.view === 'users') return this.w.add
    if (this.view === 'add') return this.w.create
    if (this.view === 'trusted') return this.w.save
    return this.dirty ? this.w.apply : this.w.reload
  }
  get footerDisabled() {
    if (this.view === 'trusted' || this.busy) return true
    if (this.tab === 'remote') return !this.editable || !this.usersLoaded
    return this.dirty ? !this.editable || this.link.protected : !this.wifi && !this.link.available
  }
  get lastUser() {
    return (
      this.users.length <= 1 &&
      this.remote.providers.some(service => service.enabled || !service.known)
    )
  }
  get blocked() {
    return this.picker || !!this.keyboard || !!this.qr || !!this.headingText || this.saving
  }
  get dialogTitle() {
    if (this.saving) return this.w.applying
    return this.picker ? this.w.choose : this.qr ? this.w.qrTitle : this.headingText
  }

  @Watch('blocked')
  syncNavigation() {
    this.$emit('blocked', this.blocked)
  }
  @Watch('context')
  @Watch('agent')
  @Watch('panelOrigin')
  resetView() {
    if (!this.showing) this.stopSwitching()
    if (this.main && !this.blocked) return
    this.dismiss()
    this.draft = address(null)
    this.go('main')
  }
  @Watch('data.revision')
  cancelStaleForm() {
    if (this.view === 'form' || this.picker || this.keyboard || this.question) this.resetView()
  }
  @Watch('ready')
  cancelUnsafe(ready: boolean) {
    if (
      !ready &&
      !this.saving &&
      (this.picker || this.keyboard || this.question || this.view === 'add' || this.view === 'form')
    ) {
      this.resetView()
    }
  }
  beforeDestroy() {
    this.stopSwitching()
    this.dismiss()
    this.account = emptyUser()
    this.$emit('blocked', false)
  }
  go(view: View) {
    if (view !== 'add') this.account = emptyUser()
    this.view = view
    const content = this.$refs.content as HTMLElement | undefined
    if (content) content.scrollTop = 0
  }
  stopSwitching() {
    clearTimeout(this.settle)
    this.switching = false
  }
  select(tab: Section) {
    if (this.blocked || !this.showing || tab === this.tab) return
    if (!this.visited.includes(tab)) this.visited.push(tab)
    if (this.panel) {
      // Reuse compositor layers across a burst of tab changes, not across pages.
      clearTimeout(this.settle)
      this.switching = true
      this.settle = setTimeout(this.stopSwitching, 680)
    }
    this.tab = tab
  }
  back() {
    if (this.blocked) return
    this.go(this.view === 'add' ? 'users' : 'main')
  }
  escape() {
    if (this.saving) return
    if (this.blocked) this.dismiss()
    else this.back()
  }
  dismiss() {
    this.dialogRevision++
    this.picker = false
    this.keyboard = null
    this.onInput = undefined
    this.qr = ''
    this.headingText = ''
    this.message = ''
    this.onConfirm = undefined
    this.question = false
  }
  notice(title: string, message: string, confirm?: () => void) {
    this.dismiss()
    this.headingText = title
    this.message = message
    this.onConfirm = confirm
    this.question = !!confirm
  }
  accept() {
    const run = this.onConfirm
    this.dismiss()
    if (this.editable) run?.()
  }
  input(options: Keyboard, save: (value: string) => void) {
    if (!this.editable) return
    this.dismiss()
    this.keyboard = options
    this.onInput = save
  }
  acceptKey(value: string) {
    const save = this.onInput
    this.dismiss()
    if (this.editable) save?.(value)
  }
  showQr(url: string) {
    if (this.showing && this.remote.providers.some(s => s.url && s.url === url)) this.qr = url
  }
  choose() {
    if (this.editable && this.link.available) this.picker = true
  }
  details() {
    if (this.staticMode) this.form(this.link.mode === 'usblink' ? 'usblink' : 'static')
    else this.go('info')
  }
  form(mode: 'static' | 'usblink') {
    this.targetMode = mode
    this.draft = address(
      mode === 'usblink' && this.link.mode !== 'usblink' ? this.data.presets : this.link.draft
    )
    this.go('form')
  }
  editField(key: AddressKey) {
    if (this.link.protected) return
    this.input(
      {
        mode: 'ip',
        title: this.w[key],
        hint: this.w.edit,
        value: this.draft[key],
        max: key === 'dns' ? 64 : 15
      },
      value => {
        this.draft[key] = value.trim()
      }
    )
  }
  guard() {
    if (!this.editable || !this.link.available) return false
    if (!this.link.protected) return true
    this.notice(this.w.network, this.w.protectedLink)
    return false
  }
  chooseMode(mode: Mode) {
    this.dismiss()
    if (!this.choices.includes(mode) || !this.editable) return
    if (mode === this.link.mode) {
      if (this.staticMode) this.details()
      return
    }
    if (!this.guard()) return
    if (mode === 'static' || mode === 'usblink') {
      if (this.wifi && (!this.link.ssid || this.link.mode === 'hotspot')) {
        this.notice(this.w.static, this.w.noLink)
      } else this.form(mode)
    } else if (mode === 'hotspot') {
      this.input({ mode: 'text', title: this.w.apName, max: 32 }, name => {
        if (!validSsid(name)) return this.notice(this.w.apName, this.w.invalidName)
        this.password(name, password =>
          this.confirmChange({ action: 'hotspot', ssid: name, password, kind: 'wifi' }, name)
        )
      })
    } else this.confirmChange({ action: 'mode', kind: this.kind, mode }, this.modeName(mode))
  }
  password(ssid: string, done: (password: string) => void) {
    this.input(
      { mode: 'password', title: this.w.wifi + ' ' + this.w.password, hint: ssid, max: 63 },
      value => {
        if (!validPassword(value)) this.notice(this.w.password, this.w.passwordHint)
        else done(value)
      }
    )
  }
  connect(item: Hotspot) {
    if (!this.wifi || !this.showNetworks || !this.data.networks.includes(item) || !this.editable) {
      return
    }
    const { ssid, security } = item
    if (ssid === this.link.ssid) return this.details()
    if (!this.guard()) return
    if (security === 'unsupported') return this.notice(ssid, this.w.unsupported)
    const request = (password: string) =>
      this.confirmChange({ action: 'connect', kind: 'wifi', ssid, password, security }, ssid)
    if (security === 'open') request('')
    else this.password(ssid, request)
  }
  confirmChange(command: Change, title: string) {
    if (!this.guard()) return
    const warning =
      command.action === 'connect' && command.security === 'open'
        ? this.w.openWarning
        : this.w.warning
    this.notice(title, warning, () => this.perform(command))
  }
  scan() {
    if (this.editable && this.wifi && this.link.available && this.showNetworks) {
      this.perform({ action: 'scan', kind: 'wifi' })
    }
  }

  openUsers() {
    if (!this.editable) return
    this.go('users')
    this.refresh()
  }
  editUser(field: UserField) {
    const name = field === 'username'
    this.input(
      {
        mode: name ? 'text' : 'password',
        title: this.w[field],
        hint: field === 'password' ? this.w.minimum : '',
        max: name ? 64 : 128,
        value: this.account[field]
      },
      value => {
        this.account[field] = name ? value.trim() : value
      }
    )
  }
  removeUser(username: string) {
    if (
      !this.editable ||
      this.lastUser ||
      username === this.currentUser ||
      !this.users.includes(username)
    ) {
      return
    }
    this.notice(this.w.remove + ' · ' + username, this.w.forget, () =>
      this.perform({ action: 'delete', username })
    )
  }
  submit() {
    if (this.footerDisabled) return
    if (this.view === 'users') {
      this.account = emptyUser()
      this.go('add')
    } else if (this.view === 'add') {
      const { username, password, confirmPassword } = this.account
      if (
        !/^[A-Z0-9][\w.-]{0,63}$/i.test(username) ||
        this.users.includes(username) ||
        password.length < 8 ||
        password !== confirmPassword
      ) {
        return this.notice(this.w.create, this.w.accountHint)
      }
      this.notice(this.w.create, username, () =>
        this.perform({ action: 'add', username, password })
      )
    } else if (this.dirty) {
      if (!validAddress(this.draft)) return this.notice(this.w.ipTitle, this.w.invalid)
      this.confirmChange(
        { action: 'address', kind: this.kind, mode: this.targetMode, address: address(this.draft) },
        this.w.apply
      )
    } else this.refresh()
  }
  async perform(command: NetworkOperation) {
    if (!this.editable) return
    const account = command.action === 'add' || command.action === 'delete'
    if (account) this.account = emptyUser()
    const result = await this.execute(command)
    if (!this.showing || result === 'aborted') return
    if (command.action !== 'scan') this.go(account ? 'users' : 'main')
    if (result === 'ok') {
      if (!account && command.action !== 'scan') this.notice(this.w.network, this.w.operation)
      return
    }
    const message =
      result === 'protected'
        ? this.w.protectedLink
        : result === 'busy'
          ? this.w.busy
          : result === 'stale'
            ? this.w.disconnected
            : account
              ? this.w.accountFailed
              : result === 'unsupported'
                ? this.w.unsupported
                : this.w.problem
    this.notice(account ? this.w.users : this.w.network, message)
  }
}
</script>

<style lang="scss" src="./network.scss"></style>
