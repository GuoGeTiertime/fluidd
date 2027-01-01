<template>
  <section
    class="tt-settings"
    :class="{ 'connecting-phone': mobile && tab === 'connect' }"
    :aria-label="words.title"
  >
    <header
      class="pref-header"
      :inert="overlay ? '' : null"
    >
      <template v-if="subpage">
        <div
          ><small>{{ words.path }}</small
          ><h1>{{ words[mode === 'main' ? 'general' : mode] }}</h1></div
        >
        <button
          type="button"
          class="pref-back"
          @click="mode = 'main'"
          >{{ words.back }}</button
        >
      </template>
      <div v-else><h1>{{ words.title }}</h1><small>{{ words.subtitle }}</small></div>
    </header>
    <nav
      class="pref-tabs"
      :inert="overlay ? '' : null"
      :aria-label="words.title"
    >
      <button
        v-for="id in tabs"
        :key="id"
        type="button"
        :data-setting="id"
        :aria-pressed="tab === id"
        :disabled="saving"
        @click="tab = id"
        >{{ id === 'connect' ? connectLabel : words[id] }}</button
      >
    </nav>

    <div
      class="pref-page"
      :inert="overlay ? '' : null"
    >
      <div
        v-show="main"
        :inert="main ? null : ''"
        :aria-hidden="!main"
        class="pref-cards"
      >
        <settings-row
          class="pref-identity"
          :heading="name"
          :detail="profile?.sn || ''"
          :disabled="!connection || saving"
          @click="rename = true"
        />
        <settings-row
          class="pref-lang"
          :heading="words.language"
          :detail="languageName"
          :disabled="saving"
          @click="language = true"
        />
        <settings-row
          class="pref-style"
          :heading="words.appearance"
          :detail="words[scheme]"
          @click="mode = 'appearance'"
        />
        <settings-row
          class="pref-cam"
          :heading="words.camera"
          toggle
          :checked="lastCameraState"
          :disabled="saving"
          @click="askFor('camera')"
        />
        <settings-row
          class="pref-photo"
          :heading="words.capture"
          :detail="capture.state.active ? words.capturing : ''"
          @click="mode = 'capture'"
        />
        <settings-row
          class="pref-report"
          :heading="words.diagnostic"
          toggle
          :checked="profile?.bugReport"
          :disabled="saving"
          @click="askFor('bugReport')"
        />
        <settings-row
          class="pref-online"
          :heading="words.online"
          toggle
          :checked="profile?.online"
          :disabled="saving"
          @click="askFor('online')"
        />
        <settings-row
          class="pref-storage"
          :heading="words.device"
          :detail="words.maintenance"
          @click="mode = 'device'"
        />
      </div>

      <section
        v-if="tab === 'general' && mode === 'appearance'"
        class="settings-scroll pref-colours"
      >
        <button
          v-for="id in schemes"
          :key="id"
          type="button"
          class="scheme-choice"
          :data-scheme="id"
          :aria-pressed="id === scheme"
          @click="$emit('scheme', id)"
        >
          <span aria-hidden="true">{{ id === scheme ? '✓' : '' }}</span>{{ words[id] }}
        </button>
      </section>
      <settings-device
        v-if="active && tab === 'general' && mode === 'device'"
        :capturing="capture.state.active"
        @detail="deviceDetail = $event"
      />
      <settings-camera
        v-if="active && tab === 'general' && mode === 'capture'"
        :status="capture.state"
        :wide="landscape"
        :interval="interval"
        :duration="duration"
        :preferred="preferredCamera"
        @select="preferredCamera = $event"
        @time="setTime"
        @start="startCapture"
        @stop="capture.stop()"
      />
      <settings-readout
        v-if="visited.info"
        v-show="tab === 'info'"
        :active="active && tab === 'info'"
        :inert="tab === 'info' ? null : ''"
        :aria-hidden="tab !== 'info'"
      />
      <settings-logs
        v-if="visited.logs"
        v-show="tab === 'logs'"
        :active="active && tab === 'logs'"
        :inert="tab === 'logs' ? null : ''"
        :aria-hidden="tab !== 'logs'"
      />
      <printer-connection
        v-if="mobile && active && tab === 'connect'"
        :blocked="
          capture.state.active || pending || printing || machine.print_stats?.state === 'paused'
        "
      />
      <settings-update
        v-if="visited.update"
        v-show="tab === 'update'"
        :active="active && tab === 'update'"
        :saving="saving"
        :inert="tab === 'update' ? null : ''"
        :aria-hidden="tab !== 'update'"
        @checking="$emit('checking', $event)"
        @reset="askFor('wizard')"
      />
    </div>

    <text-pad
      v-if="rename"
      :wide="landscape"
      :initial="name"
      @close="rename = false"
      @apply="saveName"
    />
    <div
      v-if="deviceDetail"
      class="pref-detail-shade"
    >
      <section
        ref="detailBox"
        class="pref-detail-box"
        tabindex="-1"
        role="dialog"
        aria-modal="true"
        :aria-label="deviceDetail.title"
        @keydown.esc.stop.prevent="deviceDetail = null"
      >
        <h2>{{ deviceDetail.title }}</h2>
        <p tabindex="0">{{ deviceDetail.text }}</p>
        <button
          type="button"
          @click="deviceDetail = null"
          >{{ words.close }}</button
        >
      </section>
    </div>
    <section
      v-if="language"
      ref="languageList"
      class="tt-pad pref-languages"
      :class="{ 'pref-wide': landscape }"
      tabindex="-1"
      role="dialog"
      aria-modal="true"
      :aria-label="words.chooseLang"
      @keydown.esc.prevent.stop="language = false"
    >
      <h2>{{ words.chooseLang }}</h2>
      <p>{{ words.langHint }}</p>
      <div class="settings-scroll">
        <button
          v-for="[id, label] in languages"
          :key="id"
          type="button"
          :lang="id"
          :class="{ 'main-key': id === languageId }"
          :aria-pressed="id === languageId ? 'true' : 'false'"
          @click="selectLanguage(id)"
          >{{ label }}</button
        >
      </div>
      <button
        type="button"
        @click="language = false"
        >{{ words.cancel }}</button
      >
    </section>
    <panel-dialog
      v-if="question"
      :title="
        words[
          question.key === 'bugReport'
            ? 'diagnostic'
            : question.key === 'wizard'
              ? 'reset'
              : question.key
        ]
      "
      :message="question.text"
      :accept="words.ok"
      :cancel="words.cancel"
      variant="operation"
      :disabled="!canChange || saving"
      @close="question = null"
      @accept="accept"
    />
    <panel-dialog
      v-if="notice"
      :title="words.title"
      :message="notice"
      :accept="words.close"
      variant="reading"
      @close="notice = ''"
      @accept="notice = ''"
    />
  </section>
