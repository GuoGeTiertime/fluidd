<template>
  <section class="feed-sensors">
    <nav class="sensor-filters">
      <button
        type="button"
        :class="{ 'main-key': view === 'all' }"
        :aria-pressed="view === 'all'"
        @click="view = 'all'"
        >{{ ui.overview }} {{ count }}</button
      >
      <button
        type="button"
        :class="{ 'main-key': view === 'channel' }"
        :aria-pressed="view === 'channel'"
        @click="view = 'channel'"
        >{{ ui.byChannel }}</button
      >
      <button
        type="button"
        :class="{ 'main-key': view === 'alerts' }"
        :aria-pressed="view === 'alerts'"
        @click="view = 'alerts'"
        >{{ ui.fault }} {{ alerts }}</button
      >
    </nav>
    <div
      v-if="view === 'channel'"
      class="channel-filter"
    >
      <button
        v-for="entry in channels"
        :key="entry"
        type="button"
        :class="{ 'main-key': entry === current }"
        @click="channel = entry"
        >{{ entry }}</button
      >
    </div>
    <small v-else>{{ ui.sensorGuide }}</small>
    <div
      v-if="visible.length"
      class="sensor-list"
    >
      <section
        v-for="group in visible"
        :key="group.key"
        class="sensor-set"
      >
        <div>{{ ui.nozzle }} {{ group.tool + 1 }} · {{ group.count }} {{ ui.items }}</div>
        <article
          v-for="part in group.parts"
          :key="part.label"
          :class="{ alert: part.alert }"
        >
          <div>{{ part.label }}<span v-if="part.alert"> · {{ ui.fault }}</span></div>
          <button
            v-for="point in part.points"
            :key="point.label"
            type="button"
            class="sample"
            :class="{ loaded: point.state === true, empty: point.state === false }"
            @click="inspect(point, part.label)"
          >
            <span>{{ point.label }}</span>
            <span>{{
              point.state == null ? '—' : point.state ? '✓ ' + ui.detected : '○ ' + ui.isEmpty
            }}</span>
            <span v-if="point.light">{{ readings[point.light.name] ?? '—' }}</span>
          </button>
          <div
            v-if="part.flags.length"
            class="flags"
          >
            <span
              v-for="flag in part.flags"
              :key="flag.title"
              :class="{ triggered: flag.state }"
            >
              <span>{{ flag.state == null ? '?' : flag.state ? '!' : '–' }} {{ flag.title }}</span>
              <span>{{ flag.state == null ? '—' : flag.text }}</span>
            </span>
          </div>
        </article>
      </section>
    </div>
    <div
      v-else
      class="quiet"
      >{{ view === 'alerts' ? ui.noAlert : ui.noData }}</div
    >
    <footer>
      <small>{{ ui.sensorFoot }}</small>
      <button
        type="button"
        class="main-key"
        @click="$emit('details')"
        >{{ ui.opticalSettings }}</button
      >
    </footer>
    <v-dialog
      v-if="selected"
      :value="true"
      max-width="470"
      @input="!$event && (selection = '')"
    >
      <article
        v-if="selected"
        class="tt-pad sample-detail"
      >
        <small>{{ selected.part }}</small>
        <h2>{{ selected.point.label }}</h2>
        <div class="data-line"
          >{{ ui.state
          }}<strong>{{
            selected.point.state == null
              ? ui.unknown
              : selected.point.state
                ? ui.detected
                : ui.isEmpty
          }}</strong></div
        >
        <template v-if="selected.point.light">
          <small>{{ selected.point.light.name }}</small>
          <div class="data-line"
            >{{ ui.light }}<strong>{{ selected.point.light.value }} lx</strong></div
          >
          <div class="data-line"
            >{{ ui.range
            }}<strong
              >{{ selected.point.light.min }} – {{ selected.point.light.max }} lx</strong
            ></div
          >
        </template>
        <button
          type="button"
          class="main-key"
          @click="selection = ''"
          >{{ ui.back }}</button
        >
      </article>
    </v-dialog>
  </section>
