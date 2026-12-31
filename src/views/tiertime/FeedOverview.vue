<template>
  <section class="feed-overview">
    <header>
      <div>{{ ui.feedSystem }} · {{ slots }} {{ ui.spoolCount }}</div>
      <small>{{ ready ? ui.feedConnected : ui.feedLoading }}</small>
    </header>
    <div
      class="graph"
      :class="{ single: shown.length === 1 }"
    >
      <section
        v-for="group in shown"
        :key="group.row.key"
        class="feed-group"
        :class="{ manual: group.row.manual, live: group.active }"
      >
        <div class="tool-label">
          <screen-icon :src="nozzleIcon" />
          {{ ui.nozzle }} {{ group.row.tool + 1 }}
        </div>
        <div class="outlet-wire">
          <span>{{ ui.usedSource }} · {{ group.active || '—' }}</span>
          <span
            class="signal"
            :class="lamp(group.row.outlet)"
          ></span>
          <span>{{ ui.sensorOutlet }}</span>
        </div>
        <button
          type="button"
          class="buffer-node"
          :class="{ issue: group.warning }"
          :disabled="pending"
          :data-buffer="group.row.key"
          @click="select(group.row, '', 'config')"
        >
          <span>{{ ui.buffer }} {{ group.index + 1 }}</span>
          <span class="indicators">
            <span
              v-for="item in indicators"
              :key="item.key"
            >
              <span
                class="signal"
                :class="lamp(group.row.indicators[item.key], true)"
              ></span
              >{{ ui[item.label] }}
            </span>
          </span>
        </button>
        <div class="branches">
          <div
            v-for="channel in group.routes"
            :key="channel.name"
            class="feed-branch"
            :class="{ inUse: channel.active, issue: channel.error }"
          >
            <button
              v-if="!group.row.manual"
              type="button"
              :data-channel="channel.name"
              class="channel-node"
              :disabled="pending"
              @click="select(group.row, channel.name, 'route')"
            >
              <span class="channel-name"
                >{{ ui.route }} {{ channel.code }}{{ channel.error ? ' · ' + ui.fault : '' }}</span
              >
              <span class="detector"
                ><span
                  class="signal"
                  :class="lamp(channel.buffer)"
                ></span
                >{{ sensor(channel.buffer, true) }}</span
              >
              <screen-icon :src="feedIcon" />
              <span class="detector"
                ><span
                  class="signal"
                  :class="lamp(channel.inlet)"
                ></span
                >{{ sensor(channel.inlet, false) }}</span
              >
            </button>
            <div class="spool-wire" />
            <button
              type="button"
              class="spool-node"
              :data-spool="channel.code"
              :disabled="pending"
              @click="select(group.row, channel.name, 'edit')"
            >
              <screen-icon
                :src="spoolIcon"
                :style="{ color: channel.note?.color || '#40505e' }"
              />
              <span>{{
                channel.note?.name || (group.row.manual ? ui.manualInlet : ui.notSet)
              }}</span>
              <span>{{
                channel.note?.weight == null ? '—' : Math.round(channel.note.weight) + ' g'
              }}</span>
            </button>
          </div>
          <span
            v-if="!group.routes.length"
            class="waiting"
            >{{ ui.waiting }}</span
          >
        </div>
      </section>
    </div>
    <footer>
      <span>{{ ui.openSpoolHint }}</span>
      <button
        v-if="groups.length > 2"
        type="button"
        @click="groupPage = (groupPage + 1) % Math.ceil(groups.length / 2)"
      >
        {{ groupPage + 1 }} / {{ Math.ceil(groups.length / 2) }}
      </button>
      <button
        v-if="channelCount > 2"
        type="button"
        @click="channelPage = (channelPage + 1) % Math.ceil(channelCount / 2)"
      >
        {{ ui.channels }} {{ channelPage + 1 }} / {{ Math.ceil(channelCount / 2) }}
      </button>
      <button
        v-if="!landscape"
        type="button"
        class="main-key"
        @click="$emit('sensors')"
        >{{ ui.sensors }}</button
      >
    </footer>
  </section>