</template>
<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import { schemes, type Scheme } from './colorScheme'
import connectionLabels from './connectionLocales.json'
import PanelDialog from './PanelDialog.vue'
import SettingsAccess, { readOnly } from './settingsAccess'
import { createCapture, readFrame, type Camera } from './settingsCamera'
import SettingsCamera from './SettingsCamera.vue'
import SettingsDevice from './SettingsDevice.vue'
import { languageId, languages } from './settingsLabels'
import SettingsLogs from './SettingsLogs.vue'
import {
  matchesChange,
  namePattern,
  patchProfile,
  readProfile,
  settingInt,
  type Preference,
  type ScreenProfile
} from './settingsProfile'
import SettingsReadout from './SettingsReadout.vue'
import SettingsRow from './SettingsRow.vue'
import SettingsUpdate from './SettingsUpdate.vue'
import TextPad from './TextPad.vue'

const tabs = ['general', 'info', 'logs', 'update'] as const
const phoneTabs = ['connect', 'general', 'info', 'logs'] as const
type Tab = (typeof tabs)[number] | 'connect'
type Action = Preference | 'camera'
interface Question {
  key: Action
  text: string
  profile?: ScreenProfile
  cameraOn: boolean
  connection: string
}

@Component({
  components: {
    PanelDialog,
    PrinterConnection: () => import('./PrinterConnection.vue'),
    SettingsCamera,
    SettingsDevice,
    SettingsLogs,
    SettingsReadout,
    SettingsRow,
    SettingsUpdate,
    TextPad
  }
})
export default class SettingsPage extends SettingsAccess {
  @Prop({ type: Boolean, required: true }) readonly active!: boolean
  @Prop({ type: Boolean, required: true }) readonly landscape!: boolean
  @Prop({ type: String, required: true }) readonly name!: string
  @Prop({ type: String, required: true }) readonly scheme!: Scheme
  readonly schemes = schemes
  @Prop(Boolean) readonly mobile!: boolean
  @Prop(Boolean) readonly setupNow!: boolean
  get tabs() {
    return this.mobile ? phoneTabs : tabs
  }
  get connectLabel() {
    return connectionLabels[this.languageId].connect
  }
  @Watch('mobile', { immediate: true })
  chooseTabs() {
    if (this.mobile) this.tab = 'connect'
    else if (this.tab === 'connect') this.tab = 'general'
  }
  readonly languages = languages
  readonly allowedName = namePattern
  readonly capture = createCapture()
  tab: Tab = 'general'
  mode: 'main' | 'device' | 'capture' | 'appearance' = 'main'
  visited = { general: true, info: false, logs: false, update: false }
  language = false
  deviceDetail: { title: string; text: string; index: number } | null = null
  rename = false
  profile: ScreenProfile | null = null
  saving = false
  notice = ''
  question: Question | null = null
  interval = 30
  duration = 720
  preferredCamera = ''
  lastCameraState = false
  private changedTime = false
  private asking = 0
  private revision = 0
  private edit?: AbortController
  private loading?: AbortController
  private delay?: ReturnType<typeof setTimeout>

