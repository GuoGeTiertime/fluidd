<template>
  <section
    class="tt-screen tt-device"
    :lang="$i18n.locale"
    :class="{
      'tt-mobile': isMobileViewport,
      'tt-phone': phone,
      'tt-phone-setup': phoneSetup,
      'tt-working': !!panel && !localPanel,
      'tt-local-panel': localPanel,
      'tt-deep': !!panel && deep && !fixedNavigation,
      'tt-portrait': !landscape,
      'tt-landscape': landscape
    }"
  >
    <panel-waiting
      v-if="inSettings && updateCheck"
      class="pref-checking"
      :title="updateCheck.title"
      :message="updateCheck.message"
      back=""
      @close="updateCheck = null"
    />
    <panel-waiting
      v-if="calibrationProgress.view && panel && !temperatureFault"
      class="calibration-operation"
      :title="calibrationProgress.view.title"
      :message="calibrationProgress.view.message"
      :error="calibrationProgress.view.failed"
      :back="calibrationProgress.view.back"
      :locked="!calibrationProgress.view.back"
      @close="calibrationProgress.view.close()"
    />
    <panel-waiting
      v-if="nozzleProgress.view && panel && !temperatureFault"
      class="nozzle-operation"
      :title="nozzleProgress.view.title"
      :message="nozzleProgress.view.message"
      :locked="nozzleProgress.view.locked"
      :error="nozzleProgress.view.failed"
      :retry="nozzleProgress.view.retry"
      :back="nozzleProgress.view.done"
      :wide="landscape"
      @close="nozzleProgress.view.choose(false)"
      @accept="nozzleProgress.view.choose(false)"
      @retry="nozzleProgress.view.choose(true)"
    />
    <spool-counter
      v-if="available && printActive"
      @updated="noteRevision++"
    />
    <panel-waiting
      v-if="restartTarget || restartError"
      error
      primary
      :wide="landscape"
      :title="jobWords.confirmRestart"
      :message="
        restartError
          ? jobWords.failed
          : restartTarget?.firmware
            ? jobWords.askFirmware
            : jobWords.askKlipper
      "
      :cancel="restartTarget ? jobWords.cancel : ''"
      :back="jobWords.ok"
      @close="clearRestart"
      @accept="confirmRestart"
    />
    <panel-waiting
      v-else-if="result && result.state === 'error' && !temperatureFault && !away"
      :title="jobWords.failedPrint"
      :message="$typedState.printer.printer.print_stats?.message || ''"
      :back="jobWords.ok"
      error
      primary
      @accept="acknowledgeError"
      @close="result = null"
    />
    <print-result
      v-else-if="result && !temperatureFault && !away"
      :key="result.state"
      :job="result"
      :current="jobState"
      :idle="idle"
      :wide="landscape"
      @close="result = null"
    />
    <panel-waiting
      v-if="waitingForPrint"
      :title="homeDetail === 'pause' ? jobWords.pause : jobWords.resume"
      :message="transitionError || (homeDetail === 'pause' ? jobWords.pausing : jobWords.resuming)"
      :error="!!transitionError"
      :back="jobWords.ok"
      @close="clearTransition"
    />
    <dashboard-dialog
      v-else-if="homeDetail === 'feed' && !away"
      :title="jobWords.feedDetails"
      :back="jobWords.returnToPage"
      :action="jobWords.feedControls"
      :disabled="!maintenance.materials"
      @close="homeDetail = null"
      @action="openFeedControls"
      ><span class="feed-fault">{{ feedFault || jobWords.noAlerts }}</span></dashboard-dialog
    >
    <dashboard-dialog
      v-else-if="homeDetail === 'status' && !away"
      :title="jobWords.status"
      :back="jobWords.returnToPage"
      :compact-action="startRequest?.phase === 'unknownStart'"
      :action="retryAction || (startRequest?.phase === 'unknownStart' ? jobWords.checkStatus : '')"
      @action="retryAction ? retryConnection() : checkPrintStart()"
      @close="dismissStatus"
      >{{ statusDetails }}</dashboard-dialog
    >
    <dashboard-dialog
      v-else-if="homeDetail === 'stop' && !away"
      :title="jobWords.stopTitle"
      :back="jobWords.keep"
      :danger="jobWords.confirmStop"
      :disabled="!canStop || stopJob !== currentJob"
      @close="homeDetail = null"
      @danger="confirmStop"
      >{{ jobWords.stopHint }}</dashboard-dialog
    >
    <dashboard-dialog
      v-else-if="homeDetail && !away"
      :title="homeDetail === 'log' ? jobWords.log : jobWords.fullName"
      :back="jobWords.returnToPage"
      :messages="
        homeDetail === 'log' ? (messages.length ? messages : [jobWords.emptyLog]) : undefined
      "
      @close="homeDetail = null"
      ><template v-if="homeDetail === 'filename'">{{
        startRequest?.file || $typedState.printer.printer.print_stats?.filename || '—'
      }}</template></dashboard-dialog
    >
    <print-settings
      v-if="adjusting || (keepAdjust && currentJob && !temperatureFault)"
      :active="adjusting"
      :class="{ 'tt-stowed': !adjusting }"
      :inert="adjusting ? null : ''"
      :aria-hidden="!adjusting"
      :wide="landscape"
      @close="dialog = null"
    />
    <printer-connection
      v-if="phoneSetup"
      class="phone-setup"
      wizard
      @done="finishConnection"
    />
    <setup-wizard
      v-if="canSetup"
      :key="setupSession"
      :wide="landscape"
      @open="deviceSetup = true"
      @close="finishSetup"
    />
    <screen-navigation
      v-if="!settingUp"
      v-show="fixedNavigation || (!adjusting && (!panel || !deep))"
      :class="{ 'tt-nav-parked': fixedNavigation && !!panel && deep }"
      :aria-hidden="adjusting || (!!panel && deep)"
      :motion="!!panel"
      :settings="inSettings"
      :network="inNetwork"
      :offline="!socketReady"
      :files="inFiles"
      :blocked="
        adjusting ||
        (!!panel && deep) ||
        heaterWarning ||
        !!calibrationProgress.view ||
        preparing ||
        !!restartTarget ||
        restartError ||
        !!homeDetail ||
        !!result ||
        (inSettings && (settingsBlocked || !!updateCheck)) ||
        (inNetwork && navigationBlocked)
      "
      :can-maintain="canOpen('maintenance')"
      @home="dialog = null"
      @manage="!panel && openDialog('maintenance')"
      @settings="!inSettings && openDialog('settings')"
      @file="!inFiles && openDialog('files')"
      @network="!inNetwork && openDialog('network')"
    />
    <files-page
      v-if="
        inFiles || (keepFiles && !settingUp && !printActive && !startPending && !temperatureFault)
      "
      :class="{ 'tt-stowed': !inFiles }"
      :active="inFiles"
      :inert="inFiles ? null : ''"
      :aria-hidden="!inFiles"
      :wide="landscape"
      :launch-pending="startPending"
      @submit-print="launchPrint"
    />
    <maintenance
      v-if="!settingUp && (panel || retainMenu)"
      v-show="!!panel || !sleepMenu"
      :key="panel || 'motion'"
      :start="panel || 'motion'"
      :active="!!panel"
      :class="{ 'tt-stowed': !panel }"
      :inert="!panel || calibrationProgress.view ? '' : null"
      :aria-hidden="!panel"
      :landscape="landscape"
      :preheat="!!panel && openPreheat"
      :heater="panel ? heaterKey : ''"
      :tool="panel === 'materials' ? selectedTool : null"
      @note="noteRevision++"
      @model-files="openDialog('files')"
      @submit-model="launchPrint($event, true)"
      @deep="deep = $event"
      @exit="dialog = null"
    />
    <settings-page
      v-if="!settingUp && settingsVisited"
      v-show="inSettings || (localPanel && !sleepSettings)"
      :class="{ 'tt-stowed': !inSettings }"
      :active="inSettings"
      :mobile="phone"
      :landscape="landscape"
      :name="deviceName"
      :scheme="scheme"
      :inert="inSettings && !updateCheck ? null : ''"
      :aria-hidden="!inSettings"
      :setup-now="!!setupSession"
      @blocked="settingsBlocked = $event"
      @scheme="selectScheme"
      @checking="updateCheck = $event"
      @setup="resetSetup"
    />
    <network-page
      v-if="!settingUp && networkVisited"
      v-show="inNetwork || (localPanel && !sleepNetwork)"
      :class="{ 'tt-stowed': !inNetwork }"
      :active="inNetwork"
      :panel="localPanel"
      :landscape="landscape"
      :inert="inNetwork ? null : ''"
      :aria-hidden="!inNetwork"
      @blocked="navigationBlocked = $event"
    />
    <controller-home
      v-if="!settingUp && !available && !away"
      :wide="landscape"
      :name="deviceName"
      :label="controllerLabel"
      :service="stalled || !socketReady"
      :restart="!!restartKey && !restarting"
      :inert="homeDetail || restartTarget || restartError ? '' : null"
      :aria-hidden="!!homeDetail || !!restartTarget || restartError"
      @details="homeDetail = 'status'"
      @network="openDialog('network')"
      @files="openDialog('files')"
      @restart="askRestart"
    />
    <div
      v-else-if="!settingUp && available && (!away || (localPanel && (!printActive || adjusting)))"
      v-show="!away || !sleepHome"
      class="tt-home"
      :class="{
        'tt-printing': jobVisible,
        'tt-stowed': away,
        'has-notice': jobVisible && !!taskMessage
      }"
      :inert="away || heaterWarning || !!homeDetail || !!result ? '' : null"
      :aria-hidden="away || heaterWarning || !!homeDetail || !!result"
    >
      <header class="tt-header">
        <h1 :title="deviceName">{{ deviceName }}</h1>
        <span
          class="tt-connection"
          :class="{ connected: available }"
          role="status"
        >
          {{
            stalled
              ? labels.stale
              : available
                ? jobVisible && !landscape
                  ? jobWords.printerOnline
                  : labels.online
                : labels.offline
          }}
        </span>
        <button
          type="button"
          class="tt-key tt-light"
          :aria-label="labels.light"
          :title="labels.light"
          :aria-pressed="light && light.value > 0 ? 'true' : 'false'"
          :disabled="!canToggleLight"
          @click="toggleLight"
        >
          <screen-icon :src="icons.light" />
        </button>
      </header>

      <div class="tt-content">
        <print-status
          :active="liveHome"
          :available="available"
          :print-active="jobVisible"
          :landscape="landscape"
          :temperature-alert="temperatureAlert"
          :feed-fault="feedFault"
          :model="model"
          :latest="taskMessage"
          :start-notice="startNotice"
          :pending-file="preparing && startRequest ? startRequest.file : ''"
          @fault="homeDetail = 'feed'"
          @log="homeDetail = 'log'"
          @filename="homeDetail = 'filename'"
          @details="homeDetail = 'status'"
        />
        <temperature-panel
          :key="noteRevision"
          :active="liveHome"
          :available="available"
          :landscape="landscape"
          :print-active="jobVisible"
          :can-feed="maintenance.materials"
          :feed-fault="feedFault"
          @fault="homeDetail = 'feed'"
          @open="openDialog('temperature', $event)"
          @material="selectMaterial"
        />
        <button
          v-if="jobVisible && !landscape && taskMessage"
          type="button"
          class="tt-task-notice"
          :class="{
            'task-fault': temperatureFault || !!feedFault || !!startNotice,
            'task-starting': preparing
          }"
          @click="
            homeDetail = temperatureFault || startNotice ? 'status' : feedFault ? 'feed' : 'log'
          "
          ><span aria-hidden="true">ⓘ</span
          ><span>{{ jobWords.info }} · {{ taskMessage }}</span></button
        >
      </div>

      <div class="tt-actions">
        <template v-if="jobVisible">
          <button
            type="button"
            class="tt-key tt-main"
            :class="{ 'starting-pause': preparing }"
            :disabled="
              !available || preparing || printPending || (printerPaused && temperatureFault)
            "
            @click="printerPaused && feedFault ? (homeDetail = 'feed') : togglePrint()"
          >
            <screen-icon
              :src="
                printerPaused && feedFault
                  ? icons.warning
                  : printerPaused
                    ? icons.resume
                    : icons.pause
              "
            />{{
              preparing && !landscape
                ? jobWords.startingPause
                : printerPaused && feedFault
                  ? jobWords.viewFault
                  : pauseLabel
            }}
          </button>
          <button
            type="button"
            class="tt-key tt-cancel"
            :disabled="!canStop"
            @click="askStop"
          >
            <screen-icon :src="icons.stop" />{{ landscape ? labels.stopped : labels.stopJob }}
          </button>
          <button
            type="button"
            class="tt-key"
            :disabled="!canOpen('adjust')"
            @click="openDialog('adjust')"
          >
            <screen-icon :src="icons.adjust" />{{ labels.printSettings }}
          </button>
          <button
            type="button"
            class="tt-key"
            @click="homeDetail = 'log'"
          >
            <screen-icon :src="icons.log" />{{ labels.log }}
          </button>
        </template>
        <template v-else>
          <button
            type="button"
            class="tt-key tt-main"
            :aria-label="labels.selectFile"
            :title="labels.selectFile"
            :disabled="!idle || temperatureFault"
            @click="openDialog('files')"
          >
            <screen-icon
              v-if="landscape"
              :src="icons.file"
            /><template v-else>{{ labels.selectFile }}</template>
          </button>
          <button
            type="button"
            class="tt-key"
            :aria-label="landscape ? labels.temperature : labels.preheat"
            :title="labels.temperature"
            :disabled="!canOpen('temperature')"
            @click="openDialog('temperature', '', !landscape)"
          >
            <screen-icon
              v-if="landscape"
              :src="icons.heating"
            /><template v-else>{{ labels.preheat }}</template>
          </button>
          <button
            v-if="landscape"
            type="button"
            class="tt-key"
            :aria-label="labels.material"
            :title="labels.feeding"
            :disabled="!maintenance.materials"
            @click="selectMaterial()"
          >
            <screen-icon :src="icons.material" />
          </button>
          <button
            type="button"
            class="tt-key"
            :aria-label="labels.maintenance"
            :title="labels.maintenance"
            :disabled="!canOpen('maintenance')"
            @click="openDialog('maintenance')"
          >
            <screen-icon
              v-if="landscape"
              :src="icons.maintenance"
            /><template v-else>{{ labels.maintenance }}</template>
          </button>
        </template>
      </div>
    </div>
    <panel-dialog
      v-if="prompt"
      variant="confirm"
      :title="prompt.title || ui.queryTitle"
      :message="prompt.message"
      :cancel="
        prompt.buttons?.length === 1 && prompt.buttons[0].value
          ? ''
          : prompt.buttons?.find(item => !item.value)?.text || ui.cancel
      "
      :accept="prompt.buttons?.find(item => item.value)?.text || ui.confirm"
      @close="finishPrompt(false)"
      @accept="finishPrompt(true)"
    />
    <panel-waiting
      v-if="heaterWarning"
      :key="heaterConfirmation ? 'confirm-off' : 'temperature-alert'"
      error
      primary
      danger
      :wide="landscape"
      :title="heaterConfirmation ? jobWords.confirmRestart : labels.temperature"
      :message="heaterConfirmation ? labels.confirmOff : temperatureAlert"
      :back="$t('app.general.btn.heaters_off').toString()"
      :cancel="jobWords.cancel"
      @close="dialog = null"
      @accept="turnOffHeaters"
    />
  </section>
