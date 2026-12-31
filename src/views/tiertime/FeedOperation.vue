<template>
  <v-dialog
    v-if="row && (system || channel)"
    :value="true"
    :transition="false"
    max-width="580"
    content-class="tt-feed-popup"
    :retain-focus="false"
    :persistent="pending || operating"
    @input="!$event && close()"
  >
    <section
      class="tt-pad feed-sheet"
      role="dialog"
      aria-modal="true"
      :aria-label="title"
      @keydown.esc.stop="close"
    >
      <header
        ><h2>{{ title }}</h2
        ><button
          type="button"
          :disabled="pending || operating"
          @click="close"
          >{{ words.close }}</button
        ></header
      >
      <div class="feed-ops">
        <div
          v-if="system"
          class="feed-buffer-state"
          >{{ summary }}</div
        >
        <div
          v-else-if="channel"
          class="feed-channel-state"
          >{{ stateLabel }}<br />{{ words.buffer }}{{ presence(channel.buffer) }} · {{ words.inlet
          }}{{ presence(channel.inlet) }}</div
        >
        <div class="feed-illumination">
          <div
            v-for="point in points"
            :key="point.key"
            ><span>{{ words[point.label] }}</span><strong>{{ reading(point.sensor) }}</strong></div
          >
        </div>
        <div
          v-if="system && !row.manual"
          class="feed-actions feed-sources"
        >
          <button
            v-for="(ch, i) in row.channels"
            :key="ch.name"
            type="button"
            :data-source="ch.name"
            :disabled="!sourceScript(ch.name)"
            @click="selectSource(ch.name, i)"
            >{{ channelTitle(i) }} · {{ ch.active && material ? material : words.notSet }}</button
          >
        </div>
        <div
          v-if="system"
          class="feed-actions"
        >
          <button
            v-if="row.feedMode === 'manual' || row.feedMode === 'auto'"
            type="button"
            data-buffer-action="mode"
            :disabled="pending || operating"
            @click="$emit('guide')"
            >{{ words.feedMode }}</button
          >
          <button
            :key="toggle"
            type="button"
            :data-buffer-action="toggle"
            :disabled="!build(toggle)"
            @click="control(toggle)"
            >{{ words[toggle] }}</button
          >
          <button
            v-if="showCut"
            type="button"
            data-buffer-action="cut"
            :disabled="!build('cut')"
            @click="control('cut')"
            >{{ words.cut }}</button
          >
        </div>
        <div
          v-else
          class="feed-actions"
        >
          <button
            v-for="action in actions"
            :key="action"
            type="button"
            :data-feed="action"
            :disabled="!script(action)"
            @click="run(action)"
            >{{ words[action] }}</button
          >
        </div>
        <small v-if="reason">{{ reason }}</small>
      </div>
    </section>
  </v-dialog>
</template>
<script lang="ts">
import { Component, Watch } from 'vue-property-decorator'
import BufferControl from './BufferControl'
import { numberValue, record } from './controls'
import {
  cutContext,
  needsCut,
  routeCommand,
  routeCommands,
  sensorFor,
  sensorValue,
  type RouteAction
} from './feeds'
import { panelSession } from './panelSession'

