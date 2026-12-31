<template>
  <section
    v-if="profile"
    class="tt-setup"
    :class="{ wide }"
    :lang="locale"
  >
    <header>
      <h1>{{ t.welcome }}</h1>
      <span class="step-count">{{ step + 1 }} / 5</span>
    </header>
    <div
      class="setup-progress"
      aria-hidden="true"
      ><div :style="{ width: (step + 1) * 20 + '%' }"
    /></div>
    <div class="setup-body">
      <div class="setup-intro">
        <screen-icon :src="printerIcon" />
        <h2>{{ t.title }}</h2>
        <p>{{ t.hint }}</p>
      </div>
    </div>
    <footer>
      <button
        type="button"
        class="setup-next primary-key"
        :disabled="locked"
        @click="advance(step + 1)"
        >{{ t.start }}</button
      >
    </footer>
    <panel-dialog
      v-if="error"
      :title="t.welcome"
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
import { languageId } from './settingsLabels'
import { patchSetup, readProfile, type ScreenProfile } from './settingsProfile'
import locales from './setupLocales.json'

@Component({ components: { PanelDialog, ScreenIcon } })
export default class SetupWizard extends SettingsAccess {
  @Prop(Boolean) readonly wide!: boolean
  readonly printerIcon = printerIcon
  profile: ScreenProfile | null = null
  saving = false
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
    return !this.profile || this.saving || !!this.error || !this.canChange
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
    if (profile.setupStep !== 0) {
      this.$emit('close')
      return
    }
    this.profile = profile
    this.$emit('open')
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
      const updated = patchSetup(text, prior, next)
      if (!updated || !this.canChange || document.hidden) {
        this.error = this.words.changed
        return
      }
      await this.writeConfig(updated, signal)
      if (!this.current(session)) return
      const after = readProfile(await this.configText(signal))
      if (!this.current(session)) return
      if (after.sn !== prior.sn || after.setupStep !== next || after.language !== prior.language) {
        this.error = this.words.changed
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
  h1 {
    flex: 1;
    min-width: 0;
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
      opacity: 0.5;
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
  scrollbar-width: thin;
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