</template>

<script lang="ts">
import { Component, Mixins, Provide, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import BrowserMixin from '@/mixins/browser'
import ToolheadMixin from '@/mixins/toolhead'
import type { ConfirmOptions } from '@/plugins/confirm'
import type { CalibrationProgress } from './CalibrationControl'
import { readScheme, saveScheme, type Scheme } from './colorScheme'
import { maintenanceTabs, type Section } from './controls'
import { feedFaultText } from './feedFault'
import { controllerNotice, heaterTitle, sensorNotices } from './homeStatus'
import material from './icons/filament.svg'
import file from './icons/file.svg'
import log from './icons/file_black.svg'
import heating from './icons/heater.svg'
import light from './icons/light.svg'
import maintenance from './icons/maint.svg'
import pause from './icons/pause.svg'
import resume from './icons/resume.svg'
import adjust from './icons/settings.svg'
import stop from './icons/stop.svg'
import warning from './icons/warning.svg'
import { jobSample, appendMessages, changedPrompt } from './jobMessages'
import { screenLabels } from './labels'
import Maintenance from './Maintenance.vue'
import type { NozzleProgress } from './nozzleProgress'
import PanelDialog from './PanelDialog.vue'
import { panelLabels } from './panelLabels'
import { isPanel, panelSession } from './panelSession'
import { finishPhoneSetup, isPhone, needsPhoneSetup } from './phoneSetup'
import { firstThermalIssue } from './printer'
import { printLabels } from './printParameters'
import { finishedPrint, type JobState } from './printResult'
import PrintStartMixin from './PrintStartMixin'
import PrintStatus from './PrintStatus.vue'
import ScreenIcon from './ScreenIcon.vue'
import ScreenNavigation from './ScreenNavigation.vue'
import SpoolCounter from './SpoolCounter'
import TemperaturePanel from './TemperaturePanel.vue'

type Dialog =
  | 'temperature'
  | 'feeding'
  | 'maintenance'
  | 'adjust'
  | 'settings'
  | 'network'
  | 'files'

@Component({
  components: {
    Maintenance,
    PanelDialog,
    PrintStatus,
    SpoolCounter,
    ScreenIcon,
    ScreenNavigation,
    PrintResult: () => import('./PrintResult.vue'),
    PanelWaiting: () => import('./PanelWaiting.vue'),
    ControllerHome: () => import('./ControllerHome.vue'),
    DashboardDialog: () => import('./DashboardDialog.vue'),
    FilesPage: () => import('./FilesPage.vue'),
    NetworkPage: () => import('./NetworkPage.vue'),
    SettingsPage: () => import('./SettingsPage.vue'),
    PrinterConnection: () => import('./PrinterConnection.vue'),
    SetupWizard: () => import('./SetupWizard.vue'),
    TemperaturePanel,
    PrintSettings: () => import('./PrintSettings.vue')
  }
})
export default class TiertimeScreen extends Mixins(PrintStartMixin, ToolheadMixin, BrowserMixin) {
  dialog: Dialog | null = null
  readonly icons = {
    file,
    log,
    material,
    heating,
    light,
    maintenance,
    pause,
    resume,
    adjust,
    stop,
    warning
  }
  deep = false
  selectedTool: number | null = null
  noteRevision = 0
  settingsVisited = false
  networkVisited = false
  settingsBlocked = false
  updateCheck: { title: string; message: string } | null = null
  navigationBlocked = false
  scheme: Scheme = 'classic'

  homeDetail: 'feed' | 'status' | 'log' | 'filename' | 'stop' | 'pause' | 'resume' | null = null
  transitionError = ''
  private transitionTimer?: ReturnType<typeof setTimeout>
  private transitionId = 0
  get waitingForPrint() {
    return this.homeDetail === 'pause' || this.homeDetail === 'resume'
  }
  clearTransition() {
    this.transitionId++
    clearTimeout(this.transitionTimer)
    this.transitionError = ''
    if (this.waitingForPrint) this.homeDetail = null
  }

  @Watch('printerPaused')
  transitionFeedback() {
    if (this.waitingForPrint && this.printerPaused === (this.homeDetail === 'pause')) {
      this.clearTransition()
    }
  }

  async togglePrint() {
    const resume = this.printerPaused
    const state = this.$typedState.printer.printer.print_stats?.state
    if (
      !this.currentJob ||
      this.printPending ||
      this.homeDetail ||
      document.hidden ||
      state !== (resume ? 'paused' : 'printing') ||
      (resume && (this.temperatureFault || this.feedFault))
    ) {
      return
    }
    const request = ++this.transitionId
    this.homeDetail = resume ? 'resume' : 'pause'
    this.transitionError = ''
    this.transitionTimer = setTimeout(() => this.clearTransition(), 120000)
    try {
      const sent = resume
        ? SocketActions.printerPrintResume({ suppressError: true })
        : SocketActions.printerPrintPause({ suppressError: true })
      this.addConsoleEntry(resume ? 'RESUME' : 'PAUSE')
      await sent
    } catch {
      if (request !== this.transitionId) return
      clearTimeout(this.transitionTimer)
      this.transitionError = resume ? this.jobWords.resumeFailure : this.jobWords.failed
    }
  }

  result: JobState | null = null
  get jobState(): JobState | null {
    const stats = this.$typedState.printer.printer.print_stats
    if (!this.available || !stats?.filename) return null
    return {
      state: stats.state,
      file: stats.filename,
      id: JSON.stringify([
        this.$typedGetters['config/getTokenKeys'].userToken,
        this.$typedState.socket.connectionId,
        stats.filename
      ])
    }
  }
  @Watch('jobState')
  showResult(next: JobState | null, previous: JobState | null) {
    if (this.result && (this.result.id !== next?.id || this.result.state !== next.state)) {
      this.result = null
    }
    if (!finishedPrint(next, previous) || this.prompt || this.temperatureFault) return
    this.homeDetail = null
    if (this.dialog === 'adjust' || this.panel) this.dialog = null
    if (!this.away) this.result = next
  }
  acknowledgeError() {
    const failed = this.result
    this.result = null
    if (
      failed?.state !== 'error' ||
      !this.idle ||
      this.temperatureFault ||
      this.away ||
      document.hidden ||
      this.jobState?.id !== failed.id ||
      this.jobState.state !== 'error' ||
      this.printPending ||
      this.$typedState.printer.printer.virtual_sdcard?.is_active
    ) {
      return
    }
    this.sendGcode('SDCARD_RESET_FILE')
  }
  stopJob = ''
  get currentJob() {
    return this.printActive ? (this.jobState?.id ?? '') : ''
  }
  get canStop() {
    return !!this.currentJob && !this.printPending
  }
  @Watch('currentJob')
  discardStop() {
    this.clearTransition()
    if (this.homeDetail === 'stop') this.homeDetail = null
    this.stopJob = ''
  }
  askStop() {
    if (!this.canStop) return
    this.stopJob = this.currentJob
    this.homeDetail = 'stop'
  }
  confirmStop() {
    if (
      this.homeDetail !== 'stop' ||
      !this.canStop ||
      this.currentJob !== this.stopJob ||
      document.hidden
    ) {
      return
    }
    this.discardStop()
    SocketActions.printerPrintCancel()
    this.addConsoleEntry('CANCEL_PRINT')
  }
  messages: string[] = []
  private liveNotice = ''
  private history: string[] = []
  private logTimer?: ReturnType<typeof setTimeout>
  pageHidden = document.hidden
  onVisibility() {
    this.pageHidden = document.hidden
  }
  get liveHome() {
    return !this.away && !this.homeDetail && !this.pageHidden
  }
  get messageView() {
    if (this.pageHidden || this.away || !this.printActive) return null
    return this.homeDetail === 'log' ? 'log' : this.homeDetail ? null : 'notice'
  }
  @Watch('messageView')
  publishMessages() {
    clearTimeout(this.logTimer)
    this.logTimer = undefined
    if (!this.printActive) {
      this.liveNotice = ''
      this.messages = []
    } else if (this.messageView === 'log') {
      this.messages = this.history
    } else if (this.messageView === 'notice') {
      this.liveNotice = this.sample?.notice || ''
    }
  }
  get feedFault() {
    // The paused-job interlock remains valid behind the adjustment sheet.
    // Clearing it on each tap also changes the height of the covered card.
    if (!this.available || (this.away && !this.adjusting)) return ''
    return feedFaultText(this.$typedState.printer.printer, this.jobWords)
  }
  openFeedControls() {
    if (!this.maintenance.materials) return
    this.homeDetail = null
    this.selectMaterial()
  }
  launchPrint(file: string, calibration = false) {
    const allowed = calibration ? this.dialog === 'maintenance' && this.deep : this.inFiles
    if (
      !allowed ||
      !this.idle ||
      this.temperatureFault ||
      this.startPending ||
      !this.startSession ||
      document.hidden
    ) {
      return
    }
    this.dialog = null
    this.submitPrint(file)
  }

  get startNotice() {
    return this.startRequest ? this.jobWords[this.startRequest.phase] : ''
  }
  get jobVisible() {
    return this.printActive || this.preparing
  }
  dismissStatus() {
    this.homeDetail = null
    if (this.startRequest && !this.startPending) this.releaseStart()
  }
  get taskMessage() {
    return this.temperatureAlert || this.startNotice || this.feedFault || this.liveNotice
  }
  get jobWords() {
    return printLabels(this.$i18n.locale)
  }
  get sample() {
    if (!this.printActive) return null
    const printer = this.$typedState.printer.printer
    return jobSample(printer.print_stats, printer.display_status?.message)
  }
  @Watch('sample', { immediate: true })
  updateMessages(
    next: ReturnType<typeof jobSample> | null,
    previous?: ReturnType<typeof jobSample> | null
  ) {
    const reset = !next || next.file !== previous?.file
    if (reset) this.homeDetail = null
    const first = !this.history.length
    const updated = appendMessages(this.history, next, previous)
    if (updated === this.history && !reset && next?.notice === previous?.notice) return
    this.history = updated
    // Keep all ten transitions, but paint only the visible surface. A prompt,
    // pause, cancellation or operation flag is never held behind a progress line.
    if (reset || first || !this.localPanel || changedPrompt(next, previous)) {
      this.publishMessages()
    } else if (this.messageView && !this.logTimer) {
      this.logTimer = setTimeout(() => this.publishMessages(), 950)
    }
  }

  // Only the on-printer loopback panel resumes an unfinished setup. The same
  // route opened on a phone or PC should never claim the printer's first run.
  deviceSetup = false
  phoneSetup = false
  get settingUp() {
    return this.deviceSetup || this.phoneSetup
  }
  get canConnectPhone() {
    return (
      this.phone &&
      (!this.socketReady ||
        (this.idle &&
          !this.temperatureFault &&
          !this.$typedState.printer.printer.virtual_sdcard?.is_active))
    )
  }
  phonePending = false
  beforeMount() {
    this.phonePending = this.phone && needsPhoneSetup()
  }
  get connectionReady() {
    return this.phonePending && (!this.socketReady || this.printerState !== 'loading')
  }
  @Watch('connectionReady')
  decideConnection(ready: boolean) {
    if (!ready) return
    // Decide once, after the initial printer snapshot. Never open a wizard
    // over the result of a job that was already running when the route opened.
    this.phonePending = false
    this.phoneSetup = this.canConnectPhone && !this.away && !this.dialog && !this.result
  }
  // A remote print or a fault must not remain behind a connection form.
  get phoneSetupBlocked() {
    return this.phoneSetup && !this.canConnectPhone
  }
  @Watch('phoneSetupBlocked')
  closeConnection(blocked: boolean) {
    if (blocked) this.phoneSetup = false
  }
  finishConnection() {
    this.phoneSetup = false
    finishPhoneSetup()
  }
  setupChecked = false
  get setupSession() {
    return this.localPanel && window.location.hostname === '127.0.0.1' && this.startSession
      ? this.startSession + ':' + this.$typedState.socket.connectionId
      : ''
  }
  get canSetup() {
    if (
      !this.setupSession ||
      this.setupChecked ||
      this.temperatureFault ||
      this.printActive ||
      this.startPending ||
      this.$typedState.printer.printer.virtual_sdcard?.is_active
    ) {
      return false
    }
    return (
      this.settingUp ||
      (this.idle && !this.dialog && !this.homeDetail && !this.result && !this.prompt)
    )
  }
  @Watch('setupSession')
  resetSetupSession() {
    this.deviceSetup = false
    this.setupChecked = false
  }
  @Watch('canSetup')
  closeSetupWhenUnavailable() {
    if (!this.canSetup) this.deviceSetup = false
  }
  resetSetup() {
    if (!this.inSettings || !this.setupSession || !this.idle || this.temperatureFault) return
    this.dialog = null
    this.setupChecked = false
  }
  finishSetup() {
    this.deviceSetup = false
    this.setupChecked = true
  }

  get inSettings() {
    return this.dialog === 'settings'
  }

  get adjusting() {
    return this.dialog === 'adjust'
  }
  get inFiles() {
    return this.dialog === 'files'
  }

  get inNetwork() {
    return this.dialog === 'network'
  }
  get away() {
    return !!this.panel || this.inSettings || this.inNetwork || this.inFiles || this.adjusting
  }

  get themeKey() {
    return 'tt.scheme.' + this.$typedGetters['config/getTokenKeys'].userToken
  }

  @Watch('themeKey')
  restoreScheme() {
    this.scheme = readScheme(this.themeKey)
    document.documentElement.dataset.ttScheme = this.scheme
  }

  selectScheme(id: Scheme) {
    if (!this.inSettings) return
    this.scheme = saveScheme(this.themeKey, id)
    document.documentElement.dataset.ttScheme = this.scheme
  }

  menuVisited = false
  get retainMenu() {
    return (
      this.localPanel &&
      this.menuVisited &&
      this.available &&
      !this.printActive &&
      !this.temperatureFault
    )
  }
  @Watch('available')
  @Watch('printActive')
  @Watch('temperatureFault')
  clearMenu() {
    if (!this.available || this.printActive || this.temperatureFault) this.menuVisited = false
    // A newly started job or heater fault takes priority over an open settings or network form.
    if (
      (this.inSettings || this.inNetwork || this.inFiles) &&
      (this.printActive || this.temperatureFault)
    ) {
      this.dialog = null
    }
  }
  // Mount the compact controls once after the first home paint. Cached panes
  // do not start their own subscriptions or timers for live readings.
  private prepareMenu?: ReturnType<typeof setTimeout>
  @Watch('idle', { immediate: true })
  warmMenu() {
    clearTimeout(this.prepareMenu)
    if (!this.localPanel || !this.idle || this.menuVisited || this.dialog) return
    this.prepareMenu = setTimeout(() => {
      if (this.idle && this.localPanel && !this.dialog && !this.temperatureFault) {
        this.menuVisited = true
      }
    }, 180)
  }
  landscape = true
  private displayObserver?: ResizeObserver

  prompt: ConfirmOptions | null = null
  private resolvePrompt?: (ok: boolean) => void
  get ui() {
    return panelLabels(this.$i18n.locale)
  }

  @Provide('calibrationProgress') readonly calibrationProgress: CalibrationProgress = { view: null }
  @Provide('nozzleProgress') readonly nozzleProgress: NozzleProgress = { view: null }
  @Provide('confirmPanel') readonly confirmPanel = (options: ConfirmOptions) => this.ask(options)

  ask(options: ConfirmOptions): Promise<boolean> {
    if (options.signal?.aborted || this.prompt) return Promise.resolve(false)
    this.prompt = options
    return new Promise(resolve => {
      const cancel = () => this.finishPrompt(false)
      this.resolvePrompt = (accept: boolean) => {
        options.signal?.removeEventListener('abort', cancel)
        resolve(accept && !options.signal?.aborted)
      }
      options.signal?.addEventListener('abort', cancel, { once: true })
    })
  }

  finishPrompt(accept: boolean) {
    this.prompt = null
    this.resolvePrompt?.(accept)
    this.resolvePrompt = undefined
  }

  get offerPanelReload() {
    return (
      this.localPanel &&
      this.liveHome &&
      this.idle &&
      !this.settingUp &&
      !this.prompt &&
      !this.result &&
      !this.temperatureFault
    )
  }

  @Watch('offerPanelReload')
  @Watch('localPanel')
  applyDocumentMode() {
    document.documentElement.classList.toggle('tt-offer-reload', this.offerPanelReload)
    document.documentElement.classList.toggle('tt-panel-document', this.localPanel)
  }

  mounted() {
    // Vue creates the replacement route before destroying its predecessor.
    // Apply shared document styles after the previous screen has released them.
    this.applyDocumentMode()
    document.addEventListener('visibilitychange', this.onVisibility)
    this.restoreScheme()
    // Match the available panel, including when Fluidd's drawer is resized.
    this.displayObserver = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      this.landscape =
        width >= height && (width >= 760 || (this.phone && width >= 450 && height < 460))
    })
    this.displayObserver.observe(this.$el)
  }

  beforeDestroy() {
    this.clearTransition()
    clearTimeout(this.prepareMenu)
    document.removeEventListener('visibilitychange', this.onVisibility)
    clearTimeout(this.logTimer)
    clearTimeout(this.homeTimer)
    delete document.documentElement.dataset.ttScheme
    document.documentElement.classList.remove('tt-panel-document', 'tt-offer-reload')
    this.finishPrompt(false)
    this.displayObserver?.disconnect()
  }

  get phone() {
    return !this.localPanel && isPhone(this)
  }

  get fixedNavigation() {
    return this.localPanel && !this.landscape
  }

  get localPanel() {
    return isPanel(this.$route.query.panel)
  }

  // Reuse visited layouts through rapid switches. When the network view settles,
  // unused WPE layers can be released without throwing away the cached pages.
  sleepHome = false
  sleepSettings = false
  sleepMenu = false
  sleepNetwork = false
  keepFiles = false
  keepAdjust = false
  private homeTimer?: ReturnType<typeof setTimeout>
  @Watch('dialog', { immediate: true })
  homeFeed() {
    clearTimeout(this.homeTimer)
    if (!this.away) this.sleepHome = false
    if (this.panel) this.sleepMenu = false
    if (this.inSettings) this.sleepSettings = false
    if (this.inNetwork) this.sleepNetwork = false
    // Keep the first file screen briefly across Home, never across another tool.
    this.keepFiles = this.localPanel && (this.inFiles || (!this.dialog && this.keepFiles))
    this.keepAdjust = this.localPanel && (this.adjusting || (!this.dialog && this.keepAdjust))
    if (
      this.localPanel &&
      (this.away || this.networkVisited || this.keepFiles || this.keepAdjust)
    ) {
      this.homeTimer = setTimeout(() => {
        this.sleepHome = this.away
        if (!this.inFiles) this.keepFiles = false
        if (!this.adjusting) this.keepAdjust = false
        if (this.inNetwork) {
          this.sleepMenu = true
          this.sleepSettings = true
        } else {
          this.sleepNetwork = true
        }
      }, 750)
    }
    if (!this.panel && this.localPanel) {
      panelSession.show(this.adjusting && !this.pageHidden ? 'adjust' : 'main')
    }
  }

  get pauseLabel() {
    return this.printerPaused ? this.labels.resumeJob : this.labels.pauseJob
  }

  selectMaterial(tool?: number) {
    if (!this.maintenance.materials) return
    this.selectedTool = tool ?? null
    this.openDialog('feeding')
  }

  get labels() {
    return screenLabels(this.$i18n.locale)
  }

  get model(): number | undefined {
    const model = this.$typedState.printer.printer['gcode_macro VAR_MODEL']?.model
    return typeof model === 'number' ? model : undefined
  }

  get deviceName() {
    const name = this.$typedState.config.uiSettings.general.instanceName
    const modelName = this.$typedState.printer.printer['gcode_macro VAR_MODEL']?.name
    return name === this.$globals.APP_NAME && typeof modelName === 'string' && modelName
      ? modelName
      : name
  }

  heaterKey = ''
  openPreheat = false

  get panel(): Section | undefined {
    if (this.temperatureFault) return
    if (this.dialog === 'temperature') return 'thermal'
    if (this.dialog === 'feeding') return 'materials'
    if (this.dialog === 'maintenance') return 'motion'
  }

  get stalled() {
    return this.$typedState.socket.stalled
  }

  get available() {
    return this.socketReady && this.klippyReady && !this.stalled
  }

  get retryAction() {
    if (!this.localPanel || this.socketReady) return ''
    if (this.$typedState.socket.retry) return this.$t('app.general.btn.socket_retry_now').toString()
    return this.$typedState.socket.status === 'disconnected'
      ? this.$t('app.general.btn.socket_refresh').toString()
      : ''
  }
  retryConnection() {
    if (!this.retryAction || document.hidden) return
    this.homeDetail = null
    if (this.$typedState.socket.retry) this.$socket.retryNow()
    else window.location.reload()
  }
  get controllerLabel() {
    const info = this.$typedState.server.info
    if (!this.socketReady || this.stalled) return this.jobWords.serviceOffline
    if (!info.klippy_connected) return this.jobWords.controllerOffline
    return info.klippy_state === 'startup' ? this.jobWords.syncing : this.jobWords.controller
  }
  restarting = false
  get restartKey() {
    const server = this.$typedState.server.info
    const stats = this.$typedState.printer.printer.print_stats
    if (
      !this.socketReady ||
      this.stalled ||
      this.available ||
      this.away ||
      this.printPending ||
      stats?.state === 'printing' ||
      stats?.state === 'paused' ||
      this.$typedState.printer.printer.virtual_sdcard?.is_active ||
      !['shutdown', 'error', 'disconnected'].includes(server.klippy_state)
    ) {
      return ''
    }
    return JSON.stringify([
      this.$typedGetters['config/getTokenKeys'].userToken,
      this.$typedState.socket.connectionId,
      server.klippy_state
    ])
  }
  restartTarget: { key: string; firmware: boolean } | null = null
  restartError = false
  @Watch('restartKey')
  clearRestart() {
    this.restartTarget = null
    this.restartError = false
  }
  askRestart(firmware: boolean) {
    const key = this.restartKey
    if (
      !key ||
      this.restartTarget ||
      this.restarting ||
      this.homeDetail ||
      this.prompt ||
      document.hidden
    ) {
      return
    }
    this.restartTarget = { key, firmware }
  }
  async confirmRestart() {
    const target = this.restartTarget
    this.clearRestart()
    if (!target || target.key !== this.restartKey || this.restarting || document.hidden) return
    this.restarting = true
    try {
      const options = { suppressError: true }
      if (target.firmware) await SocketActions.printerFirmwareRestart(options)
      else await SocketActions.printerRestart(options)
    } catch {
      if (this.restartKey === target.key) this.restartError = true
    } finally {
      this.restarting = false
    }
  }
  get printActive() {
    // print_stats may arrive one update before idle_timeout changes to Printing.
    const job = this.$typedState.printer.printer.print_stats?.state
    return this.klippyReady && (job === 'printing' || job === 'paused')
  }

  get printPending() {
    return this.hasWait([
      this.$waits.onPrintCancel,
      this.$waits.onPrintResume,
      this.$waits.onPrintPause
    ])
  }

  get idle() {
    return (
      this.available &&
      !this.printActive &&
      !this.startPending &&
      !this.printerBusy &&
      this.printerState !== 'loading'
    )
  }

  get heaters() {
    return this.$typedGetters['printer/getHeaters']
  }

  get temperatureAlert() {
    const expected = this.$typedState.printer.printer.heaters?.available_heaters ?? []
    const issue = panelSession.active
      ? panelSession.status.issue
      : firstThermalIssue(this.heaters, expected, this.$typedState.printer.printer)
    if (!issue) return ''
    return heaterTitle(issue.key, this.jobWords) + ' · ' + this.jobWords[issue.reason]
  }
  get statusDetails() {
    // Reading and formatting the complete heater list is only necessary while the sheet is open.
    const words = this.jobWords
    if (!this.available) {
      return controllerNotice(
        this.controllerLabel,
        this.stalled || !this.socketReady ? '' : this.klippyStateMessage,
        words
      )
    }
    const stats = this.$typedState.printer.printer.print_stats
    const lines = this.temperatureFault
      ? sensorNotices(
          this.heaters,
          this.$typedState.printer.printer.heaters?.available_heaters ?? [],
          words,
          this.$typedState.printer.printer
        )
      : []
    if (this.startRequest) lines.push(this.startNotice + '\n' + this.startRequest.file)
    if (stats?.state === 'error') {
      lines.push([words.lastFailed, stats.filename, stats.message].filter(Boolean).join('\n'))
    }
    if (this.feedFault) lines.push(words.feedAttention + '\n' + this.feedFault)
    return lines.join('\n\n') || words.noAlerts
  }
  get temperatureFault() {
    return !!this.temperatureAlert
  }

  heaterConfirmation = ''
  get heaterWarning() {
    return this.dialog === 'temperature' && this.available && this.temperatureFault
  }
  get heaterKeyForConfirmation() {
    if (!this.heaterWarning) return ''
    return JSON.stringify([
      this.$typedGetters['config/getTokenKeys'].userToken,
      this.$typedState.socket.connectionId,
      this.temperatureAlert,
      this.jobState
    ])
  }
  @Watch('heaterKeyForConfirmation')
  invalidateHeaterChoice() {
    this.heaterConfirmation = ''
  }
  turnOffHeaters() {
    const key = this.heaterKeyForConfirmation
    if (!key || document.hidden || this.prompt) return
    if (this.heaterConfirmation !== key) {
      this.heaterConfirmation = key
      return
    }
    this.dialog = null
    this.heaterConfirmation = ''
    this.sendGcode('TURN_OFF_HEATERS')
  }

  get maintenance() {
    return maintenanceTabs({
      safe: this.available && !this.temperatureFault,
      idle: this.idle,
      activeJob: this.printActive,
      pending: this.startPending || this.printPending,
      hasExtruder: this.hasExtruder
    })
  }

  get light() {
    const pin = this.$typedGetters['printer/getPinByName']('LIGHT')
    return pin?.type === 'output_pin' && pin.controllable && pin.config?.static_value == null
      ? pin
      : undefined
  }

  get canToggleLight() {
    return (
      this.available &&
      !!this.light &&
      !this.light.disconnected &&
      Number.isFinite(this.light.value) &&
      !this.hasWait(this.$waits.onSetOutputPin + 'LIGHT')
    )
  }

  toggleLight() {
    const light = this.light
    if (!light || !this.canToggleLight) return
    const on = light.value > 0
    // Tiertime macros may also switch TOP_LIGHT. Fall back to the standard Fluidd pin command.
    const macro = on ? 'LIGHT_OFF' : 'LIGHT_ON'
    const command = this.$typedGetters['macros/getMacroByName'](macro)
      ? macro
      : 'SET_PIN PIN=LIGHT VALUE=' + (on ? 0 : light.scale)
    this.sendGcode(command, this.$waits.onSetOutputPin + 'LIGHT')
  }

  canOpen(dialog: Dialog) {
    if (this.startPending && dialog !== 'files') {
      return dialog === 'temperature' && this.temperatureFault
    }
    if (dialog === 'network') return this.socketReady || this.localPanel
    if (dialog === 'settings' || dialog === 'files') return this.socketReady
    if (!this.available) return false
    switch (dialog) {
      case 'temperature':
        return this.heaters.length > 0 || this.temperatureFault
      case 'feeding':
        return this.maintenance.materials
      case 'maintenance':
        return this.maintenance.motion
      case 'adjust':
        return this.printActive && !this.temperatureFault
    }
  }

  openDialog(dialog: Dialog, key = '', preheat = false) {
    if (!this.canOpen(dialog)) return
    this.deep = false
    this.heaterKey = key
    this.openPreheat = preheat
    if (dialog === 'settings') this.settingsVisited = true
    else if (dialog === 'network') this.networkVisited = true
    else this.menuVisited = dialog === 'maintenance'
    this.dialog = dialog
  }

  get dialogAllowed() {
    if (!this.dialog) return true
    if (this.inNetwork) return this.socketReady || this.localPanel
    if (this.dialog === 'settings' || this.inFiles) {
      return this.socketReady
    }
    if (this.dialog === 'temperature' || this.dialog === 'adjust') return this.canOpen(this.dialog)
    // Page visibility must not follow command availability during a job or a manual macro.
    return this.available && !this.temperatureFault
  }

  @Watch('temperatureFault')
  closeWarningWhenCleared(fault: boolean) {
    if (fault) this.result = null
    if (!fault && this.dialog === 'temperature') this.dialog = null
  }

  @Watch('dialogAllowed')
  closeInactiveDialog(allowed: boolean) {
    if (!allowed) this.dialog = null
  }
}
</script>

