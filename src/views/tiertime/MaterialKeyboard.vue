<template>
  <v-dialog
    :value="true"
    fullscreen
    hide-overlay
    :transition="false"
    @input="!$event && $emit('close')"
  >
    <div
      class="tt-pad tt-network material-keyboard"
      :class="{ 'material-wide': wide, 'material-device': local }"
    >
      <network-keyboard
        :input="input"
        :words="words"
        :rows="wide"
        :pattern="pattern"
        :warning="warning"
        :hide-back="hideBack"
        @confirm="submit"
        @cancel="$emit('close')"
      />
    </div>
  </v-dialog>
</template>
<script lang="ts">
import { Component, Prop, Vue } from 'vue-property-decorator'
import type { Keyboard } from './network'
import NetworkKeyboard from './NetworkKeyboard.vue'
import { networkLabels } from './networkLabels'
import { isPanel } from './panelSession'
@Component({ components: { NetworkKeyboard } })
export default class MaterialKeyboard extends Vue {
  @Prop(Boolean) readonly hideBack!: boolean
  @Prop(Boolean) readonly password!: boolean
  @Prop(RegExp) readonly pattern?: RegExp
  @Prop(String) readonly warning?: string
  @Prop(String) readonly accept?: string
  @Prop(String) readonly title!: string
  @Prop(String) readonly initial!: string
  @Prop(String) readonly context!: string
  @Prop(Boolean) readonly wide!: boolean
  @Prop({ type: Number, default: 42 }) readonly limit!: number
  get words() {
    const labels = networkLabels(this.$i18n.locale)
    return this.accept ? { ...labels, confirm: this.accept } : labels
  }
  get local() {
    return isPanel(this.$route.query.panel)
  }
  get input(): Keyboard {
    return {
      title: this.title,
      hint: this.context,
      value: this.initial,
      max: this.limit,
      mode: this.password ? 'password' : 'text'
    }
  }
  submit(value: string) {
    this.$emit('apply', value.trim().slice(0, this.limit))
  }
}
</script>
<style lang="scss" src="./network.scss"></style>
<style lang="scss">
.tt-pad.tt-network.material-keyboard {
  height: 100%;
  padding: 0;
  display: block;
  .net-keyboard {
    overscroll-behavior: contain;
    button {
      font-weight: 400;
      &.net-back {
        min-height: 64px;
      }
      &.net-primary {
        color: var(--on-blue, #071e33);
        font-weight: 700;
      }
    }
    input {
      border: 2px solid var(--blue);
      border-radius: 12px;
      background: var(--panel);
      color: var(--text);
      font-weight: 400;
    }
    .net-utility button {
      min-height: 72px;
    }
    .net-key-actions button {
      min-height: 80px;
    }
    .net-key-actions button:first-child {
      width: min(180px, 33vw);
    }
  }
  @media (max-width: 455px) and (orientation: portrait) {
    .net-keyboard {
      gap: 8px;
      .net-keys {
        grid-template-columns: repeat(6, minmax(0, 1fr));
        gap: 6px;
      }
      .net-keys button {
        min-height: 44px;
        height: clamp(44px, 20dvh - 79px, 74px);
      }
      .net-utility {
        flex-wrap: nowrap;
        gap: 5px;
        margin-top: 8px;
      }
      .net-utility button {
        min-height: 52px;
        flex: 1;
        padding: 1px;
        font-size: 15px;
      }
      .net-key-actions button {
        min-height: 58px;
      }
    }
  }
  @media (min-width: 456px) and (max-width: 519px) and (orientation: portrait) {
    .net-keyboard {
      gap: 12px;
      padding: 12px 16px 16px;
      --net-button: 22px;
      --net-small: 16px;
      .net-back {
        width: 112px;
      }
      .net-keys {
        grid-template-columns: repeat(6, minmax(0, 1fr));
        gap: 8px;
      }
      .net-keys button {
        height: clamp(64px, 20cqh - 94px, 96px);
      }
      .net-utility {
        flex-wrap: nowrap;
      }
      .net-utility button {
        flex: 1;
      }
    }
  }
  .net-key-actions button:last-child {
    margin-right: 0;
  }
  &:not(.material-wide) .net-keyboard > .net-line {
    min-height: 64px;
  }
  // Leave the bottom-left Fluidd stop control clear on small screens.
  @media (max-width: 599.98px) {
    &:not(.material-device) .net-key-actions {
      width: 100%;
      max-width: calc(100% - 56px);
      justify-self: end;
    }
  }
  &.material-device:not(.material-wide) .net-key-actions {
    margin-right: 16.667vw;
  }
  &.material-wide {
    .net-keyboard {
      padding: 12px;
      gap: 8px 12px;
      grid-template-columns: min(240px, 28vw) minmax(0, 1fr);
      grid-template-rows: clamp(72px, 21.66667vh - 28px, 120px) minmax(268px, 1fr) 80px;
      > .net-line {
        align-items: flex-start;
        overflow: auto;
        font-size: 20px;
        line-height: 29px;
        padding-right: 0;
      }
    }
    .net-key-input {
      align-self: center;
      input {
        border-radius: 0;
        background: #fff;
        color: #102535;
        caret-color: #102535;
        &::placeholder {
          color: #96acc4;
        }
      }
    }
    .net-key-scroll,
    .net-key-actions {
      grid-column: 1/-1;
    }
    .net-key-scroll {
      scrollbar-width: thin;
    }
    .keyboard-row,
    .net-utility {
      display: flex;
      gap: 4px;
      min-width: min(676px, 100%);
      button {
        flex: 1;
        height: 64px;
        min-height: 64px;
        padding: 0;
      }
    }
    .keyboard-row + .keyboard-row,
    .net-utility {
      margin-top: 4px;
    }
    .net-utility button {
      &:first-child {
        flex: 0 0 96px;
      }
      &:nth-child(2):nth-last-child(3) {
        flex: 0 0 64px;
      }
      &:last-child {
        flex: 0 0 128px;
      }
    }
    .net-key-actions {
      justify-self: end;
      width: min(400px, 100%);
      button:first-child {
        width: min(160px, 40%);
      }
    }
  }
}
@media (orientation: landscape) and (max-width: 759px) {
  .tt-pad.tt-network.material-keyboard.material-device.material-wide .net-key-actions {
    margin-right: 16.667vw;
    width: min(400px, 80%);
  }
}
@media (orientation: portrait) and (max-height: 630px) {
  .tt-pad.tt-network.material-keyboard:not(.material-wide) .net-keyboard {
    > .net-line,
    button.net-back {
      min-height: 48px;
    }
    .net-key-input {
      gap: 6px;
      small {
        display: none;
      }
      input,
      button {
        height: 52px;
        min-height: 52px;
      }
    }
  }
}
@media (max-height: 479px) {
  .tt-pad.tt-network.material-keyboard.material-wide .net-keyboard {
    padding: 8px;
    grid-template-rows: clamp(48px, 16dvh, 70px) minmax(112px, 1fr) clamp(48px, 15dvh, 58px);
    .net-key-input input,
    .net-key-input button,
    .net-key-actions button {
      height: clamp(48px, 15dvh, 56px);
      min-height: 48px;
    }
    .keyboard-row button,
    .net-utility button {
      min-width: 0;
      min-height: 44px;
      height: clamp(44px, 17dvh - 11px, 64px);
    }
  }
}
</style>