</template>
<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import ControlMixin from './ControlMixin'
import { channelLabel, sensorValue } from './feeds'
import type { BufferRow, SpoolNote } from './feeds'
import feedIcon from './icons/feed_buffer.svg'
import nozzleIcon from './icons/feed_nozzle.svg'
import spoolIcon from './icons/feed_spool.svg'
import ScreenIcon from './ScreenIcon.vue'

@Component({ components: { ScreenIcon } })
export default class FeedOverview extends ControlMixin {
  @Prop({ type: Array, required: true }) readonly groups!: BufferRow[]
  @Prop({ type: Boolean, required: true }) readonly landscape!: boolean
  @Prop({ type: Object, required: true }) readonly routeNotes!: Record<
    string,
    Record<string, SpoolNote>
  >
  @Prop({ type: Object, required: true }) readonly notes!: Record<number, SpoolNote>
  @Prop({ type: Number, required: true }) readonly tool!: number
  readonly nozzleIcon = nozzleIcon
  readonly spoolIcon = spoolIcon
  readonly feedIcon = feedIcon
  readonly indicators = [
    { key: 'jam', label: 'jammed' },
    { key: 'low', label: 'lowLevel' },
    { key: 'full', label: 'fullLevel' }
  ] as const
  groupPage = 0
  channelPage = 0
  get ready() {
    return this.live && this.groups.every(row => !!row.mode)
  }
  get slots() {
    return this.groups.reduce((n, row) => n + (row.manual ? 1 : row.channels.length), 0)
  }
  get channelCount() {
    return Math.max(
      0,
      ...this.shown.map(group => (group.row.manual ? 0 : group.row.channels.length))
    )
  }
  get topology() {
    return JSON.stringify(
      this.groups.map(row => [row.key, row.manual, row.channels.map(c => c.name)])
    )
  }
  @Watch('tool')
  @Watch('topology', { immediate: true })
  follow() {
    const index = Math.max(
      0,
      this.groups.findIndex(row => row.tool === this.tool)
    )
    this.groupPage = Math.floor(index / 2)
    const row = this.groups[index]
    this.channelPage =
      !row || row.manual
        ? 0
        : Math.floor(
            Math.max(
              0,
              row.channels.findIndex(c => c.active)
            ) / 2
          )
  }
  @Watch('groupPage')
  changeGroup() {
    if (this.channelPage * 2 >= this.channelCount) this.channelPage = 0
  }
  get shown() {
    const start = this.groupPage * 2
    return this.groups.slice(start, start + 2).map((row, i) => {
      const index = start + i
      const live = this.live && row.powered && row.mode === 'work'
      const current = row.channels.findIndex(c => c.active)
      const active = live
        ? row.manual
          ? row.outlet
            ? this.ui.manualInlet
            : ''
          : current >= 0
            ? channelLabel(index, current)
            : ''
        : ''
      const offset = Math.min(
        this.channelPage * 2,
        Math.max(0, Math.floor((row.channels.length - 1) / 2) * 2)
      )
      const routes = row.manual
        ? [
            {
              name: '',
              code: this.ui.manualInlet,
              active: !!active,
              error: false,
              inlet: undefined,
              buffer: undefined,
              note: (this.activeSlot(row.tool) ?? -1) >= 1000 ? this.notes[row.tool] : undefined
            }
          ]
        : row.channels.slice(offset, offset + 2).map((channel, n) => ({
            ...channel,
            code: channelLabel(index, offset + n),
            active: live && channel.active,
            note: this.routeNotes[row.key]?.[channel.name]?.name
              ? this.routeNotes[row.key]?.[channel.name]
              : live && channel.active
                ? this.notes[row.tool]
                : undefined
          }))
      return {
        row,
        index,
        active,
        routes,
        warning:
          !!row.error ||
          !row.powered ||
          row.jam ||
          row.low ||
          row.runout ||
          row.channels.some(c => c.error)
      }
    })
  }
  select(row: BufferRow, name: string, detail: string) {
    if (!this.pending) this.$emit('select', row.key, name, detail)
  }
  lamp(value: unknown, warning = false) {
    const state = sensorValue(value)
    return state === undefined ? 'unknown' : state ? (warning ? 'issue' : 'lit') : 'empty'
  }
  sensor(value: unknown, buffer: boolean) {
    const state = sensorValue(value)
    if (state === undefined) return (buffer ? this.ui.buffer : this.ui.inlet) + ' —'
    return buffer
      ? state
        ? this.ui.bufferHas
        : this.ui.bufferFree
      : state
        ? this.ui.inletHas
        : this.ui.inletFree
  }
}
</script>
<style scoped lang="scss">
.feed-overview {
  --signal-line: #456276;
  --wire: 2px;
  --branch: 18px;
  --outlet: 24px;
  --feeder: 96px;
  padding: 0 24px 8px;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  header {
    flex: none;
    min-height: 56px;
    font-size: 17px;
    padding-top: 4px;
  }
  header small {
    font-size: 14px;
  }
  button {
    padding: 4px;
    min-height: 0;
    font-weight: 400;
  }
  footer {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 8px;
    min-height: 28px;
    font-size: 14px;
    color: var(--muted);
    flex-wrap: wrap;
  }
  footer button {
    min-height: 44px;
    padding-inline: 10px;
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
  display: grid;
  grid-template-rows: 28px var(--outlet) 64px minmax(calc(var(--feeder) + 140px), 1fr);
  &.manual {
    --feeder: 0px;
  }
  &.live .outlet-wire {
    --signal-line: var(--blue);
    --wire: 3px;
  }
}
.tool-label,
.detector,
.indicators,
.indicators > span {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 6px;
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
.outlet-wire {
  position: relative;
  display: grid;
  align-items: center;
  grid-template-columns: 1fr 18px 1fr;
  gap: 5px;
  font-size: 13px;
  color: var(--muted);
  > span:first-child {
    text-align: right;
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
.signal {
  display: inline-grid;
  place-items: center;
  z-index: 1;
  flex: none;
  width: 17px;
  height: 17px;
  border-radius: 50%;
  font-size: 12px;
  color: var(--muted);
  background: var(--bar);
  border: 1px solid var(--muted);
  &::before {
    content: '–';
  }
  &.lit {
    background: #176248;
    color: var(--text);
    border-color: #176248;
  }
  &.lit::before {
    content: '✓';
  }
  &.issue {
    background: var(--amber);
    color: var(--bg);
    border-color: var(--amber);
  }
  &.issue::before {
    content: '!';
  }
  &.unknown::before {
    content: '?';
  }
}
.buffer-node {
  justify-content: space-between;
  padding: 6px 10px;
  font-size: 16px;
  &.issue {
    border-color: var(--amber);
  }
}
.indicators {
  color: var(--muted);
  font-size: 13px;
  gap: 12px;
  > span {
    gap: 4px;
  }
}
.branches {
  display: flex;
  gap: 12px;
  min-height: 0;
  position: relative;
}
.waiting {
  margin: auto;
  color: var(--muted);
}
.feed-branch {
  display: grid;
  grid-template-rows: var(--branch) var(--feeder) 24px minmax(0, 1fr);
  flex: 1;
  min-width: 0;
  position: relative;
  &::before,
  &::after {
    content: '';
    position: absolute;
    top: 0;
    width: calc(50% + 6px);
    height: calc(var(--branch) / 2);
    border-color: var(--signal-line);
    border-style: solid;
    border-width: 0;
  }
  &::before {
    right: -6px;
    border-right-width: var(--wire);
    border-bottom-width: var(--wire);
  }
  &::after {
    left: 50%;
    top: calc(var(--branch) / 2);
    width: 0;
    border-left-width: var(--wire);
  }
  &:nth-child(2)::before {
    right: auto;
    left: -6px;
    border-left-width: var(--wire);
    border-right: 0;
  }
  &:only-child::before {
    border-bottom: 0;
    left: 50%;
    width: 0;
    right: auto;
    border-right: 0;
    border-left-width: var(--wire);
  }
  &.inUse {
    --signal-line: var(--blue);
    --wire: 3px;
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
  &.issue button {
    border: 2px solid var(--red);
  }
  &.issue .channel-name {
    color: var(--red);
  }
}
.channel-node {
  grid-row: 2;
  font-size: 14px;
  .tt-symbol {
    width: 18px;
    height: 18px;
    color: var(--muted);
  }
  .channel-name {
    white-space: nowrap;
    text-overflow: ellipsis;
    max-width: 100%;
    overflow: hidden;
  }
}
.detector {
  font-size: 13px;
  gap: 4px;
}
.spool-wire {
  grid-row: 3;
  width: var(--wire);
  background: var(--signal-line);
  justify-self: center;
  opacity: 0.55;
}
.spool-node {
  grid-row: 4;
  font-size: 16px;
  gap: 4px;
  .tt-symbol {
    width: min(100%, 112px);
    height: min(calc(100% - 46px), 112px);
  }
  span:not(.tt-symbol) {
    max-width: 100%;
    white-space: nowrap;
    text-overflow: ellipsis;
    overflow: hidden;
  }
}
.tt-portrait .feed-overview {
  --outlet: 40px;
  --feeder: 110px;
  --branch: 22px;
  .feed-group {
    grid-template-rows: 48px var(--outlet) 94px minmax(calc(var(--feeder) + 212px), 1fr);
  }
  .buffer-node {
    flex-direction: column;
    align-items: start;
    padding: 10px 8px;
  }
  .indicators {
    align-self: end;
  }
  footer {
    padding: 6px 0;
    justify-content: flex-end;
  }
  footer > span {
    width: 100%;
    text-align: center;
  }
  footer .main-key {
    min-height: 58px;
    font-size: 20px;
    width: min(100%, 236px);
  }
}
@container (max-width:900px) or (max-height:540px) {
  .feed-overview {
    padding-inline: var(--inset);
    .graph {
      gap: 12px;
    }
    .branches {
      gap: 8px;
    }
    .indicators {
      gap: 6px;
      font-size: 12px;
    }
    .buffer-node {
      font-size: 15px;
    }
    .feed-branch:not(:only-child)::before {
      width: calc(50% + 4px);
      right: -4px;
    }
    .feed-branch:nth-child(2)::before {
      left: -4px;
      right: auto;
    }
  }
}
@container (max-height:540px) {
  .tt-landscape .feed-overview {
    --branch: 14px;
    --feeder: 88px;
    --outlet: 22px;
    header {
      display: flex;
      gap: 12px;
      align-items: center;
      min-height: 38px;
    }
    .feed-group {
      grid-template-rows: 24px var(--outlet) 48px minmax(calc(var(--feeder) + 116px), 1fr);
    }
    .feed-branch {
      grid-template-rows: var(--branch) var(--feeder) 16px minmax(0, 1fr);
    }
    .channel-node {
      gap: 0;
    }
    .spool-node {
      display: grid;
      grid-template-columns: 40% minmax(0, 1fr);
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
@container (max-width:530px) {
  .tt-portrait .feed-overview {
    --outlet: 26px;
    --feeder: 96px;
    --branch: 16px;
    .graph {
      grid-template-columns: minmax(0, 1fr);
      grid-auto-rows: minmax(382px, 1fr);
      gap: 20px;
    }
    .feed-group {
      grid-template-rows: 30px var(--outlet) 62px minmax(calc(var(--feeder) + 148px), 1fr);
    }
    .buffer-node {
      flex-direction: row;
      align-items: center;
    }
    .indicators {
      align-self: center;
    }
    footer {
      font-size: 12px;
    }
    footer .main-key {
      font-size: 16px;
      min-height: 44px;
      width: 50%;
    }
  }
}
</style>