<style scoped lang="scss" src="./screen.scss"></style>
<style scoped>
.feed-fault {
  color: var(--red);
}
</style>
<style lang="scss" src="./colors.scss"></style>
<style>
/* Vuetify reserves a page scrollbar. Only the embedded panel scrolls inside its pages. */
html.tt-panel-document {
  overflow-y: hidden;
}
/* A persistent PWA reload prompt must never share the navigation or stop strip. */
html:not(.tt-offer-reload) .tt-panel-reload {
  display: none;
}
html.tt-panel-document .v-snack--bottom.v-snack--right {
  align-items: center;
  justify-content: center;
}
html.tt-panel-document .v-snack--bottom.v-snack--right .v-snack__wrapper {
  min-width: 0;
  max-width: min(500px, 100% - 32px);
}
html.tt-panel-document .v-snack--bottom.v-snack--right .v-snack__action button {
  min-height: 48px;
}
html.tt-panel-document .v-dialog__content {
  padding-bottom: clamp(64px, 8.6vh, 88px);
}
html.tt-panel-document .v-dialog:not(.v-dialog--fullscreen) {
  max-height: calc(100% - 32px);
}
.tt-confirm-panel.v-dialog {
  border-radius: 20px;
  box-shadow: none;
}
/* Leave Fluidd's floating emergency stop clear of Tiertime dialogs on phones. */
@media (max-width: 599.98px) {
  html:not(.tt-panel-document) .v-dialog:not(.v-dialog--fullscreen):has(> .tt-pad) {
    margin-block: 12px 64px;
    max-height: calc(100dvh - 76px);
  }
  html:not(.tt-panel-document) .v-dialog > :is(.feed-sheet, .tt-light-sheet, .light-calibration) {
    max-height: inherit;
  }
}
/* At smaller portrait heights keep the reserved space for emergency stop. */
@media (min-height: 960px), (min-width: 760px) and (orientation: landscape) {
  html.tt-panel-document .tt-confirm-panel.v-dialog {
    position: relative;
    top: clamp(32px, 4.3vh, 44px);
  }
}
</style>
