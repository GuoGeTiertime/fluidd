<template>
  <div class="motion-page">
    <div class="motion-settings">
      <div class="coordinates">
        <span
          v-for="(axis, index) in axes"
          :key="axis"
          >{{ axis }} <span>{{ position(index) }}</span></span
        >
      </div>
      <span class="step-label">{{ ui.step }}</span>
      <div class="steps">
        <button
          v-for="amount in steps"
          :key="amount"
          type="button"
          :aria-pressed="step === amount"
          @click="step = amount"
        >
          {{ amount }}<span class="wide-unit"> mm</span>
        </button>
        <button
          type="button"
          class="fine"
          :aria-pressed="fine"
          @click="fine = !fine"
        >
          {{ ui.fine }}<span class="wide-unit"> · {{ distance }} mm</span>
        </button>
      </div>
      <div class="home-row">
        <span
          class="current-step"
          :class="{ warn: distance >= 100 }"
          >{{ ui.currentStep }} {{ distance }} mm<template v-if="distance >= 100">
            · {{ ui.confirmStep }}</template
          ></span
        >
        <button
          type="button"
          class="danger-key"
          :disabled="!idle"
          @click="home"
          >{{ ui.homeAxes }}</button
        >
      </div>
      <span
        v-if="distance >= 100"
        class="large-move warn"
        >{{ ui.largeMove }}</span
      >
      <span
        class="motion-notice"
        role="status"
        :class="{ warn: !allHomed || !idle }"
        >{{ motionNotice }}</span
      >
    </div>
    <div class="board">
      <div class="pad">
        <button
          v-for="(key, i) in keys"
          :key="i"
          type="button"
          class="jog"
          :data-jog="key"
          :class="'pos' + i"
          :disabled="!canMove(key)"
          @click="move(key)"
        >
          <span
            v-once
            class="work-icon"
            :style="iconMask(arrows[i])"
          />
          {{ key.replace('-', '−') }}
          <small v-if="i > 3">{{ i === 4 ? ui.upper : ui.lower }}</small>
        </button>
        <span
          class="center"
          :data-step="distance + ' mm'"
          >XY</span
        >
        <span class="z-position">Z <span>{{ position(2) }}</span></span>
      </div>
    </div>
  </div>
</template>

<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import ControlMixin from './ControlMixin'
import { directions, jogDistance, motionSteps } from './controls'
import down from './icons/arrow-down.svg'
import left from './icons/arrow-left.svg'
import right from './icons/arrow-right.svg'
import up from './icons/arrow-up.svg'
import lower from './icons/down_low.svg'
import lift from './icons/up_low.svg'

@Component
export default class MotionPage extends ControlMixin {
  readonly arrows = [up, right, down, left, lift, lower]
  readonly axes = ['X', 'Y', 'Z', 'E']
  readonly steps = motionSteps
  @Prop({ type: Boolean, default: true }) readonly active!: boolean
  @Watch('active')
  resetStep() {
    if (!this.active) {
      this.cancelConfirmation()
      this.step = 5
      this.fine = false
    }
  }
  step = 5
  fine = false
  get distance() {
    return this.step / (this.fine ? 10 : 1)
  }
  get motionNotice() {
    if (!this.live) return this.ui.waiting
    if (!this.idle) return this.ui.motionBusy
    const axes = this.machine.toolhead?.homed_axes ?? ''
    const xy = axes.includes('x') && axes.includes('y')
    if (!xy) return axes.includes('z') ? this.ui.xyNotHomed : this.ui.needHome
    return axes.includes('z') ? this.ui.axesReady : this.ui.zNotHomed
  }
  get keys() {
    const model = this.machine['gcode_macro VAR_MODEL']
    return [...directions(model?.jog_turn, !!model || this.supports('UI_MOVE')), 'Z-', 'Z+']
  }
  position(index: number) {
    if (!this.active) return '—'
    const value = this.machine.toolhead?.position?.[index]
    return Number.isFinite(value) ? value.toFixed(2) : '—'
  }
  home() {
    if (!this.active) return
    this.runChecked(() => (this.idle ? 'G28' : undefined), this.ui.homeConfirm)
  }
  canMove(key: string) {
    return this.idle && !!jogDistance(key, this.step, this.fine, this.machine.toolhead)
  }
  async move(key: string) {
    const move = jogDistance(key, this.step, this.fine, this.machine.toolhead)
    if (!this.active || !this.idle || !move) return
    const { axis, distance } = move
    const prompt =
      Math.abs(distance) >= 100 ? axis + ' ' + distance + ' mm\n' + this.ui.moveConfirm : undefined
    const build = () => {
      const check = jogDistance(key, this.step, this.fine, this.machine.toolhead)
      if (!this.idle || !check || check.distance !== distance || check.axis !== axis) return
      const z = axis === 'Z'
      if (this.supports('UI_MOVE')) {
        return 'UI_MOVE ' + axis + '=1 LEN=' + distance + ' SPEED=' + (z ? 50 : 100)
      }
      // Generic Klipper without the Tiertime motion macro.
      const rate = Math.min(
        z ? 5 : 50,
        z
          ? (this.machine.configfile.settings.printer?.max_z_velocity ?? 5)
          : this.machine.toolhead.max_velocity
      )
      if (!Number.isFinite(rate) || rate <= 0) return
      return (
        'SAVE_GCODE_STATE NAME=_tt_jog\nG91\nG1 ' +
        axis +
        distance +
        ' F' +
        Math.round(rate * 60) +
        '\nRESTORE_GCODE_STATE NAME=_tt_jog'
      )
    }
    await this.runChecked(build, prompt)
  }
}
</script>

