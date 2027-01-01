<template>
  <section class="feed-overview">
    <header>
      <div>{{ w.spoolTitle.replace('%1', String(slots)) }}</div>
      <small :class="{ warn: !ready }">{{
        !live ? w.lastSaved + updated : ready ? w.online + updated : w.loading
      }}</small>
    </header>
    <div class="graph">
      <section
        v-for="group in shown"
        :key="group.key"
        class="feed-group"
        :class="{ manual: group.manual, live: group.active }"
      >
        <div class="tool-label">
          <screen-icon :src="nozzleIcon" />
          {{ w.nozzle.replace('%1', String(group.tool + 1)) }}
        </div>
        <div class="outlet-wire">
          <span>{{ w.use.replace('%1', group.active || '—') }}</span>
          <span
            class="signal"
            :class="lamp(group.outlet)"
            :aria-label="state(group.outlet)"
            role="img"
          ></span>
          <span>{{ w.outlet }}</span>
        </div>
        <button
          type="button"
          class="buffer-node"
          :class="{ issue: group.warning }"
          :disabled="locked"
          :data-buffer="group.key"
          @click="select(group, '', 'config')"
        >
          <span>{{ w.bufferName.replace('%1', String(group.index + 1)) }}</span>
          <span class="indicators">
            <span
              v-for="item in indicators"
              :key="item.key"
            >
              <span
                class="signal"
                :class="[item.key, lamp(group.indicators[item.key])]"
                role="img"
                :aria-label="flag(item.key, group.indicators[item.key])"
              ></span>
              {{ w[item.label] }}
            </span>
          </span>
        </button>
        <div class="branches">
          <div
            v-for="channel in group.routes"
            :key="channel.name"
            class="feed-branch"
            :class="{ inUse: channel.active, issue: channel.error, bypass: channel.bypass }"
          >
            <button
              v-if="!group.manual"
              type="button"
              :data-channel="channel.name"
              class="channel-node"
              :disabled="locked"
              @click="select(group, channel.name, 'route')"
            >
              <span class="channel-name"
                >{{ channel.error ? '! ' : '' }}{{ w.channel + channel.code
                }}{{ channel.error ? w.checkPath : '' }}</span
              >
              <span class="detectors">
                <span class="detector"
                  ><span>{{ w.bufferDiagram }}</span
                  ><i
                    class="signal"
                    :class="lamp(channel.buffer)"
                  ></i
                  ><span>{{ state(channel.buffer) }}</span></span
                >
                <i class="feed-wheel"></i>
                <span class="detector"
                  ><span>{{ w.inletDiagram }}</span
                  ><i
                    class="signal"
                    :class="lamp(channel.inlet)"
                  ></i
                  ><span>{{ state(channel.inlet) }}</span></span
                >
              </span>
              <span
                v-if="channel.bypass"
                class="locked-label"
                >{{ w.lockedChannel }}</span
              >
            </button>
            <button
              type="button"
              class="spool-node"
              :data-spool="channel.code"
              :disabled="locked"
              :aria-label="
                (channel.name || w.manualLabel) + ' · ' + (channel.note?.name || w.notSet)
              "
              @click="select(group, channel.name, 'edit')"
            >
              <screen-icon
                :src="spoolIcon"
                :style="{ color: channel.note?.color || '#40505e' }"
              />
              <span>{{ channel.note?.kind || channel.note?.name || w.notSet }}</span>
              <span :class="{ warn: (channel.note?.weight ?? 0) < 0 }">{{
                weight(channel.note?.weight)
              }}</span>
            </button>
          </div>
          <span
            v-if="!group.routes.length"
            class="waiting"
            >{{ w.waiting }}</span
          >
        </div>
      </section>
    </div>
    <footer>
      <div class="graph-hint">
        <span>{{ manual ? w.editManual : w.editAuto }}</span>
        <button
          v-if="groups.length > 2"
          type="button"
          class="graph-next"
          @click="nextGroup"
        >
          {{ groupPage + 1 }} / {{ Math.ceil(groups.length / 2) }}
        </button>
        <button
          v-if="canTurn"
          type="button"
          class="graph-turn"
          @click="turn"
        >
          {{ w.channels }}
        </button>
      </div>
      <button
        v-if="!landscape"
        type="button"
        class="main-key"
        :disabled="locked"
        @click="visible && !locked && $emit('sensors')"
        >{{ w.sensors }}</button
      >
    </footer>
  </section>
