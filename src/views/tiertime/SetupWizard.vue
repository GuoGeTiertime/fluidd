<template>
  <section
    v-if="profile"
    class="tt-setup"
    :class="{ wide }"
    :lang="locale"
  >
    <header>
      <div class="setup-path">
        <small v-if="canGoBack">{{ t.initial }}</small>
        <h1>{{ title }}</h1>
      </div>
      <span class="step-count">{{ step + 1 }} / 5</span>
      <button
        v-if="canGoBack"
        type="button"
        class="setup-back"
        :disabled="locked"
        @click="advance(step - 1)"
        >{{ t.back }}</button
      >
    </header>
    <div
      class="setup-progress"
      aria-hidden="true"
      ><div :style="{ width: (step + 1) * 20 + '%' }"
    /></div>
    <div
      :key="step"
      class="setup-body"
    >
      <setup-calibration
        v-if="step === 3"
        ref="calibration"
        :wide="wide"
        :profile="profile"
        :active="!saving && !error"
        @controls="calibration = $event"
      />
      <setup-wifi
        v-else-if="step === 2"
        :active="!saving && !error"
        :landscape="wide"
        :locale="locale"
        panel
        @blocked="wifiBlocked = $event"
      />
      <div
        v-else-if="step === 1"
        ref="list"
        class="setup-languages"
      >
        <button
          v-for="[id, name, tag] of languages"
          :key="tag"
          type="button"
          :lang="id"
          :aria-pressed="selected === tag"
          :class="{ 'primary-key': selected === tag }"
          :disabled="locked"
          @click="selected = tag"
          >{{ name }}</button
        >
      </div>
      <div
        v-else
        class="setup-intro"
      >
        <screen-icon :src="printerIcon" />
        <h2>{{ step === 4 ? t.completeTitle : t.title }}</h2>
        <p>{{ step === 4 ? t.completeHint : t.hint }}</p>
      </div>
    </div>
    <footer :class="{ shared: sharedCalibration }">
      <button
        type="button"
        class="setup-next"
        :class="{ 'primary-key': !sharedCalibration }"
        :disabled="locked"
        @click="advance(step === 4 ? 10000 : step + 1)"
        >{{ nextLabel }}</button
      >
      <button
        v-if="sharedCalibration"
        type="button"
        class="setup-cal-start primary-key"
        :disabled="!calibration?.enabled"
        @click="startCalibration"
        >{{ calibration?.label || t.begin }}</button
      >
    </footer>
    <panel-dialog
      v-if="error"
      :title="title"
      :message="error"
      :accept="ui.confirm"
      :cancel="ui.cancel"
      @accept="load"
      @close="$emit('close')"
    />
  </section>
</template>

<script lang="ts">
import { Component, Prop } from 'vue-property-decorator'
import printerIcon from './icons/setup-printer.svg'
import { localPanel } from './network'
import PanelDialog from './PanelDialog.vue'
import ScreenIcon from './ScreenIcon.vue'
import SettingsAccess from './settingsAccess'
import { languageId, languages } from './settingsLabels'
import { patchSetup, readProfile, type ScreenProfile } from './settingsProfile'
import type SetupCalibration from './SetupCalibration.vue'
import locales from './setupLocales.json'

