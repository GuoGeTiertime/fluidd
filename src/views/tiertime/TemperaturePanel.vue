<template>
  <div class="home-readings">
    <template v-if="landscape && !printActive">
      <div class="nozzles">
        <home-card
          v-for="row in shownNozzles"
          :key="row.key"
          :heading="row.label"
          :value="row.current + ' °C'"
          :detail="labels.target + ' ' + row.target"
          :note="row.source"
          :badge="
            row.alert
              ? labels.checkReading
              : pages > 1
                ? page + 1 + ' / ' + pages
                : row.heating
                  ? labels.heating
                  : ''
          "
          :warning="row.alert"
          :disabled="!available"
          @open="$emit('open', row.key)"
        />
        <button
          v-if="pages > 1"
          type="button"
          class="next-tool"
          :aria-label="labels.moreTools"
          @click="page = (page + 1) % pages"
          >›</button
        >
        <span v-if="!shownNozzles.length">{{ labels.waitingNozzle }}</span>
      </div>
      <home-card
        class="environment"
        :heading="labels.environment"
        :value="environmentValue"
        :detail="environmentDetail"
        :note="environmentNote"
        :warning="environment.some(item => item.alert)"
        :disabled="!available || !environment.length"
        @open="$emit('open')"
      />
    </template>
    <section
      v-else-if="displayed.length"
      class="home-temperatures"
      :class="{ 'print-grid': landscape }"
    >
      <header>
        <span class="thermal-heading"
          ><screen-icon :src="thermometer" />{{ labels.temperatures }}</span
        >
        <span v-if="!landscape">{{ labels.currentTarget }}</span>
      </header>
      <div
        class="temperature-grid"
        :class="{ 'two-columns': displayed.length === 4 }"
      >
        <template v-for="row in displayed">
          <home-card
            v-if="landscape"
            :key="row.key"
            :heading="row.label"
            :icon="row.icon"
            :value="row.current + ' / ' + row.target + ' °C'"
            :warning="row.alert"
            :badge="row.alert ? labels.checkReading : ''"
            compact
            :disabled="!available"
            @open="$emit('open', row.key)"
          />
          <button
            v-else
            :key="row.key"
            type="button"
            :disabled="!available"
            @click="$emit('open', row.key)"
          >
            <screen-icon :src="row.icon" />
            <span class="measurement">
              <span>{{ row.label }}</span>
              <span
                ><strong :class="{ alert: row.alert || row.heating }">{{ row.current }}</strong> /
                {{ row.target }}</span
              >
            </span>
          </button>
        </template>
      </div>
    </section>
    <filament-panel
      v-if="reelTools.length"
      :landscape="landscape"
      :print-active="printActive"
      :can-feed="canFeed"
      :nozzles="reelTools"
      :feed-fault="feedFault"
      @fault="$emit('fault')"
      @open="$emit('material', $event)"
    />
  </div>
</template>

<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import ControlMixin from './ControlMixin'
import { dryerKey, roomKey, toolKey } from './controls'
import { bufferRows } from './feeds'
import FilamentPanel from './FilamentPanel.vue'
import { dashboardKeys, feedDescription } from './home'
import HomeCard from './HomeCard.vue'
import bed from './icons/home-bed.svg'
import dryer from './icons/home-filament-chamber.svg'
import nozzle from './icons/home-nozzle.svg'
import chamber from './icons/home-print-chamber.svg'
import thermometer from './icons/home-thermometer.svg'
import { screenLabels } from './labels'
import { thermalIssue, unusedT1 } from './printer'
import ScreenIcon from './ScreenIcon.vue'

@Component({ components: { HomeCard, FilamentPanel, ScreenIcon } })
export default class TemperaturePanel extends ControlMixin {
  @Prop({ type: String, default: '' }) readonly feedFault!: string
  @Prop({ type: Boolean, required: true }) readonly available!: boolean
  @Prop({ type: Boolean, required: true }) readonly printActive!: boolean
  @Prop({ type: Boolean, required: true }) readonly landscape!: boolean
  @Prop({ type: Boolean, required: true }) readonly canFeed!: boolean
  @Prop({ type: Boolean, default: true }) readonly active!: boolean
  readonly thermometer = thermometer
  page = 0

  get labels() {
    return screenLabels(this.$i18n.locale)
  }
  get groups() {
    return dashboardKeys(this.heatOptions.map(row => row.key))
  }
  get buffers() {
    return bufferRows(this.machine)
  }
  get pages() {
    return Math.ceil(this.groups.tools.length / 2)
  }

  @Watch('printerKey')
  resetPage() {
    this.page = 0
  }