</template>
<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import ControlMixin from './ControlMixin'
import { binaryLamp, diagramLights, diagramPage, turnRoutes } from './feedDiagram'
import feedLocales from './feedLocales.json'
import { channelLabel, sensorValue, type BufferRow, type SpoolNote } from './feeds'
import nozzleIcon from './icons/feed_nozzle.svg'
import spoolIcon from './icons/feed_spool.svg'
import { panelSession } from './panelSession'
import ScreenIcon from './ScreenIcon.vue'
import { languageId } from './settingsLabels'

type FeedCard = { key: string; name: string; tool: number; manual: boolean }
@Component({ components: { ScreenIcon } })
export default class FeedOverview extends ControlMixin {
  @Prop({ type: Array, required: true }) readonly groups!: BufferRow[]
  @Prop({ type: Boolean, required: true }) readonly landscape!: boolean
  @Prop({ type: Boolean, required: true }) readonly active!: boolean
  @Prop({ type: Object, required: true }) readonly routeNotes!: Record<
    string,
    Record<string, SpoolNote>
  >
  @Prop({ type: Object, required: true }) readonly notes!: Record<number, SpoolNote>
  @Prop({ type: Number, required: true }) readonly tool!: number
  readonly nozzleIcon = nozzleIcon
  readonly spoolIcon = spoolIcon
  readonly indicators = [
    { key: 'jam', label: 'jamSensor' },
    { key: 'low', label: 'lowSensor' },
    { key: 'full', label: 'fullSensor' }
  ] as const
  hidden = document.hidden
  groupPage = 0
  pages: Record<string, number> = {}
  updated = '—'
  get w() {
    return feedLocales[languageId(this.$i18n.locale)]
  }
  get visible() {
    return this.active && !this.hidden
  }
  get locked() {
    // The whole diagram is inert while covered. Avoid restyling every
    // individual lamp and button just to hide and reveal the same path.
    return (
      this.hidden ||
      !this.live ||
      this.pending ||
      (!this.landscape && this.groups.some(r => r.busy))
    )
  }
  get ready() {
    return this.live && this.groups.every(row => !!row.mode)
  }
  get manual() {
    return this.groups.some(row => row.manual)
  }
  get slots() {
    return this.groups.reduce((n, row) => n + (row.manual ? 1 : row.channels.length), 0)
  }
  get current() {
    return this.groups.slice(this.groupPage * 2, this.groupPage * 2 + 2)
  }
  get canTurn() {
    return this.current.some(r => !r.manual && r.channels.length > 2)
  }
  nextGroup() {
    if (this.visible) this.groupPage = (this.groupPage + 1) % Math.ceil(this.groups.length / 2)
  }
  turn() {
    if (!this.visible) return
    this.pages = turnRoutes(this.current, this.pages)
  }
  get topology() {
    return JSON.stringify(
      this.groups.map(row => [
        row.key,
        row.tool,
        row.name,
        row.manual,
        row.channels.map(c => c.name)
      ])
    )
  }
  @Watch('tool')
  @Watch('topology', { immediate: true })
  follow() {
    const index = Math.max(
      0,
      this.groups.findIndex(r => r.tool === this.tool)
    )
    this.groupPage = Math.floor(index / 2)
    this.pages = {}
  }
  mounted() {
    document.addEventListener('visibilitychange', this.visibility)
  }
  visibility() {
    this.hidden = document.hidden
  }
  beforeDestroy() {
    document.removeEventListener('visibilitychange', this.visibility)
    this.$emit('overview', null)
  }
  get points() {
    return this.visible && this.live
      ? diagramLights(
          panelSession.active ? panelSession.status.channels : this.machine,
          this.current
        )
      : []
  }
  get graphLights() {
    if (!this.visible || !this.live || !panelSession.hasLights()) return null
    return this.points.flatMap((p, i) => {
      const row = this.current[i]
      const offset = diagramPage(row, this.pages[row.key]) * 2
      const bypass =
        !row.manual && row.channels.slice(offset, offset + 2).some(c => c.name === row.lockedFeeder)
      return [p.outlet, ...(bypass ? [p.inlet, p.buffer] : [])].flatMap(v => (v ? [v.name] : []))
    })
  }
  get selection() {
    return JSON.stringify(this.graphLights)
  }
  @Watch('selection', { immediate: true })
  reportScope() {
    this.$emit(
      'overview',
      this.graphLights ? { presenceOnly: true, lights: this.graphLights } : null
    )
  }
  get cards() {
    const scope = panelSession.active ? (panelSession.status.presenceScope ?? []) : undefined
    return this.current.map((row, i) => {
      const index = this.groupPage * 2 + i
      const live = this.live && !!row.mode
      const working = live && row.powered && row.mode === 'work'
      const current = row.channels.findIndex(c => c.active)
      const active = row.manual
        ? (working && row.outlet) || (live && row.filamentMode === 'transparent_manual')
          ? this.w.manualLabel
          : ''
        : working && current >= 0
          ? this.w.channel + channelLabel(row.tool, current)
          : ''
      const offset = diagramPage(row, this.pages[row.key]) * 2
      const optical = this.points[i]
      const routes = row.manual
        ? [
            {
              name: '',
              code: this.w.manualLabel,
              active: !!active,
              error: false,
              bypass: false,
              inlet: undefined,
              buffer: undefined,
              note: (this.activeSlot(row.tool) ?? -1) >= 1000 ? this.notes[row.tool] : undefined
            }
          ]
        : row.channels.slice(offset, offset + 2).map((c, n) => {
            const bypass = c.name === row.lockedFeeder
            return {
              name: c.name,
              code: channelLabel(row.tool, offset + n),
              active: working && c.active,
              error: live && c.error,
              bypass,
              inlet: bypass
                ? binaryLamp(optical?.inlet, scope)
                : live
                  ? sensorValue(c.inlet)
                  : undefined,
              buffer: bypass
                ? binaryLamp(optical?.buffer, scope)
                : live
                  ? sensorValue(c.buffer)
                  : undefined,
              note: this.routeNotes[row.key]?.[c.name]
            }
          })
      return {
        key: row.key,
        name: row.name,
        manual: row.manual,
        tool: row.tool,
        index,
        active,
        routes,
        outlet: binaryLamp(optical?.outlet, scope),
        indicators: live ? row.indicators : { jam: undefined, low: undefined, full: undefined },
        warning:
          live && (!!row.error || !row.powered || row.mode === 'error' || row.jam || row.runout)
      }
    })
  }
  // Feeding length and totals can arrive at motion frequency. Publish only
  // graph changes. Never use a one-second timer for the last-update label.
  shown: Readonly<FeedOverview['cards']> = []
  private lastSnapshot = ''
  get snapshot() {
    return this.visible ? JSON.stringify(this.cards) : ''
  }
  @Watch('snapshot', { immediate: true })
  display() {
    if (!this.visible || this.snapshot === this.lastSnapshot) return
    this.lastSnapshot = this.snapshot
    this.shown = Object.freeze(this.cards)
    if (this.ready) this.updated = new Date().toTimeString().slice(0, 8)
  }
  select(card: FeedCard, name: string, detail: string) {
    const row = this.groups.find(r => r.key === card.key)
    if (
      !this.visible ||
      this.locked ||
      !row ||
      row.tool !== card.tool ||
      row.name !== card.name ||
      row.manual !== card.manual
    ) {
      return
    }
    this.$emit('select', row.key, name, detail)
  }
  lamp(value?: boolean) {
    return value == null ? 'unknown' : value ? 'lit' : 'empty'
  }
  state(value?: boolean) {
    return value == null ? this.w.unknownState : value ? this.w.loaded : this.w.emptyState
  }
  flag(kind: string, value?: boolean) {
    if (value == null) return this.w.unknown
    if (kind === 'full') return value ? this.w.full : this.w.notFull
    return value ? (kind === 'jam' ? this.w.jammed : this.w.low) : this.w.normal
  }
  weight(value?: number) {
    return value == null ? '—' : value < 0 ? this.w.weightCorrection : Math.round(value) + ' g'
  }
}
</script>
<style scoped lang="scss">
.feed-overview {
  --signal-line: var(--border);
  --bright: var(--blue);
  @supports (color: color-mix(in srgb, red, white)) {
    --bright: color-mix(in srgb, var(--blue) 76%, white);
  }
  --wire: 2px;
  --branch: 14px;
  --outlet: 22px;
  --feeder: 96px;
  --bridge: 16px;
  --gap-x: 12px;
  padding: 8px 24px 16px;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  header {
    flex: none;
    height: 56px;
    font-size: 16px;
    line-height: 23px;
    padding-top: 2px;
  }
  header small {
    font-size: 14px;
    display: block;
    text-overflow: ellipsis;
    white-space: nowrap;
    overflow: hidden;
  }
  button {
    padding: 4px;
    min-height: 0;
    font-weight: 400;
  }
  footer {
    flex: none;
    color: var(--muted);
  }
  .graph-hint {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 12px;
    min-height: 24px;
    font-size: 14px;
    > span {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    button {
      flex: none;
      min-height: 42px;
      padding: 2px 10px;
      font-size: 16px;
    }
  }
}
.graph {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 24px;
  flex: 1;
  min-height: 0;
  overflow: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--border) transparent;
}
.feed-group {
  min-width: 0;
  min-height: 408px;
  display: grid;
  grid-template-rows: 28px var(--outlet) 64px minmax(0, 1fr);
  &.manual {
    --feeder: 0px;
    --bridge: 0px;
  }
}
.tool-label,
.indicators,
.indicators > span {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.tool-label {
  font-size: 18px;
  .tt-symbol {
    width: 24px;
    height: 26px;
    color: var(--blue);
  }
}
.live .outlet-wire,
.feed-branch.inUse {
  --signal-line: var(--bright, var(--blue));
  --wire: 5px;
}
.outlet-wire {
  position: relative;
  display: grid;
  align-items: center;
  grid-template-columns: minmax(0, 1fr) 18px minmax(0, 1fr);
  gap: 5px;
  font-size: 12px;
  color: var(--muted);
  > span:first-child {
    text-align: right;
  }
  > span:not(.signal) {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  &::before {
    content: '';
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    width: var(--wire);
    height: 100%;
    background: var(--signal-line);
  }
}
.live .outlet-wire > span:first-child {
  color: var(--bright);
}
.signal {
  display: inline-grid;
  place-items: center;
  z-index: 1;
  flex: none;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  font: 600 12px/1 sans-serif;
  color: var(--muted);
  background: var(--panel);
  border: 1px solid var(--muted);
  &::before {
    content: '–';
  }
  &.lit {
    background: #146c43;
    color: white;
    border-color: #146c43;
  }
  &.lit::before {
    content: '✓';
  }
  &.unknown {
    background: var(--surface);
  }
  &.unknown::before {
    content: '?';
  }
}
.outlet-wire,
.detector {
  .signal.empty {
    background: #e3e7eb;
    color: #283746;
  }
  .signal.empty::before {
    content: '○';
  }
}
.feed-overview .buffer-node {
  justify-content: space-between;
  min-width: 0;
  padding: 10px;
  border-radius: 11px;
  font-size: 16px;
  gap: 4px;
  &.issue {
    border-color: var(--amber);
  }
}
.indicators {
  color: var(--muted);
  font-size: 12px;
  gap: 10px;
  > span {
    gap: 4px;
  }
  .lit {
    background: var(--green);
    border-color: var(--green);
    color: var(--bg);
  }
  .jam.lit {
    background: var(--red);
    border-color: var(--red);
  }
  .low.lit {
    background: var(--amber);
    border-color: var(--amber);
  }
  .low.lit::before,
  .jam.lit::before {
    content: '!';
  }
}
.branches {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--gap-x);
  min-height: 0;
  position: relative;
}
.manual .branches {
  grid-template-columns: 1fr;
}
.waiting {
  grid-column: 1/-1;
  margin: auto;
  color: var(--muted);
}
.feed-branch {
  display: grid;
  grid-template-rows: var(--branch) var(--feeder) var(--bridge) minmax(0, 1fr);
  min-width: 0;
  position: relative;
  &::before,
  &::after {
    content: '';
    position: absolute;
    top: 0;
    width: calc(50% + var(--gap-x) / 2 + var(--wire));
    height: calc((var(--branch) + var(--wire)) / 2);
    border: 0 solid var(--signal-line);
  }
  &::before {
    right: calc((var(--gap-x) + var(--wire)) / -2);
    border-right-width: var(--wire);
    border-bottom-width: var(--wire);
  }
  &::after {
    left: calc((100% - var(--wire)) / 2);
    top: calc((var(--branch) - var(--wire)) / 2);
    width: var(--wire);
    background: var(--signal-line);
  }
  &:nth-child(2)::before {
    right: auto;
    left: calc((var(--gap-x) + var(--wire)) / -2);
    border-left-width: var(--wire);
    border-right: 0;
  }
  &.inUse::before {
    z-index: 1;
  }
  button {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    gap: 2px;
    background: var(--bg);
    border-color: var(--line);
  }
  &.inUse button {
    border: 2px solid var(--blue);
  }
  &.inUse .channel-name {
    color: var(--blue);
  }
  &.issue button {
    border: 2px solid var(--red);
  }
  &.issue .channel-name {
    color: var(--red);
  }
}
.manual .feed-branch::before {
  border: 0;
  background: var(--signal-line);
  left: calc((100% - var(--wire)) / 2);
  width: var(--wire);
}
.feed-branch .channel-node {
  grid-row: 2;
  position: relative;
  font-size: 14px;
  line-height: 18px;
  justify-content: flex-start;
  border-radius: 10px;
  padding-top: 7px;
  .channel-name {
    white-space: nowrap;
    text-overflow: ellipsis;
    max-width: 100%;
    overflow: hidden;
  }
}
.detectors {
  position: absolute;
  top: 33px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  width: min(108px, 100%);
  height: 50px;
  &::before {
    position: absolute;
    content: '';
    width: var(--wire);
    top: 8px;
    bottom: 8px;
    background: var(--signal-line);
  }
}
.detector {
  display: grid;
  width: 100%;
  grid-template-columns: 1fr 16px 1fr;
  align-items: center;
  gap: 2px;
  font-size: 12px;
  line-height: 16px;
  .signal {
    width: 16px;
    height: 16px;
  }
  > span {
    text-align: right;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  > span:last-child {
    text-align: left;
  }
}
.feed-wheel {
  width: 16px;
  height: 10px;
  z-index: 1;
  position: relative;
  display: grid;
  place-items: center;
  border: 1px solid var(--muted);
  background: var(--surface);
  border-radius: 3px;
  &::after {
    content: '';
    height: 1px;
    width: 10px;
    background: var(--muted);
    box-shadow:
      0 3px var(--muted),
      0 -3px var(--muted);
  }
}
.bypass .detectors {
  top: 23px;
  height: 50px;
}
.locked-label {
  position: absolute;
  bottom: 3px;
  color: var(--blue);
  max-width: 100%;
  font-size: clamp(9px, 1.55cqw, 11px);
  line-height: 1.04;
}
.feed-branch .spool-node {
  grid-row: 4;
  font-size: 16px;
  line-height: 23px;
  gap: 4px;
  border-radius: 14px;
  padding: 7px;
  .tt-symbol {
    width: min(112px, 100%);
    height: clamp(24px, 100% - 54px, 112px);
  }
  span:not(.tt-symbol) {
    max-width: 100%;
    white-space: nowrap;
    text-overflow: ellipsis;
    overflow: hidden;
    flex: none;
  }
  .warn {
    font-size: 13px;
  }
}
.tt-portrait .feed-overview {
  --outlet: 40px;
  --feeder: 110px;
  --branch: 18px;
  .feed-group {
    min-height: 540px;
    grid-template-rows: 48px var(--outlet) 94px minmax(0, 1fr);
  }
  .buffer-node {
    flex-direction: column;
    align-items: start;
  }
  .indicators {
    align-self: end;
    gap: 18px;
  }
  .feed-branch:not(.bypass) .detectors {
    height: 58px;
  }
  .feed-branch .spool-node {
    padding: 11px;
  }
  footer .main-key {
    min-height: 64px;
    font-size: 18px;
    font-weight: 600;
    width: min(100%, 236px);
    margin-left: auto;
    line-height: 1.2;
  }
}
@container (max-width:580px) {
  .tt-portrait .feed-overview {
    padding: 4px var(--inset) 8px;
    --outlet: 26px;
    --feeder: 96px;
    --branch: 16px;
    .graph {
      grid-template-columns: minmax(0, 1fr);
      grid-auto-rows: minmax(392px, 1fr);
      gap: 20px;
    }
    .feed-group {
      min-height: 392px;
      grid-template-rows: 30px var(--outlet) 62px minmax(0, 1fr);
    }
    .feed-branch:not(.bypass) .detectors {
      height: 50px;
    }
    .buffer-node {
      flex-direction: row;
      align-items: center;
      font-size: 15px;
      padding-inline: 5px;
    }
    .indicators {
      align-self: center;
      gap: 6px;
    }
    .graph-hint {
      font-size: 12px;
    }
    footer .main-key {
      font-size: 16px;
      min-height: 44px;
    }
  }
}
@container (max-height:540px) {
  .tt-landscape .feed-overview {
    padding: 0 var(--inset) 6px;
    --feeder: 92px;
    --bridge: 10px;
    --gap-x: 8px;
    header {
      display: flex;
      gap: 12px;
      align-items: center;
      height: 38px;
      padding: 0;
      div {
        flex: none;
      }
    }
    .graph {
      gap: 12px;
    }
    .feed-group {
      min-height: 322px;
      grid-template-rows: 24px var(--outlet) 48px minmax(0, 1fr);
    }
    .buffer-node {
      padding-inline: 6px;
      font-size: 15px;
    }
    .indicators {
      gap: 5px;
    }
    .spool-node {
      display: grid;
      grid-template-columns: 42% minmax(0, 1fr);
      grid-template-rows: 1fr 1fr;
      gap: 2px;
      font-size: 14px;
    }
    .spool-node .tt-symbol {
      grid-row: 1/-1;
      width: 100%;
      height: 100%;
      max-height: 68px;
    }
  }
}
@container (max-width:715px) and (max-height:540px) {
  .tt-landscape .feed-overview .graph {
    grid-template-columns: minmax(0, 1fr);
  }
}

// On a short phone the graph viewport alone is smaller than one channel.
// Scroll the heading and footer with it so a whole node can be inspected.
@container (max-height:300px) {
  .tt-phone.tt-landscape .feed-overview {
    overflow: auto;
    scrollbar-width: thin;
    overscroll-behavior: contain;
    header {
      flex-direction: column;
      height: auto;
      align-items: stretch;
      gap: 0;
      padding-bottom: 4px;
      small {
        white-space: normal;
      }
    }
    .graph {
      flex: none;
      overflow: visible;
      align-items: start;
    }
    .feed-group.manual {
      min-height: 220px;
    }
  }
}
</style>