  get main() {
    return this.tab === 'general' && this.mode === 'main'
  }
  get subpage() {
    return this.tab === 'general' && this.mode !== 'main'
  }
  get overlay() {
    return this.language || !!this.deviceDetail
  }
  @Watch('overlay')
  blockSettings(active: boolean) {
    this.$emit('blocked', active)
  }
  @Watch('language')
  @Watch('deviceDetail')
  focusOverlay(_value: unknown, previous: boolean | { index: number } | null) {
    this.$nextTick(() => {
      if (!this.active) return
      const target = this.language
        ? this.$refs.languageList
        : this.deviceDetail
          ? this.$refs.detailBox
          : previous && typeof previous === 'object'
            ? this.$el.querySelectorAll('.device-details button')[previous.index]
            : this.$el.querySelector('.pref-lang')
      if (target instanceof HTMLElement) target.focus({ preventScroll: true })
    })
  }
  get languageId() {
    return languageId(this.$i18n.locale)
  }
  get languageName() {
    return languages.find(([id]) => id === this.languageId)?.[1] || '—'
  }
  get cameraService() {
    if (!this.active || !this.main) return
    const system = this.$typedState.server.system_info
    return system?.available_services?.includes('crowsnest')
      ? system.service_state?.crowsnest
      : undefined
  }
  get cameraOn() {
    return this.active && this.main ? this.cameraService?.active_state === 'active' : undefined
  }
  @Watch('cameraOn', { immediate: true })
  rememberCamera() {
    // Leaving the page should not repaint this switch or watch the hidden service.
    if (this.active && this.main) this.lastCameraState = !!this.cameraOn
  }
  get timeKey() {
    return 'tt.capture.' + this.$typedGetters['config/getTokenKeys'].userToken
  }

  @Watch('tab')
  markTab() {
    if (this.tab !== 'connect') this.visited[this.tab] = true
    this.dismiss()
  }
  @Watch('mode')
  @Watch('active')
  dismiss() {
    this.asking++
    this.deviceDetail = null
    this.language = false
    this.rename = false
    this.question = null
    this.notice = ''
  }

  get needsProfile() {
    return (
      this.active &&
      !!this.connection &&
      (this.tab === 'update' ||
        (this.tab === 'general' && this.mode !== 'device' && this.mode !== 'appearance'))
    )
  }

  mounted() {
    this.connectionChanged()
  }
  beforeDestroy() {
    if (this.overlay) this.$emit('blocked', false)
    this.disconnect()
  }