<style scoped lang="scss">
.motion-page {
  flex: 1;
  display: grid;
  grid-template-rows: minmax(0, 1fr);
  justify-content: space-between;
  gap: 16px;
  padding: 16px;
  min-height: 0;
  color: var(--text);
  button {
    font-size: 22px;
    min-height: 0;
    padding: 4px;
    font-weight: 400;
  }
  .warn {
    color: var(--amber);
  }
}
.motion-settings {
  display: flex;
  flex-direction: column;
  gap: clamp(8px, calc(4cqh - 14px), 12px);
  min-width: 0;
  overflow: auto;
  scrollbar-width: thin;
  font-size: 18px;
  .coordinates {
    order: -2;
  }
  .home-row {
    order: -1;
  }
  .danger-key {
    width: 100%;
    height: 64px;
    border-color: var(--red);
  }
}
.coordinates {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  color: var(--muted);
  > span {
    display: flex;
    gap: 12px;
    align-items: center;
    white-space: nowrap;
  }
}
.steps {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  button {
    height: 64px;
    gap: 0;
    white-space: pre-wrap;
  }
  .fine {
    grid-column: 1/-1;
  }
}
.tt-landscape .steps button[aria-pressed='true'] {
  background: var(--blue);
  color: var(--on-blue);
  font-weight: 600;
  box-shadow: none;
}
.current-step,
.jog small {
  display: none;
}
.motion-notice {
  color: var(--muted);
  line-height: 1.35;
}
.board {
  min-width: 0;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.pad {
  width: 100%;
  height: 100%;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  grid-template-rows: repeat(3, minmax(80px, 112px));
  align-content: space-evenly;
  gap: 8px;
  .jog,
  .z-position,
  .center {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
  }
  .jog {
    font-size: 18px;
    gap: 8px;
    &:disabled {
      color: #8a94a1;
      border-color: var(--line);
      background: var(--panel);
    }
    &:disabled .work-icon {
      color: inherit;
    }
  }
  .work-icon {
    width: 40px;
    height: 40px;
    color: var(--muted);
  }
}
.center,
.z-position {
  color: var(--muted);
}
.center {
  grid-area: 2/2;
  font-size: 24px;
}
.z-position {
  grid-area: 2/4;
  font-size: 18px;
  gap: 3px;
}
.pos0 {
  grid-area: 1/2;
}
.pos1 {
  grid-area: 2/3;
}
.pos2 {
  grid-area: 3/2;
}
.pos3 {
  grid-area: 2/1;
}
.pos4 {
  grid-area: 1/4;
}
.pos5 {
  grid-area: 3/4;
}
.tt-landscape .motion-page {
  grid-template-columns: minmax(0, min(41%, 360px)) minmax(0, 1fr);
  .board {
    max-width: 500px;
    width: 100%;
    justify-self: end;
  }
  .motion-notice:lang(en) {
    font-size: 15px;
  }
}
.tt-portrait .motion-page {
  --key-size: clamp(64px, 16cqw, 96px);
  --pitch-gap: clamp(5px, 2cqw, 12px);
  display: flex;
  flex-direction: column;
  flex: none;
  gap: 16px;
  padding: 0 24px 16px;
  .motion-settings {
    display: contents;
  }
  .coordinates {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    font-size: 16px;
    height: 44px;
    order: 0;
    > span {
      gap: 8px;
    }
  }
  .step-label {
    font-size: 16px;
    color: var(--muted);
    margin-bottom: -6px;
  }
  .steps {
    border-radius: 12px;
    background: var(--panel);
    display: grid;
    grid-template-columns: repeat(4, minmax(0, min(15%, 76px))) minmax(0, 1fr);
    gap: 0;
    align-items: center;
    .wide-unit {
      display: none;
    }
    button {
      margin: 4px;
      height: 56px;
      background: transparent;
      border: 1px solid transparent;
      border-radius: 8px;
      &[aria-pressed='true'] {
        background: var(--selected);
        border-color: var(--blue);
        box-shadow: none;
      }
    }
    .fine {
      grid-column: auto;
      position: relative;
    }
    .fine::before {
      content: '';
      position: absolute;
      left: -5px;
      width: 1px;
      height: 40px;
      background: var(--line);
    }
  }
  .home-row {
    order: 0;
    display: flex;
    gap: 16px;
    align-items: center;
    .danger-key {
      width: 160px;
      flex: none;
    }
  }
  .current-step {
    display: block;
    flex: 1;
    min-width: 0;
    font-size: 16px;
    color: var(--blue);
    &.warn {
      color: var(--amber);
    }
  }
  .large-move {
    display: none;
  }
  .motion-notice {
    order: 1;
    font-size: 18px;
  }
  .board {
    align-self: center;
    width: min(100%, calc(4 * var(--key-size) + 5 * var(--pitch-gap)));
    padding: var(--pitch-gap);
    background: var(--bar);
    border: 1px solid var(--line);
    border-radius: 16px;
  }
  .pad {
    gap: var(--pitch-gap);
    grid-template-rows: repeat(3, var(--key-size));
  }
  .jog small {
    display: block;
    color: inherit;
    font-size: 14px;
  }
  .jog.pos4,
  .jog.pos5 {
    gap: 2px;
    .work-icon {
      width: 30px;
      height: 30px;
    }
  }
  .z-position {
    font-size: 16px;
  }
}
@container (max-width:930px) or (max-height:590px) {
  .tt-landscape .motion-settings {
    font-size: 16px;
    gap: 8px;
    button {
      font-size: 18px;
      height: clamp(44px, 9.3cqh, 55px);
    }
    .fine {
      margin: 0;
    }
  }
  .tt-landscape .pad .work-icon {
    height: 32px;
    width: 32px;
  }
}
@container (max-width:519px) or (max-height:830px) {
  .tt-portrait .motion-page {
    padding: 0 16px 8px;
    gap: 8px;
    --key-size: clamp(64px, min(20cqw, 9.7cqh), 84px);
    .coordinates {
      font-size: 14px;
      gap: 4px;
      height: 36px;
      > span {
        gap: 4px;
      }
    }
    .step-label {
      font-size: 14px;
    }
    .steps button {
      height: 44px;
      margin: 2px;
      font-size: clamp(14px, 4cqw, 18px);
    }
    .home-row {
      gap: 8px;
    }
    .home-row .danger-key {
      width: 42%;
      height: 48px;
      font-size: 17px;
    }
    .current-step,
    .motion-notice {
      font-size: 14px;
    }
    .jog {
      font-size: 16px;
      gap: 3px;
    }
    .jog small {
      font-size: 11px;
    }
    .jog .work-icon {
      width: 28px;
      height: 28px;
    }
    .jog.pos4,
    .jog.pos5 {
      gap: 0;
      padding: 2px;
      .work-icon {
        width: 20px;
        height: 20px;
      }
    }
    .z-position {
      font-size: 14px;
    }
  }
}
@container (max-width:375px) {
  .tt-portrait .motion-page {
    .coordinates {
      height: 44px;
    }
    .coordinates > span {
      flex-direction: column;
      gap: 1px;
      align-items: start;
    }
    .steps button {
      padding-inline: 1px;
      font-size: 13px;
    }
  }
}
@container (max-height:540px) {
  .tt-landscape .motion-page {
    padding-block: 10px;
    .motion-settings {
      gap: 6px;
    }
    .motion-notice,
    .large-move {
      font-size: 14px;
    }
  }
}
@container (min-height:440px) {
  .tt-landscape .motion-page .pad {
    align-content: center;
  }
}
// Leave all six direction keys visible while settings scroll independently.
@container (max-height:420px) {
  .tt-phone.tt-landscape .motion-page {
    padding: 4px 6px;
    gap: 8px;
    .motion-settings {
      font-size: 14px;
      gap: 5px;
      button {
        height: 40px;
        font-size: 15px;
      }
    }
    .coordinates,
    .coordinates > span,
    .steps {
      gap: 4px;
    }
    .pad {
      grid-template-rows: repeat(3, minmax(40px, 1fr));
      gap: 4px;
      .jog {
        font-size: 14px;
        line-height: 1.1;
        gap: 1px;
        padding: 0;
      }
      .work-icon {
        height: clamp(18px, 9cqh, 30px);
        width: clamp(18px, 9cqh, 30px);
      }
    }
    .center {
      font-size: 16px;
      &::after {
        content: attr(data-step);
        font-size: 12px;
        white-space: nowrap;
        color: var(--blue);
      }
    }
    .z-position {
      font-size: 14px;
      gap: 1px;
    }
  }
}
</style>
