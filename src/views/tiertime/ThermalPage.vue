<template>
  <section
    class="thermal-page"
    :class="{ single: singleCard }"
  >
    <div
      v-if="printing && !fans"
      class="thermal-notice warn"
      >{{ ui.lockedNozzle }}</div
    >
    <div
      v-if="fans && !landscape"
      class="thermal-notice"
      >{{ ui.fanNotice }}</div
    >
    <div
      v-if="count"
      ref="readingsBody"
      class="thermal-body"
    >
      <div
        class="thermal-grid"
        :class="{ dense: paged, 'fan-grid': fans, 'heat-grid': !fans, 'one-row': rows === 1 }"
      >
        <template v-if="fans">
          <button
            v-for="fan in visibleFans"
            :key="fan.key"
            type="button"
            class="temperature-key"
            :class="{ readout: !fan.command }"
            :data-fan="fan.name"
            :disabled="!safe || pending || !fan.command"
            @click="spin(fan.key)"
          >
            <span class="reading-head">
              <span
                v-if="!landscape"
                class="work-icon"
                :style="iconMask(fanIcon)"
              />
              <span :title="fan.label">{{ fan.label }}</span>
            </span>
            <span class="reading-value">{{ fan.percent }}</span>
            <span class="reading-note">{{ fan.command ? ui.fanStep : ui.readOnly }}</span>
          </button>
        </template>
        <template v-else>
          <heat-tile
            v-for="item in visibleHeaters"
            :key="item.key"
            :tile="item"
            :caption="heatCaption(item, landscape)"
            :wide="landscape"
            :enabled="active && safe && !pending"
            :live="live"
            :readings="readings"
            :printer-key="printerKey"
            :auto-open="initialKey === item.key"
            @editing="keypad = $event"
            @apply="applyHeat"
            @edited="$emit('edited')"
          />
        </template>
      </div>
      <panel-pager
        v-if="paged"
        :value="page"
        :count="count"
        :size="pageSize"
        @input="setPage"
      />
    </div>
    <div
      v-else
      class="empty-readings"
      >{{ ui.noObjects }}</div
    >
    <div
      v-if="!fans && (hasTimer || hasTargets || groups.zones.length)"
      class="thermal-actions"
    >
      <button
        v-if="groups.zones.length"
        type="button"
        class="zone-link"
        @click="toggleZones"
      >
        {{ zones ? ui.primaryHeaters : ui.moreHeaters + ' · ' + groups.zones.length }}
      </button>
      <button
        v-if="hasTargets"
        type="button"
        class="cool-all danger-key"
        :disabled="!live"
        @click="off"
      >
        <v-icon>$snowflake</v-icon>{{ ui.heatersOff }}
      </button>
      <button
        v-if="hasTimer"
        type="button"
        class="main-key"
        :disabled="!canOpen"
        @click="openTimer"
      >
        {{ ui.timed }}{{ active && running && !showTimer ? ' · ' + remaining : '' }}
      </button>
    </div>
    <timed-preheat
      v-if="active && hasTimer && showTimer"
      :wide="landscape"
      :running="running"
      :remaining="running ? remaining : ''"
      @close="closeTimer"
    />
  </section>
</template>
<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import type { Fan } from '@/store/printer/types'
import ControlMixin from './ControlMixin'
import { cycleFan, numberValue, record, timerState } from './controls'
import HeatTile from './HeatTile.vue'
import fanIcon from './icons/fan.svg'
import PanelPager from './PanelPager.vue'
import { panelSession } from './panelSession'
import { thermalGroups, visiblePage } from './thermalLayout'
import TimedPreheat from './TimedPreheat.vue'