  disconnect() {
    this.revision++
    this.cancelRead()
    this.edit?.abort()
    this.edit = undefined
    this.dismiss()
    this.profile = null
    this.preferredCamera = ''
    this.saving = false
    this.capture.stop('cameraOffline')
    this.changedTime = false
    this.interval = 30
    this.duration = 720
  }
  @Watch('connection')
  connectionChanged() {
    this.disconnect()
    if (this.connection) {
      try {
        const text = localStorage.getItem(this.timeKey)
        if (text) {
          const [interval, duration] = text.split(',')
          this.interval = settingInt(interval, 3600, 30)
          this.duration = settingInt(duration, 10080, 720)
          this.changedTime = true
        }
      } catch {
        /* Optional per-device defaults. */
      }
      this.schedule()
    }
  }
  cancelRead() {
    clearTimeout(this.delay)
    this.loading?.abort()
    this.loading = undefined
  }
  get previewProfile() {
    return this.needsProfile && this.tab === 'general'
  }
  @Watch('previewProfile')
  schedule() {
    this.cancelRead()
    if (!this.previewProfile || this.saving) return
    // Rapid navigation has no disk/network side effects. A manual action can
    // still request a fresh profile immediately.
    this.delay = setTimeout(() => this.loadProfile(), this.profile ? 800 : 350)
  }

  async loadProfile() {
    if (!this.needsProfile || this.saving) return
    this.cancelRead()
    const job = new AbortController()
    this.loading = job
    try {
      const config = this.$typedState.files.rootFiles.config
      if (config && !config.some(f => f.path === 'screen.conf')) {
        this.profile = null
        return
      }
      const profile = readProfile(await this.configText(job.signal))
      if (job.signal.aborted || !this.needsProfile) return
      this.profile = profile
      if (!this.changedTime && !this.capture.state.active) {
        this.interval = profile.interval
        this.duration = profile.duration
      }
    } catch {
      if (!job.signal.aborted) this.profile = null
    } finally {
      if (this.loading === job) this.loading = undefined
    }
  }

  async saveName(name: string) {
    this.rename = false
    if (
      !this.active ||
      !this.connection ||
      !this.allowedName.test(name) ||
      this.saving ||
      this.name === name
    ) {
      return
    }
    await this.$typedDispatch('config/updateInstance', name)
  }
  async selectLanguage(id: string) {
    if (!this.language) return
    this.language = false
    if (
      !this.active ||
      !this.connection ||
      this.saving ||
      id === this.languageId ||
      !languages.some(([code]) => code === id)
    ) {
      return
    }
    await this.$typedDispatch('config/onLocaleChange', id)
  }

  async askFor(key: Action) {
    if (!this.active || this.saving || this.question) return
    if (!this.canChange) {
      this.notice = this.connection ? this.words.busy : this.words.notReady
      return
    }
    if ((key === 'wizard' || key === 'camera') && this.capture.state.active) {
      this.notice = this.words.captureBusy
      return
    }
    if (key === 'camera') {
      if (!this.cameraService) {
        this.notice = this.words.noCam
        return
      }
    }
    const session = this.connection
    const revision = this.revision
    const attempt = ++this.asking
    if (key === 'wizard' || (key !== 'camera' && !this.profile)) await this.loadProfile()
    if (
      !this.active ||
      session !== this.connection ||
      revision !== this.revision ||
      attempt !== this.asking ||
      this.overlay ||
      this.rename ||
      this.question ||
      !this.canChange ||
      (key === 'wizard' ? this.tab !== 'update' : !this.main)
    ) {
      return
    }
    if (key !== 'camera' && !this.profile) {
      this.notice = this.words.noProfile
      return
    }
    const text =
      key === 'camera'
        ? this.cameraOn
          ? this.words.cameraStop
          : this.words.cameraStart
        : key === 'bugReport'
          ? this.profile?.bugReport
            ? this.words.bugOff
            : this.words.bugOn
          : key === 'online'
            ? this.words.autoConfirm
            : this.setupNow
              ? this.words.openSetup
              : this.words.confirmReset
    this.question = {
      key,
      text,
      profile: this.profile || undefined,
      cameraOn: !!this.cameraOn,
      connection: session
    }
  }