const prefix = 'filament_light_sensor '
@Component
export default class FeedOperation extends BufferControl {
  get channel() {
    return this.row?.channels.find(c => c.name === this.target.feeder)
  }
  get title() {
    if (this.system) return this.words.bufferName.replace('%1', String(this.target.tool + 1))
    return this.row && this.channel
      ? this.channelTitle(this.row.channels.indexOf(this.channel))
      : '—'
  }
  get stateLabel() {
    const state = this.channel?.state
    const w = this.words
    const states: Record<string, string> = {
      empty: w.empty,
      insert: w.insert,
      ready: w.ready,
      buffered: w.buffered,
      active: w.active,
      runout: w.runout,
      init: w.init,
      retract: w.retracting,
      error: w.error
    }
    return state && Object.hasOwn(states, state) ? states[state] : state || '—'
  }
  presence(raw: unknown) {
    const on = sensorValue(raw)
    return on === undefined ? this.words.unknown : on ? this.words.present : this.words.absent
  }
  get points() {
    const row = this.row
    if (!row) return []
    const state = this.channels
    const lights = Object.keys(state)
      .filter(key => key.startsWith(prefix))
      .map(key => ({ name: key.slice(prefix.length), reading: record(state[key]) }))
    if (this.system) {
      return [
        {
          key: 'runout',
          label: 'outletLux' as const,
          sensor: sensorFor(lights, row.name, 'runout')?.name
        }
      ]
    }
    return (['buffer', 'inlet'] as const).map(key => ({
      key,
      label: key === 'buffer' ? ('bufferLux' as const) : ('inletLux' as const),
      sensor: sensorFor(lights, row.name, key, this.target.feeder)?.name
    }))
  }
  get scope() {
    return this.points.map(p => p.sensor ?? '').join('|')
  }
  @Watch('scope', { immediate: true })
  reportLights() {
    if (panelSession.active) {
      this.$emit('optics', {
        lights: this.points.flatMap(p => (p.sensor ? [p.sensor] : [])),
        readingsOnly: true
      })
    }
  }
  reading(sensor?: string) {
    if (!sensor || !this.live) return '—'
    const { lightScope, channels, ready } = panelSession.status
    if (panelSession.active && (!ready || !lightScope?.includes(sensor))) return '—'
    const value = numberValue(
      record((panelSession.active ? channels : this.machine)[prefix + sensor]).lux
    )
    return value == null ? '—' : value.toFixed(2) + ' lx'
  }
  get actions(): RouteAction[] {
    const ch = this.channel
    const init =
      ch && !ch.error && sensorValue(ch.inlet) === true && sensorValue(ch.buffer) === false
    return [init ? 'prepare' : 'reset', 'selectSource', 'retract']
  }
  get reason() {
    if (this.system) return this.systemReason
    const row = this.row
    const f = this.channel
    const w = this.words
    if (!this.live) return w.offline
    if (!row || !f || !f.state) return w.waiting
    if (this.script('retract')) return f.errorText
    const reason = !row.powered
      ? w.off
      : row.busy
        ? w.busy
        : this.printing
          ? w.printing
          : needsCut(row, f)
            ? w.cutFirst
            : row.error || f.error || row.mode === 'error'
              ? w.alarm
              : row.mode !== 'work'
                ? w.disabledBuffer
                : row.jam
                  ? w.jam
                  : !sensorValue(f.inlet) && !sensorValue(f.buffer)
                    ? w.none
                    : w.sequence
    return [f.errorText, reason].filter(Boolean).join('\n')
  }
  script(action: RouteAction) {
    const row = this.row
    if (
      !panelSession.status.ready ||
      !this.feedAllowed ||
      !row ||
      !this.channel ||
      !this.actions.includes(action) ||
      document.hidden ||
      !this.supports(routeCommands[action]) ||
      !this.tools.includes(row.tool) ||
      (this.singleTool && row.tool !== 0)
    ) {
      return
    }
    return routeCommand(row, this.target.feeder, action, this.cut)
  }
  async run(action: RouteAction) {
    const check = action === 'retract' && this.cut && this.cut === cutContext(this.row)
    const result = await this.runChecked(
      () => this.script(action),
      this.title +
        ' · ' +
        this.words[action] +
        '?\n' +
        (check ? this.words.cutHint + '\n' : '') +
        this.ui.feedConfirm
    )
    if (result) this.$emit('cut', '')
  }
  @Watch('channel')
  @Watch('row')
  checkTarget() {
    if (!this.row || (!this.system && !this.channel)) this.exit()
  }
  close() {
    if (!this.pending && !this.operating) this.exit()
  }
  exit() {
    this.abortBuffer()
    this.cancelConfirmation()
    this.$emit('close')
  }
  visibility() {
    if (document.hidden) this.exit()
  }
  mounted() {
    this.checkTarget()
    document.addEventListener('visibilitychange', this.visibility)
  }
  beforeDestroy() {
    document.removeEventListener('visibilitychange', this.visibility)
    this.$emit('optics', null)
  }
}
</script>
<style lang="scss">
.v-dialog.tt-feed-popup {
  margin: 16px;
  border-radius: 16px;
  max-height: calc(100dvh - 32px);
  box-shadow: none;
}
.tt-pad.feed-sheet {
  background: var(--panel);
  color: var(--text);
  padding: 17px;
  font-family: 'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif;
  border: 1px solid var(--border);
  border-radius: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  line-height: 23px;
  font-size: 16px;
  max-height: calc(100dvh - 32px);
  overflow-wrap: anywhere;
  > header {
    display: flex;
    align-items: center;
    gap: 12px;
    h2 {
      flex: 1;
      font-weight: 400;
      font-size: 26px;
    }
    button {
      width: 112px;
      flex: none;
    }
  }
  button {
    min-height: 64px;
    font-size: 22px;
    padding: 4px 8px;
    font-weight: 400;
    line-height: 1.2;
    white-space: normal;
    touch-action: manipulation;
  }
  .feed-buffer-state {
    white-space: pre-line;
  }
  .feed-ops {
    overflow: auto;
    overscroll-behavior: contain;
    display: grid;
    gap: 12px;
    small {
      font-size: 14px;
      line-height: 20px;
      white-space: pre-wrap;
    }
  }
  .feed-illumination,
  .feed-actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  .feed-illumination {
    gap: 12px;
    > div:only-child {
      grid-column: 1/-1;
    }
    span {
      display: block;
      color: var(--muted);
    }
    strong {
      display: block;
      font-size: 24px;
      font-weight: 400;
      line-height: 34px;
      margin-top: 5px;
    }
  }
  @media (max-width: 500px), (max-height: 450px) {
    padding: 12px;
    gap: 8px;
    button {
      font-size: 18px;
      min-height: 52px;
    }
    > header h2 {
      font-size: 21px;
    }
    > header button {
      width: 94px;
    }
    .feed-illumination strong {
      font-size: 20px;
    }
  }
}
</style>