@Component({ components: { HeatTile, TimedPreheat, PanelPager } })
export default class ThermalPage extends ControlMixin {
  @Prop({ required: true, type: Boolean }) readonly fans!: boolean
  @Prop({ type: String, default: '' }) readonly initialKey!: string
  @Prop({ type: Boolean, required: true }) readonly landscape!: boolean
  @Prop(Boolean) readonly preheat!: boolean
  @Prop({ type: Boolean, default: true }) readonly active!: boolean
  keypad = false
  readonly readings: Record<string, number> = {}
  get visibleValues() {
    if (!this.active || this.fans || this.keypad || this.showTimer) return
    return this.visibleHeaters.map(item => [item.key, this.displayTemperature(item)] as const)
  }
  @Watch('visibleValues', { immediate: true })
  refreshValues() {
    for (const [key, temperature] of this.visibleValues ?? []) {
      if (this.readings[key] !== temperature) this.$set(this.readings, key, temperature)
    }
  }
  @Watch('active')
  park() {
    if (!this.active) {
      this.cancelConfirmation()
      this.closeTimer()
      this.page = 0
      this.zones = false
    }
  }
  private observer?: ResizeObserver
  compact = false
  zones = false
  page = 0
  get groups() {
    return thermalGroups(this.heatOptions)
  }
  get entries() {
    return this.zones && this.groups.zones.length ? this.groups.zones : this.groups.main
  }
  get count() {
    return this.fans ? this.outputs.length : this.entries.length
  }
  get pageSize() {
    return this.landscape ? (this.compact ? 2 : 4) : Math.max(this.count, 1)
  }
  get paged() {
    return this.count > this.pageSize
  }
  get singleCard() {
    return !this.fans && this.count === 1
  }
  get rows() {
    return Math.ceil(Math.min(this.count, this.pageSize) / 2)
  }
  get offset() {
    return visiblePage(this.count, this.pageSize, this.page) * this.pageSize
  }
  get visibleHeaters() {
    return this.entries.slice(this.offset, this.offset + this.pageSize)
  }
  get visibleFans() {
    return this.outputs.slice(this.offset, this.offset + this.pageSize)
  }
  get hasTargets() {
    return this.heatOptions.some(row => row.target > 0) || this.running
  }
  created() {
    this.zones = this.groups.zones.some(r => r.key === this.initialKey)
    this.focusInitial()
  }
  mounted() {
    if (!panelSession.active) {
      this.observer = new ResizeObserver(([entry]) => {
        this.compact = entry.contentRect.height < 400
      })
      this.observer.observe(this.$el)
    }
    if (this.preheat) {
      if (this.canOpen) this.openTimer()
      this.$emit('opened')
    }
  }
  beforeDestroy() {
    this.observer?.disconnect()
  }
  @Watch('pageSize')
  @Watch('count')
  focusInitial() {
    const index = this.entries.findIndex(r => r.key === this.initialKey)
    this.page =
      index >= 0 && !this.fans
        ? Math.floor(index / this.pageSize)
        : visiblePage(this.count, this.pageSize, this.page)
  }
  setPage(page: number) {
    this.page = page
    // On short phones the pager scrolls with the readings. Show the new
    // heater names immediately, without following live value changes.
    const body = this.$refs.readingsBody as HTMLElement | undefined
    if (body && !panelSession.active) body.scrollTop = 0
  }
  @Watch('fans')
  @Watch('printerKey')
  resetList() {
    this.setPage(0)
    this.zones = false
    this.$emit('edited')
  }
  toggleZones() {
    this.zones = !this.zones
    this.setPage(0)
  }
  readonly fanIcon = fanIcon
  showTimer = false
  get outputs() {
    const outputs: Fan[] = this.$typedGetters['printer/getAllFans']
    return outputs
      .filter(fan => fan.type === 'fan_generic' || fan.type === 'fan')
      .map(fan => {
        const max = numberValue(record(fan).max_power) ?? 1
        const speed = Number.isFinite(fan.speed) && max > 0 ? fan.speed / max : NaN
        const label =
          fan.name === 'fan0' || fan.name === 'fan2' || fan.name === 'fan3'
            ? this.landscape
              ? this.ui[fan.name]
              : fan.name === 'fan0'
                ? this.ui.modelFan
                : fan.name === 'fan2'
                  ? this.ui.printRoom
                  : this.ui.filterFan
            : this.landscape && fan.type === 'fan_generic'
              ? fan.name
              : fan.prettyName
        return {
          key: fan.key,
          name: fan.name,
          label,
          percent:
            !fan.disconnected && speed >= 0 && speed <= 1 ? Math.round(100 * speed) + '%' : '—',
          command:
            fan.controllable && !fan.disconnected
              ? cycleFan(fan.name, speed, fan.type === 'fan')
              : undefined
        }
      })
  }

  spin(key: string) {
    this.runChecked(() => this.outputs.find(fan => fan.key === key)?.command)
  }