@Component({
  components: {
    PanelDialog,
    ScreenIcon,
    SetupCalibration: () => import('./SetupCalibration.vue'),
    SetupWifi: () => import('./SetupWifi.vue')
  }
})
export default class SetupWizard extends SettingsAccess {
  @Prop(Boolean) readonly wide!: boolean
  readonly printerIcon = printerIcon
  readonly languages = languages
  selected: string = ''
  calibration: SetupCalibration['controls'] | null = null
  get sharedCalibration() {
    return this.wide && this.step === 3 && !this.calibration?.done
  }
  get canGoBack() {
    return this.step > 0 && this.step < 4
  }
  get nextLabel() {
    if (this.step === 4) return this.t.finish
    if (this.step === 3 && !this.calibration?.done) return this.t.skip
    return this.step === 0 ? this.t.start : this.step === 1 ? this.t.save : this.t.next
  }
  startCalibration() {
    if (this.step === 3 && !this.locked && this.calibration?.enabled) {
      const view = this.$refs.calibration as SetupCalibration | undefined
      view?.start()
    }
  }
  get title() {
    if (this.step === 4) return this.t.completion
    if (this.step === 3) return this.t.calibrate
    return this.step === 2 ? this.t.wifi : this.step === 1 ? this.t.language : this.t.welcome
  }
  profile: ScreenProfile | null = null
  saving = false
  wifiBlocked = false
  error = ''
  private readonly lifetime = new AbortController()
  get step() {
    return this.profile?.setupStep ?? 0
  }
  get locale() {
    return languageId(this.profile?.language || this.$i18n.locale)
  }
  get t() {
    return locales[this.locale]
  }
  get locked() {
    return (
      !this.profile ||
      this.saving ||
      !!this.error ||
      this.wifiBlocked ||
      !!this.calibration?.blocked ||
      !this.canChange
    )
  }
  current(session: string) {
    return (
      !!session &&
      this.connection === session &&
      !this.lifetime.signal.aborted &&
      window.location.hostname === '127.0.0.1' &&
      localPanel(true, window.location.origin, this.$typedState.config.apiUrl) &&
      this.safe &&
      !this.printing &&
      !this.machine.virtual_sdcard?.is_active &&
      this.machine.print_stats?.state !== 'paused'
    )
  }
  mounted() {
    this.load()
  }
  beforeDestroy() {
    this.lifetime.abort()
  }
  private show(profile: ScreenProfile) {
    if (![0, 1, 2, 3, 4].includes(profile.setupStep ?? -1)) {
      this.$emit('close')
      return
    }
    this.calibration = null
    this.wifiBlocked = false
    this.profile = profile
    this.selected = languages.find(([id]) => id === this.locale)?.[2] ?? 'en_US'
    this.$emit('open')
    if (this.step === 1) {
      this.$nextTick(() => {
        const list = this.$refs.list as HTMLElement | undefined
        const selected = list?.querySelector('button[aria-pressed="true"]')
        selected?.scrollIntoView({ block: 'nearest' })
      })
    }
  }
  async load() {
    const session = this.connection
    if (this.saving || !this.current(session)) return
    this.saving = true
    try {
      const profile = readProfile(await this.configText(this.lifetime.signal))
      if (!this.current(session)) return
      this.error = ''
      this.show(profile)
    } catch {
      // Printers without a ScreenQML settings file stay on the normal dashboard.
      if (this.current(session)) this.$emit('close')
    } finally {
      this.saving = false
    }
  }
  async advance(next: number) {
    const prior = this.profile
    const session = this.connection
    if (!prior || this.locked || !this.current(session) || document.hidden) return
    this.saving = true
    const signal = this.lifetime.signal
    try {
      const text = await this.configText(signal)
      if (!this.current(session)) return
      const language = prior.setupStep === 1 && next === 2 ? this.selected : undefined
      const updated = patchSetup(text, prior, next, language)
      if (!updated || !this.canChange || document.hidden) {
        this.error = this.words.changed
        return
      }
      await this.writeConfig(updated, signal)
      if (!this.current(session)) return
      const after = readProfile(await this.configText(signal))
      if (!this.current(session)) return
      if (
        after.sn !== prior.sn ||
        after.setupStep !== next ||
        after.language !== (language ?? prior.language)
      ) {
        this.error = this.words.changed
        return
      }
      if (language) {
        // Apply Fluidd's usual locale preference. Only the panel document
        // restarts, never the printer or Klipper.
        await this.$typedDispatch('config/onLocaleChange', languageId(language))
        if (this.current(session)) {
          if (document.hidden) this.show(after)
          else window.location.reload()
        }
        return
      }
      this.show(after)
    } catch {
      if (this.current(session)) this.error = this.words.saveError
    } finally {
      this.saving = false
    }
  }
}
</script>
<style scoped lang="scss">
.tt-setup {
  grid-area: 1/1/-1/-1;
  min-height: 0;
  min-width: 0;
  display: grid;
  grid-template-rows: 64px 4px minmax(0, 1fr) 80px;
  gap: 16px;
  padding: 12px 24px 24px;
  background: var(--bg);
  color: var(--text);
  contain: layout paint;
  font-size: 20px;
  header,
  footer {
    display: flex;
    gap: 16px;
    align-items: center;
  }
  .setup-path {
    flex: 1;
    min-width: 0;
    small {
      color: var(--muted);
      display: block;
      font-size: 14px;
      margin-bottom: 4px;
    }
    h1,
    small {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }
  .setup-back {
    height: 100%;
    width: clamp(78px, 20vw, 112px);
  }
  h1 {
    font-weight: 600;
    font-size: 24px;
    line-height: 1.25;
    margin: 0;
  }
  .step-count {
    color: var(--muted);
    font-size: 18px;
  }
  button {
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 12px;
    min-width: 0;
    font: inherit;
    font-size: 22px;
    padding: 0 12px;
    overflow-wrap: anywhere;
    &:disabled {
      opacity: 0.42;
    }
    &.primary-key {
      background: var(--blue);
      color: var(--on-blue);
      font-weight: 600;
      border: none;
    }
  }
  footer {
    margin-right: calc(16.6667vw - 24px);
    button {
      height: 100%;
      flex: 1;
    }
  }
  &.wide footer.shared {
    width: min(760px, calc(100% - 100px));
    .setup-next {
      flex: 0 0 38%;
    }
  }
  &.wide footer {
    width: min(440px, calc(100% - 100px));
    justify-self: end;
    margin: 0;
  }
}
.setup-progress {
  background: var(--raised);
  div {
    height: 100%;
    background: var(--blue);
  }
}
.setup-body {
  min-height: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
  scrollbar-width: none;
  &::-webkit-scrollbar {
    display: none;
  }
}
.setup-languages {
  display: grid;
  width: min(600px, 100%);
  gap: 12px;
  grid-auto-rows: 64px;
}
.setup-intro {
  margin: auto 0;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 24px;
  line-height: 1.4;
  .tt-symbol {
    height: 96px;
    width: 96px;
    color: var(--blue);
  }
  h2 {
    margin: 0;
    font-size: 28px;
    font-weight: 400;
  }
  p {
    color: var(--muted);
    margin: 0;
  }
}
@media (max-height: 540px), (max-width: 480px) {
  .tt-setup {
    padding: 8px 12px;
    grid-template-rows: 52px 4px minmax(0, 1fr) 64px;
    gap: 10px;
    footer {
      margin-right: 16.6667vw;
    }
    h1,
    button {
      font-size: 17px;
    }
  }
  .setup-intro {
    gap: 14px;
    font-size: 17px;
    .tt-symbol {
      width: 68px;
      height: 68px;
    }
    h2 {
      font-size: 22px;
    }
  }
}
</style>
