<template>
  <div class="xyz-jog">
    <div class="jog-preferences">
      <div class="jog-position">{{ position }}</div>
      <span>{{ words.stepUnits }}</span>
      <div class="xyz-steps">
        <button
          v-for="n in steps"
          :key="n"
          type="button"
          :aria-pressed="n === step"
          :class="{ 'main-key': n === step }"
          :disabled="!canJog"
          @click="$emit('step', n)"
          >{{ n }}</button
        >
        <button
          class="xyz-custom"
          type="button"
          :aria-label="words.custom"
          :disabled="!canJog"
          @click="$emit('edit')"
          ><span>{{ words.custom }} · {{ step }}</span><b>…</b></button
        >
      </div>
    </div>
    <div class="jog-matrix">
      <button
        v-for="(key, i) in directions"
        :key="i"
        type="button"
        :data-direction="key"
        :class="'direction-' + i"
        :disabled="!canJog || !move(key)"
        @click="submit(key)"
      >
        <span
          class="xyz-arrow"
          :style="iconMask(arrows[i])"
        ></span>
        <span><i>{{ glyphs[i] }} </i>{{ key.replace('-', '−') }}</span>
      </button>
      <button
        type="button"
        class="direction-home"
        :disabled="!enabled || !supports('G28')"
        @click="home"
      >
        <span
          class="xyz-arrow"
          :style="iconMask(homeIcon)"
        ></span>
        <span>{{ words.home }}</span>
      </button>
      <span class="xyz-z">Z</span>
    </div>
  </div>
</template>
<script lang="ts">
import { Component, Prop } from 'vue-property-decorator'
import ControlMixin from './ControlMixin'
import down from './icons/arrow-down.svg'
import left from './icons/arrow-left.svg'
import right from './icons/arrow-right.svg'
import up from './icons/arrow-up.svg'
import lower from './icons/down_low.svg'
import homeIcon from './icons/home_all.svg'
import lift from './icons/up_low.svg'
import { languageId } from './settingsLabels'
import { xyzDirections, xyzHomed, xyzMove } from './xyzJog'
import locales from './xyzLocales.json'

@Component
export default class XyzJog extends ControlMixin {
  @Prop(Number) readonly step!: number
  @Prop(Boolean) readonly enabled!: boolean
  readonly steps = [0.01, 0.1, 1, 5]
  readonly arrows = [up, right, down, left, lift, lower]
  readonly homeIcon = homeIcon
  readonly glyphs = ['↑', '→', '↓', '←', '↑', '↓']
  get words() {
    return locales[languageId(this.$i18n.locale)]
  }
  get position() {
    const values = this.machine.gcode_move?.gcode_position
    if (
      !values ||
      !xyzHomed(this.machine.toolhead) ||
      ![0, 1, 2].every(i => Number.isFinite(values[i]))
    ) {
      return this.words.notHomed
    }
    return this.words.xyz.replace(/%([1-3])/g, (_, i: string) => values[Number(i) - 1].toFixed(2))
  }
  get canJog() {
    return this.enabled && xyzHomed(this.machine.toolhead) && this.supports('UI_MOVE')
  }
  get directions() {
    return xyzDirections(this.machine['gcode_macro VAR_MODEL']?.jog_turn)
  }
  move(key: string) {
    return xyzMove(key, this.step, this.machine.toolhead)
  }
  submit(key: string) {
    if (!this.canJog || !this.move(key)) return
    this.$emit('moving')
    this.runChecked(
      () => (this.canJog && this.idle && !document.hidden ? this.move(key) : undefined),
      this.step >= 10 ? key + ' ' + this.step + ' mm\n' + this.ui.moveConfirm : undefined
    )
  }
  home() {
    this.$emit('moving')
    this.runChecked(
      () =>
        this.enabled && this.idle && !document.hidden && this.supports('G28') ? 'G28' : undefined,
      this.ui.homeConfirm
    )
  }
}
</script>
<style lang="scss" scoped>
.xyz-jog {
  flex: 1;
  display: grid;
  grid-template-columns: minmax(204px, 320px) minmax(315px, 1fr);
  align-items: start;
  column-gap: 16px;
  min-height: 256px;
  .jog-preferences {
    display: flex;
    flex-direction: column;
    gap: 12px;
    line-height: 27px;
    color: var(--muted);
    font-size: 18px;
    overflow: auto;
    max-height: 100%;
    scrollbar-width: thin;
  }
  .xyz-steps {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    button {
      height: 64px;
    }
  }
  .xyz-custom {
    grid-column: 1/-1;
    b {
      display: none;
    }
  }
  .jog-matrix {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    grid-template-rows: repeat(3, minmax(0, 1fr));
    gap: 8px;
    height: 100%;
    width: min(100%, 500px);
    max-height: 352px;
    place-self: center;
    transform: translateX(clamp(-15px, calc(210px - 25cqw), 0px));
    .direction-0 {
      grid-area: 1/2;
    }
    .direction-1 {
      grid-area: 2/3;
    }
    .direction-2 {
      grid-area: 3/2;
    }
    .direction-3 {
      grid-area: 2/1;
    }
    .direction-4 {
      grid-area: 1/4;
    }
    .direction-5 {
      grid-area: 3/4;
    }
    .direction-home {
      grid-area: 2/2;
    }
    .xyz-z {
      grid-area: 2/4;
      place-self: center;
      color: var(--muted);
      font-size: 22px;
    }
    button {
      min-width: 0;
      font-size: 18px;
      line-height: 1.3;
      flex-direction: column;
      gap: 12px;
      i {
        display: none;
      }
      .xyz-arrow {
        width: 38px;
        height: 38px;
        background-color: var(--muted);
        mask-size: contain;
        mask-repeat: no-repeat;
        mask-position: center;
      }
    }
  }
}
@container (max-aspect-ratio:1/1) or (max-width:619px) {
  .xyz-jog {
    display: block;
    flex: none;
    .jog-preferences {
      gap: 0;
      max-height: none;
      > span {
        font-size: 14px;
        line-height: 21px;
      }
    }
    .xyz-steps {
      gap: var(--cal-gap);
      grid-template-columns: repeat(5, minmax(0, 1fr));
      button {
        padding: 2px;
      }
    }
    .xyz-custom {
      grid-column: auto;
      span {
        display: none;
      }
      b {
        display: inline;
        font-weight: 400;
      }
    }
    .jog-matrix {
      margin: 20px auto 0;
      width: min(100%, 444px);
      height: auto;
      max-height: none;
      transform: none;
      gap: var(--cal-gap);
      padding: var(--cal-gap);
      border: 1px solid var(--line);
      border-radius: 16px;
      background: var(--bar);
      .xyz-z {
        display: none;
      }
      button {
        padding: 1px;
        font-size: clamp(14px, 4cqw, 22px);
        aspect-ratio: 1;
        white-space: nowrap;
        .xyz-arrow {
          display: none;
        }
        i {
          display: inline;
          font-style: normal;
        }
      }
    }
  }
}
@container (max-width:490px) {
  .xyz-jog .jog-matrix button {
    font-size: clamp(12px, 3.6cqw, 17px);
  }
}
@container (min-width:620px) and (max-height:515px) {
  .xyz-jog {
    min-height: 240px;
    .jog-preferences {
      gap: 6px;
    }
    .xyz-steps button {
      height: 54px;
    }
    .jog-matrix button {
      gap: 4px;
    }
  }
}
</style>
