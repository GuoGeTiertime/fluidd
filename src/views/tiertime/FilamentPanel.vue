<template>
  <section
    class="home-material"
    :class="{ 'portrait-material': !landscape }"
    :aria-label="labels.feeding"
  >
    <h2 v-if="landscape"
      >{{ labels.feeding }}<small v-if="sensorAlert">{{ sensorAlert }}</small></h2
    >
    <div class="reels">
      <template v-for="row in reels">
        <home-card
          v-if="landscape"
          :key="row.tool"
          compact
          :heading="row.label"
          :icon="printActive ? spoolIcon : undefined"
          :value="row.name"
          :detail="row.source"
          :note="row.fault || row.remaining"
          :color="row.color"
          :warning="!!row.fault || row.negative"
          :disabled="!canFeed"
          @open="$emit('open', row.tool)"
        />
        <button
          v-else
          :key="row.tool"
          type="button"
          :disabled="!canFeed"
          @click="$emit('open', row.tool)"
        >
          <screen-icon
            :src="spoolIcon"
            :style="{ color: row.color || 'var(--blue)' }"
          />
          <span class="spool-text">
            <span>{{ labels.material }} {{ row.tool + 1 }}</span>
            <span :class="{ warn: row.negative }">{{ row.remaining }}</span>
          </span>
        </button>
      </template>
    </div>
    <button
      v-if="!landscape && (feedAlert || (buffered && printActive))"
      type="button"
      class="feed-state"
      :class="{ fault: feedAlert }"
      :disabled="!canFeed && !feedFault"
      @click="$emit(feedFault ? 'fault' : 'open')"
    >
      <span>{{ labels.feeding }} ›</span>
      <span>{{
        feedAlert ||
        reels
          .map(row => row.source)
          .filter(Boolean)
          .join(' · ')
      }}</span>
    </button>
  </section>
</template>

<script lang="ts">
import { Component, Prop } from 'vue-property-decorator'
import ControlMixin from './ControlMixin'
import { feedErrorLabel } from './feedFault'
import { bufferRows } from './feeds'
import HomeCard from './HomeCard.vue'
import spoolIcon from './icons/home-spool.svg'
import { screenLabels } from './labels'
import { printLabels } from './printParameters'
import ScreenIcon from './ScreenIcon.vue'

@Component({ components: { HomeCard, ScreenIcon } })
export default class FilamentPanel extends ControlMixin {
  @Prop({ type: Boolean, required: true }) readonly landscape!: boolean
  @Prop({ type: Boolean, required: true }) readonly canFeed!: boolean
  @Prop({ type: String, default: '' }) readonly feedFault!: string
  @Prop({ type: Boolean, required: true }) readonly printActive!: boolean
  @Prop({ type: Array, required: true }) readonly nozzles!: {
    tool: number
    label: string
    source: string
  }[]
  readonly spoolIcon = spoolIcon
  get labels() {
    return screenLabels(this.$i18n.locale)
  }
  get sensorAlert() {
    const empty = this.$typedGetters['printer/getRunoutSensors'].find(
      item => item.enabled !== false && item.filament_detected === false
    )
    return empty ? empty.prettyName + ' · ' + this.labels.runout : ''
  }
  get feedAlert() {
    return this.feedFault || this.sensorAlert || this.reels.find(row => row.fault)?.fault
  }
  noteFor(tool: number) {
    const slot = this.activeSlot(tool)
    if (slot == null || !this.live) return {}
    return this.readLocalNote(slot)
  }
  get reels() {
    const buffers = bufferRows(this.machine)
    return this.nozzles.map(row => {
      const tool = row.tool
      const note = this.noteFor(tool)
      const spool =
        this.live && this.$typedState.spoolman.connected && tool === this.activeTool
          ? this.$typedGetters['spoolman/getActiveSpool']
          : undefined
      const grams = note.weight ?? spool?.remaining_weight
      const negative = grams != null && grams < 0
      const problem = buffers.find(
        item => item.tool === tool && (item.error || item.jam || item.runout || !item.powered)
      )
      const fault = problem
        ? feedErrorLabel(problem.error, printLabels(this.$i18n.locale)) ||
          (problem.jam ? this.ui.jam : problem.runout ? this.labels.runout : this.labels.checkFeed)
        : ''
      return {
        ...row,
        name: note.name || note.kind || spool?.filament_name || this.labels.noMaterial,
        color: note.color,
        remaining:
          grams == null
            ? '—'
            : (negative ? this.labels.correctWeight + ' ' : '') + Math.round(grams) + ' g',
        negative,
        fault
      }
    })
  }
}
</script>

<style scoped lang="scss">
.home-material {
  grid-area: material;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
h2 {
  font-size: 20px;
  line-height: 1.3;
  font-weight: 600;
  display: flex;
  justify-content: space-between;
  gap: 8px;
}
h2 small {
  font-size: 14px;
  font-weight: 400;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
  color: var(--amber);
}
.reels {
  flex: 1;
  display: flex;
  gap: 12px;
  min-width: 0;
}
.home-card {
  flex: 1;
  max-width: 480px;
}
.portrait-material .reels {
  background: var(--surface);
  border: 1px solid var(--line);
  padding: 10px;
  border-radius: 16px;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  button {
    display: flex;
    align-items: center;
    text-align: left;
    gap: 10px;
    min-width: 0;
    height: 48px;
  }
  .tt-symbol {
    width: 24px;
    height: 24px;
  }
}
.spool-text {
  display: grid;
  min-width: 0;
  font-size: 16px;
  gap: 2px;
  span:last-child {
    font-size: 20px;
    color: var(--muted);
    text-overflow: ellipsis;
    overflow: hidden;
    white-space: nowrap;
  }
  span.warn:last-child {
    color: var(--amber);
  }
}
.feed-state {
  display: grid;
  text-align: left;
  gap: 4px;
  min-height: 68px;
  padding: 10px;
  border-radius: 16px;
  color: var(--text);
  background: #163e32;
  border: 1px solid var(--border);
  &.fault {
    color: var(--red);
    background: #35242c;
    border-color: var(--red);
  }
  span:last-child {
    font-size: 14px;
  }
}
@container (max-width:345px) {
  .portrait-material .reels {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