  async accept() {
    const q = this.question
    this.question = null
    if (!q || this.saving || q.connection !== this.connection || !this.active || !this.canChange) {
      return
    }
    this.cancelRead()
    this.saving = true
    const rev = this.revision
    const edit = new AbortController()
    this.edit = edit
    const current = () =>
      this.active &&
      this.connection === q.connection &&
      !edit.signal.aborted &&
      this.revision === rev &&
      (q.key === 'wizard' ? this.tab === 'update' : this.main)
    try {
      if (q.key === 'camera') {
        if (!this.cameraService || q.cameraOn !== this.cameraOn || this.capture.state.active) {
          this.notice = this.words.changed
          return
        }
        if (q.cameraOn) await SocketActions.machineServicesStop('crowsnest')
        else await SocketActions.machineServicesStart('crowsnest')
        if (!current()) return
        await SocketActions.machineSystemInfo()
        if (current() && q.cameraOn === this.cameraOn) this.notice = this.words.cameraFailure
        return
      }
      if (!q.profile) return
      // Only an explicitly confirmed native option can update screen.conf.
      // Re-read before the write and verify the chosen value afterwards.
      const text = await this.configText(edit.signal)
      if (!current()) return
      const next = patchProfile(text, q.profile, q.key)
      if (!next || !this.canChange) {
        this.profile = readProfile(text)
        this.notice = this.words.changed
        return
      }
      await this.writeConfig(next, edit.signal)
      if (rev !== this.revision || edit.signal.aborted) return
      const saved = readProfile(await this.configText(edit.signal))
      if (rev !== this.revision || edit.signal.aborted) return
      this.profile = saved
      if (current()) {
        const verified = matchesChange(saved, q.profile, q.key)
        if (!verified) this.notice = this.words.saveError
        else if (q.key !== 'wizard') this.notice = this.words.savedHint
        else if (this.setupNow) this.$emit('setup')
        else this.notice = this.words.resetHint
      }
    } catch {
      if (current()) {
        this.notice = q.key === 'camera' ? this.words.cameraFailure : this.words.saveError
      }
    } finally {
      if (rev === this.revision) {
        this.saving = false
        this.edit = undefined
      }
    }
  }

  setTime(field: 'interval' | 'duration', value: number) {
    if (this.capture.state.active || !this.active || !this.connection) return
    if (field === 'interval') this.interval = settingInt(value, 3600, this.interval)
    else if (field === 'duration') this.duration = settingInt(value, 10080, this.duration)
    this.changedTime = true
    try {
      localStorage.setItem(this.timeKey, this.interval + ',' + this.duration)
    } catch {
      /* Current page only. */
    }
  }
  startCapture(camera: Camera) {
    const session = this.connection
    if (
      !this.active ||
      !session ||
      this.mode !== 'capture' ||
      this.tab !== 'general' ||
      this.saving
    ) {
      return
    }
    let createBase = false
    this.capture.start(
      {
        valid: () => this.connection === session,
        frame: readFrame,
        free: async first => {
          const dir = await this.directory(first ? 'gcodes' : 'gcodes/screenshots')
          if (dir.root_info.name !== 'gcodes' || dir.root_info.permissions !== 'rw') {
            throw Error('Unsupported folder')
          }
          if (first) createBase = !dir.dirs.some(d => d.dirname === 'screenshots')
          return dir.disk_usage.free
        },
        save: async (folder, filename, blob, first, signal) => {
          const ensureCurrent = () => {
            if (signal.aborted || session !== this.connection) throw Error('Stopped')
          }
          ensureCurrent()
          if (first) {
            if (createBase) {
              await SocketActions.serverFilesPostDirectory('gcodes/screenshots', readOnly)
            }
            ensureCurrent()
            await SocketActions.serverFilesPostDirectory('gcodes/' + folder, readOnly)
            ensureCurrent()
          }
          const file = new File([blob], filename, { type: blob.type })
          const { data } = await this.serverFilesUploadPost(file, folder, 'gcodes', false, {
            signal,
            timeout: 12000
          })
          if (data.item.root !== 'gcodes' || data.item.path !== folder + '/' + filename) {
            throw Error('Unexpected destination')
          }
        }
      },
      camera,
      this.interval,
      this.duration
    )
  }
}
</script>
<style lang="scss" src="./settings.scss"></style>