</template>
<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import ControlMixin from './ControlMixin'
import { channelLabel, sensorFor, sensorValue } from './feeds'
import type { BufferRow } from './feeds'
type Light = {
  name: string
  value: number | string
  min: number | string
  max: number | string
  reading: unknown
}
type Point = { label: string; state: boolean | undefined; light: Light | undefined }
type Part = {
  label: string
  code: string
  points: Point[]
  flags: { title: string; state: boolean | undefined; text: string }[]
  alert: boolean
}

@Component
export default class FeedSensors extends ControlMixin {
  @Prop({ type: Array, required: true }) readonly buffers!: BufferRow[]
  @Prop({ type: Array, required: true }) readonly lights!: Light[]
  @Prop({ type: Boolean, default: true }) readonly active!: boolean
  readonly readings: Record<string, number | string> = {}
  get samples() {
    return this.active ? this.lights.map(light => [light.name, light.value] as const) : []
  }
  @Watch('samples', { immediate: true })
  showReadings() {
    for (const [name, lux] of this.samples) {
      if (this.readings[name] !== lux) this.$set(this.readings, name, lux)
    }
  }
  @Watch('active')
  resetInactive() {
    if (!this.active) {
      this.view = 'all'
      this.channel = ''
      this.selection = ''
    }
  }
  view: 'all' | 'channel' | 'alerts' = 'all'
  channel = ''
  selection = ''
  get groups() {
    return this.buffers.map((row, index) => {
      const { jam, low, full } = row.indicators
      const flags = [
        { title: this.ui.lowLevel, state: low, text: low ? this.ui.lowLevel : this.ui.normal },
        {
          title: this.ui.fullLevel,
          state: full,
          text: full ? this.ui.fullLevel : this.ui.levelOff
        },
        { title: this.ui.jammed, state: jam, text: jam ? this.ui.jammed : this.ui.normal }
      ]
      const parts: Part[] = [
        {
          label: this.ui.buffer + ' ' + (index + 1),
          code: '',
          points: [
            {
              label: this.ui.runoutPoint,
              state: row.outlet,
              light: sensorFor(this.lights, row.name, 'runout')
            }
          ],
          flags,
          alert: !!row.error || flags.some(flag => flag.state)
        }
      ]
      row.channels.forEach((entry, i) => {
        const code = channelLabel(index, i)
        parts.push({
          label: this.ui.route + ' ' + code,
          code,
          flags: [],
          alert: entry.error,
          points: [
            {
              label: this.ui.channelBuffer,
              state: sensorValue(entry.buffer),
              light: sensorFor(this.lights, row.name, 'buffer', entry.name)
            },
            {
              label: this.ui.inlet,
              state: sensorValue(entry.inlet),
              light: sensorFor(this.lights, row.name, 'inlet', entry.name)
            }
          ]
        })
      })
      return { key: row.key, tool: row.tool, parts }
    })
  }
  get channels() {
    return this.groups.flatMap(group => group.parts.map(p => p.code).filter(Boolean))
  }
  get current() {
    return this.channels.includes(this.channel) ? this.channel : this.channels[0]
  }
  get allParts() {
    return this.groups.flatMap(group => group.parts)
  }
  get count() {
    return this.size(this.allParts)
  }
  size(parts: Part[]) {
    return parts.reduce((total, p) => total + p.points.length + p.flags.length, 0)
  }
  get alerts() {
    return this.allParts.filter(part => part.alert).length
  }
  get visible() {
    return this.groups.flatMap(group => {
      if (this.view === 'channel' && !group.parts.some(part => part.code === this.current)) {
        return []
      }
      const parts = group.parts.filter(
        part =>
          this.view === 'all' ||
          (this.view === 'alerts' ? part.alert : !part.code || part.code === this.current)
      )
      return parts.length ? [{ ...group, parts, count: this.size(parts) }] : []
    })
  }
  inspect(point: Point, part: string) {
    this.selection = part + '/' + point.label
  }
  get selected() {
    for (const part of this.allParts) {
      const point = part.points.find(p => part.label + '/' + p.label === this.selection)
      if (point) return { part: part.label, point }
    }
    return undefined
  }
}
</script>
<style lang="scss" scoped>
.feed-sensors {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 310px;
  gap: 10px;
  small {
    font-size: 14px;
    line-height: 1.3;
  }
  button {
    min-width: 0;
    min-height: 0;
    font-size: 19px;
    padding: 6px;
    font-weight: 400;
  }
  footer,
  .channel-filter {
    display: flex;
    gap: 10px;
    justify-content: space-between;
    align-items: center;
  }
  footer button {
    width: 33%;
    height: 54px;
  }
  .channel-filter {
    justify-content: start;
    flex-wrap: wrap;
  }
  .channel-filter button {
    min-width: 68px;
    min-height: 40px;
  }
}
.sensor-filters {
  display: grid;
  grid-template-columns: 1fr 1fr minmax(100px, 0.5fr);
  gap: 8px;
  min-height: 52px;
}
.sensor-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  min-height: 0;
  flex: 1;
  gap: 12px;
  overflow: auto;
  scrollbar-width: thin;
}
.sensor-set {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 8px;
  font-size: 17px;
  article {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 6px;
    padding: 7px 10px;
    background: var(--surface);
    border-radius: 12px;
    border: 1px solid var(--border);
    font-size: 15px;
  }
  .alert {
    border-color: var(--amber);
  }
  .sample {
    display: flex;
    flex: 1;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
    border-radius: 8px;
    min-height: 42px;
    max-height: 90px;
    font-size: 17px;
    font-variant-numeric: tabular-nums;
  }
  .sample span:nth-child(3) {
    min-width: 5ch;
    text-align: right;
    contain: layout paint;
  }
  .sample span:first-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sample span:not(:first-child) {
    flex: none;
  }
  .sample.empty {
    background: #e3e9ef;
    color: #202e3b;
  }
  .sample.loaded {
    background: #176b48;
    color: white;
  }
}
.flags {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
  > span {
    font-size: 14px;
    display: grid;
    place-items: center;
    color: var(--muted);
    padding: 4px;
    border-radius: 8px;
  }
  .triggered {
    background: #4a3921;
    color: var(--amber);
  }
}
.quiet {
  margin: auto;
  color: var(--muted);
}
.sample-detail {
  padding: 20px;
  background: var(--surface);
  border-radius: 16px;
  display: grid;
  gap: 12px;
  small {
    overflow-wrap: anywhere;
  }
  .data-line {
    display: flex;
    justify-content: space-between;
    gap: 12px;
  }
}
@container (min-width:765px) and (max-height:700px) {
  .sensor-set {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: auto auto 1fr;
    > div,
    article:first-of-type {
      grid-column: 1/-1;
    }
    article {
      padding: 5px 8px;
      gap: 5px;
    }
    .sample {
      font-size: 15px;
      min-height: 38px;
    }
    .flags > span {
      display: flex;
      gap: 8px;
      justify-content: center;
    }
  }
  .feed-sensors {
    gap: 8px;
  }
}
@container (max-width:530px) {
  .sensor-list {
    grid-template-columns: minmax(0, 1fr);
  }
  .sensor-filters {
    grid-template-columns: 1fr 1fr minmax(68px, 0.55fr);
    gap: 5px;
    min-height: 46px;
  }
  .feed-sensors {
    small {
      font-size: 12px;
    }
    button {
      font-size: 14px;
      padding: 4px;
    }
    footer button {
      min-width: 90px;
      height: 44px;
    }
  }
}
</style>