  get timer() {
    return record(this.machine[timerState])
  }
  get hasTimer() {
    return (
      Number(this.timer.enabled) === 1 &&
      this.supports('START_PREHEAT') &&
      this.supports('STOP_PREHEAT')
    )
  }
  get running() {
    return this.hasTimer && Number(this.timer.active) === 1
  }
  get remaining() {
    const deadline = numberValue(this.timer.deadline)
    const now = numberValue(this.machine.toolhead.estimated_print_time)
    if (deadline === undefined || now === undefined) return '—'
    const seconds = Math.max(0, Math.ceil(deadline - now))
    return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
      .map((n, i) => (i ? String(n).padStart(2, '0') : String(n)))
      .join(':')
  }
  get canOpen() {
    return (
      this.active &&
      this.hasTimer &&
      Number(this.timer.handoff_pending) !== 1 &&
      (this.running ? this.safe && !this.pending : this.idle)
    )
  }
  openTimer() {
    if (this.canOpen) this.showTimer = true
  }
  @Watch('fans')
  @Watch('canOpen')
  @Watch('running')
  @Watch('printerKey')
  closeTimer() {
    this.showTimer = false
  }
  async off() {
    if (!this.live) return
    await this.runChecked(
      () => {
        const commands = ['TURN_OFF_HEATERS']
        if (this.running) commands.push('STOP_PREHEAT')
        if (this.heatRows.some(item => item.remote && item.target > 0 && item.editable)) {
          commands.push('SET_FMROOM_TEMP TEMP=0')
        }
        return commands.join('\n')
      },
      this.ui.allOff,
      true
    )
  }
}
</script>
<style scoped lang="scss">
.thermal-page {
  display: flex;
  flex-direction: column;
  gap: var(--tile-gap);
  min-height: 0;
  padding: var(--inset);
  width: 100%;
  max-width: 992px;
  flex: 1;
}
.thermal-notice {
  color: var(--muted);
  font-size: 16px;
  line-height: 1.4;
}
.thermal-body {
  display: flex;
  flex-direction: column;
  min-height: 0;
  flex: 1;
  gap: var(--tile-gap);
  overflow: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--border) transparent;
}
.thermal-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-auto-rows: minmax(0, 1fr);
  gap: var(--tile-gap);
  height: 372px;
  min-height: calc(208px + var(--tile-gap));
  &.one-row {
    height: 180px;
    min-height: 104px;
  }
}
.tt-landscape .single .thermal-grid {
  grid-template-columns: minmax(0, 480px);
}
.tt-pager {
  flex: 0 0 var(--pager-size);
}
.thermal-actions {
  display: flex;
  align-items: center;
  gap: var(--tile-gap);
  flex: none;
  button {
    height: var(--action-size);
    min-height: 0;
    font-size: 20px;
    padding: 6px 18px;
  }
  .main-key {
    margin-left: auto;
    width: 224px;
    font-size: 22px;
    font-weight: 600;
  }
}
.empty-readings {
  flex: 1;
  display: grid;
  place-items: center;
  color: var(--muted);
  font-size: 22px;
}
.tt-portrait .thermal-page {
  padding: 0 var(--inset) 12px;
  .thermal-grid {
    flex: none;
    height: auto;
    min-height: 0;
    grid-auto-rows: 128px;
  }
  .fan-grid {
    grid-auto-rows: 144px;
  }
  .thermal-actions {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(175px, 100%), 1fr));
  }
  .thermal-actions .main-key {
    width: 100%;
    grid-column: 1/-1;
  }
}
@container (max-width:519px) or (max-height:540px) {
  .thermal-notice {
    font-size: 14px;
  }
  .thermal-page .thermal-actions button {
    padding: 4px 8px;
    font-size: 16px;
  }
  .tt-landscape .thermal-actions .main-key {
    width: 182px;
  }
  .tt-portrait .thermal-page {
    .thermal-grid {
      grid-auto-rows: 98px;
    }
    .thermal-actions {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .thermal-actions button:only-child {
      grid-column: 1/-1;
    }
    .thermal-actions button {
      font-size: 15px;
    }
    .thermal-actions .main-key {
      font-size: 18px;
    }
    .thermal-actions .main-key:nth-child(2):last-child {
      grid-column: auto;
      font-size: 16px;
    }
  }
}
@container (max-height:420px) {
  .tt-phone.tt-landscape .thermal-page {
    --inset: 6px;
    --tile-gap: 6px;
    --action-size: 40px;
    .thermal-grid {
      flex: 1 0 auto;
      height: auto;
      min-height: 0;
      grid-auto-rows: minmax(84px, 1fr);
    }
    ::v-deep button.temperature-key {
      padding: 5px 8px;
    }
    .thermal-actions button {
      font-size: 14px;
    }
  }
}
// On very short phones the actions would leave no room for the current reading.
@container (max-height:270px) {
  .tt-phone.tt-landscape .thermal-page {
    display: grid;
    grid-template: 'notice notice' auto 'readings actions' minmax(0, 1fr) / minmax(0, 1fr) auto;
    padding-top: 0;
    .thermal-notice {
      grid-area: notice;
    }
    .thermal-body,
    .empty-readings {
      grid-area: readings;
    }
    .thermal-actions {
      grid-area: actions;
      flex-direction: column;
      overflow: auto;
      width: clamp(106px, 20cqw, 146px);
      scrollbar-width: thin;
      button {
        width: 100%;
        flex: none;
        padding: 2px 4px;
      }
    }
  }
}
</style>