  reading(key: string) {
    const row = this.heatOptions.find(item => item.key === key)
    const temperature = row ? this.displayTemperature(row) : NaN
    const original = this.heaters.find(item => item.key === key)
    const unused = unusedT1(key, this.machine, original)
    const known = this.available && row != null && !original?.disconnected && !unused
    const alert = !unused && !!original && !!thermalIssue(original)
    return {
      key,
      current: known && Number.isFinite(temperature) ? String(Math.round(temperature)) : '—',
      target:
        known && Number.isFinite(row.target)
          ? row.target === 0
            ? this.labels.off
            : String(Math.round(row.target))
          : '—',
      heating: !!known && row.target > 0 && temperature < row.target - 2,
      alert
    }
  }
  // Filament cards do not depend on changes to the nozzle temperature.
  get toolLabels() {
    return this.groups.tools.map(tool => ({
      tool,
      icon: nozzle,
      label: this.labels.nozzle + ' ' + (tool + 1),
      source: feedDescription(tool, this.buffers, this.buffered, this.labels, this.machine)
    }))
  }
  get reelTools() {
    return this.landscape
      ? this.toolLabels.slice(this.page * 2, this.page * 2 + 2)
      : this.toolLabels
  }
  get nozzles() {
    return this.toolLabels.map(tool => ({ ...tool, ...this.reading(toolKey(tool.tool)) }))
  }
  get shownNozzles() {
    return this.landscape ? this.nozzles.slice(this.page * 2, this.page * 2 + 2) : this.nozzles
  }
  get environment() {
    return this.groups.environment.map(key => {
      const row = this.heatOptions.find(item => item.key === key)
      const label =
        key === 'heater_bed'
          ? this.labels.bed
          : key === roomKey
            ? this.labels.chamber
            : key === dryerKey
              ? this.labels.dryer
              : row
                ? this.heaterLabel(row)
                : key
      const icon =
        key === roomKey
          ? chamber
          : key === dryerKey
            ? dryer
            : key.includes('heater_bed')
              ? bed
              : thermometer
      return { ...this.reading(key), label, icon }
    })
  }
  get readings() {
    if (!this.active || (this.landscape && !this.printActive)) return
    return [...this.nozzles, ...this.environment]
  }
  displayed: NonNullable<TemperaturePanel['readings']> = []
  @Watch('readings', { immediate: true })
  showValues() {
    const rows = this.readings
    if (!rows) return
    if (
      this.displayed.length !== rows.length ||
      rows.some((row, i) => {
        const last = this.displayed[i]
        return (
          row.key !== last.key ||
          row.label !== last.label ||
          row.current !== last.current ||
          row.target !== last.target ||
          row.alert !== last.alert ||
          row.heating !== last.heating
        )
      })
    ) {
      this.displayed = rows
    }
  }
  get environmentValue() {
    return (
      this.environment
        .slice(0, 2)
        .map(row => row.current + ' °C')
        .join(' / ') || '—'
    )
  }
  get environmentDetail() {
    return this.environment
      .slice(0, 2)
      .map(row => row.label + ' · ' + row.target)
      .join(' / ')
  }
  get environmentNote() {
    if (!this.environment.length) return this.labels.noData
    return this.environment.length > 2
      ? this.labels.more + ' ' + (this.environment.length - 2)
      : this.labels.allHeaters
  }
}
</script>

<style scoped lang="scss">
.home-readings {
  display: contents;
}
.nozzles {
  grid-area: nozzles;
  display: flex;
  gap: 12px;
  min-width: 0;
  align-items: stretch;
  .home-card {
    flex: 1;
    max-width: 480px;
  }
  > span {
    align-self: center;
    font-size: 20px;
    color: var(--muted);
  }
}
.next-tool {
  flex: 0 0 64px;
  border: 1px solid var(--border);
  background: var(--surface);
  font-size: 28px;
  border-radius: 12px;
}
.environment {
  grid-area: environment;
}
.home-temperatures {
  min-width: 0;
  padding: 10px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 16px;
  header {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 16px;
    margin-bottom: 6px;
    .tt-symbol {
      width: 18px;
      height: 18px;
    }
    .thermal-heading {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    span:not(.thermal-heading) {
      color: var(--muted);
      margin-left: auto;
    }
  }
}
.temperature-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px 8px;
  &.two-columns {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  > button:not(.home-card) {
    min-width: 0;
    height: 54px;
    background: var(--panel);
    border-radius: 8px;
    display: flex;
    align-items: center;
    gap: 6px;
    text-align: left;
    padding: 3px 5px;
    .tt-symbol {
      width: 22px;
      height: 22px;
      color: var(--text);
    }
  }
}
.measurement {
  display: grid;
  min-width: 0;
  color: var(--muted);
  font-size: 14px;
  > span {
    white-space: nowrap;
    text-overflow: ellipsis;
    overflow: hidden;
  }
  strong {
    font-weight: 500;
    font-size: 24px;
    color: var(--text);
  }
  .alert {
    color: var(--amber);
  }
}
.print-grid {
  grid-area: heat;
  display: flex;
  flex-direction: column;
  border: none;
  padding: 0;
  background: none;
  .temperature-grid {
    flex: 1;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    grid-auto-rows: minmax(72px, 1fr);
    overflow: auto;
    scrollbar-width: thin;
    &.two-columns,
    &:has(> :nth-child(2):last-child) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
}
@container (max-width:430px) {
  .temperature-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .home-temperatures header {
    font-size: 14px;
  }
  .measurement strong {
    font-size: 21px;
  }
}
@container (max-width:355px) {
  .temperature-grid > button:not(.home-card) .tt-symbol {
    width: 16px;
    height: 16px;
  }
  .measurement {
    font-size: 12px;
  }
}
@container (max-width:870px) {
  .print-grid .temperature-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-auto-rows: minmax(56px, 1fr);
  }
}
@container (max-height:540px) {
  .print-grid .temperature-grid {
    grid-auto-rows: minmax(54px, 1fr);
  }
}
</style>
