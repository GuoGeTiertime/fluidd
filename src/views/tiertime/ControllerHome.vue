<template>
  <div
    class="controller-home"
    :class="{ 'controller-wide': wide }"
  >
    <header>
      <h1>{{ name }}</h1>
      <span role="status">{{ label }}</span>
      <button
        v-if="wide"
        :aria-label="labels.file"
        type="button"
        :disabled="service"
        @click="$emit('files')"
        ><screen-icon :src="icons.file"
      /></button>
      <button
        type="button"
        class="lamp"
        :aria-label="labels.light"
        disabled
        ><screen-icon :src="icons.light"
      /></button>
    </header>
    <div
      v-if="!wide"
      class="controller-info"
    >
      <h2>{{ label }}</h2>
      <span>{{ words.unavailableText }}</span>
      <small v-if="service">{{
        attempts ? words.trying.replace('%1', String(attempts)) : words.waitingStatus
      }}</small>
      <button
        type="button"
        class="controller-detail"
        @click="$emit('details')"
        >{{ labels.viewDetails }}</button
      >
    </div>
    <div
      v-else
      class="controller-columns"
    >
      <button
        type="button"
        class="controller-detail"
        @click="$emit('details')"
      >
        <strong>{{ label }}</strong><span>{{ label }}</span><small>{{ labels.tapDetails }}</small>
      </button>
      <div class="controller-nozzles">{{ labels.waitingNozzle }}</div>
      <div class="controller-environment"
        ><strong>{{ labels.environment }}</strong><small>{{ labels.allHeaters }}</small></div
      >
      <strong>{{ words.materialFeed }}</strong>
    </div>
    <div class="controller-actions">
      <button
        type="button"
        :disabled="!restart"
        :aria-label="words.klipperRestart"
        @click="$emit('restart', false)"
      >
        <screen-icon
          v-if="wide"
          :src="icons.update"
        /><template v-else>{{ words.klipperRestart }}</template>
      </button>
      <button
        type="button"
        :disabled="!restart"
        :aria-label="words.firmwareRestart"
        @click="$emit('restart', true)"
      >
        <screen-icon
          v-if="wide"
          :src="icons.update"
        /><template v-else>{{ words.firmwareRestart }}</template>
      </button>
      <button
        type="button"
        class="controller-network"
        :aria-label="words.networkSettings"
        @click="$emit('network')"
      >
        <screen-icon
          v-if="wide"
          :src="icons.network"
        /><template v-else>{{ words.networkSettings }}</template>
      </button>
      <button
        v-if="wide"
        :aria-label="labels.manage"
        type="button"
        disabled
        ><screen-icon :src="icons.maintenance"
      /></button>
    </div>
  </div>
</template>
<script lang="ts">
import { Component, Prop, Vue } from 'vue-property-decorator'
import file from './icons/file_black.svg'
import light from './icons/light.svg'
import maintenance from './icons/maint.svg'
import network from './icons/network.svg'
import update from './icons/tier_update.svg'
import { screenLabels } from './labels'
import { printLabels } from './printParameters'
import ScreenIcon from './ScreenIcon.vue'

@Component({ components: { ScreenIcon } })
export default class ControllerHome extends Vue {
  @Prop(Boolean) readonly wide!: boolean
  @Prop(Boolean) readonly service!: boolean
  @Prop(Boolean) readonly restart!: boolean
  @Prop({ type: Number, default: 0 }) readonly attempts!: number
  @Prop({ type: String, required: true }) readonly name!: string
  @Prop({ type: String, required: true }) readonly label!: string
  readonly icons = { file, light, maintenance, network, update }
  get labels() {
    return screenLabels(this.$i18n.locale)
  }
  get words() {
    return printLabels(this.$i18n.locale)
  }
}
</script>
<style scoped lang="scss">
.controller-home {
  grid-area: page;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  gap: 12px;
  padding: 12px clamp(14px, 4cqw, 24px) clamp(14px, 4cqw, 24px);
  color: var(--text);
  font-size: clamp(17px, 3.34cqw, 20px);
  header {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 64px;
    align-items: center;
    row-gap: 4px;
    h1 {
      font-size: clamp(22px, 4.67cqw, 28px);
      font-weight: 400;
      line-height: 1.43;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    > span {
      font-size: 16px;
      color: var(--amber);
    }
    .lamp {
      grid-area: 1/2/3;
      color: var(--muted);
    }
    button {
      height: 64px;
    }
    .tt-symbol {
      width: 28px;
      height: 28px;
    }
  }
  button {
    padding: 4px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--surface);
    border-radius: 12px;
    border: 1px solid var(--border);
    color: var(--text);
    font-size: clamp(16px, 3.67cqw, 22px);
    min-height: 64px;
    &:active {
      background: var(--raised);
    }
    &:disabled {
      opacity: 0.48;
    }
  }
  .controller-info {
    margin-top: 24px;
    min-height: clamp(212px, 32vh, 324px);
    padding: 19px;
    border-radius: 16px;
    border: 1px solid var(--line);
    background: var(--surface);
    text-align: center;
    display: flex;
    flex-direction: column;
    gap: 14px;
    line-height: 1.45;
    h2 {
      font-size: clamp(22px, 4.67cqw, 28px);
      line-height: 1.43;
    }
    span {
      color: var(--muted);
    }
    small {
      color: var(--amber);
      font-size: 16px;
      text-align: left;
    }
  }
  .controller-actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    margin: auto auto 0;
    width: 100%;
    gap: 12px;
    .controller-network {
      grid-column: 1/-1;
      min-height: 80px;
      background: var(--blue);
      border-color: var(--blue);
      color: var(--on-blue);
      font-weight: 700;
      &:active {
        background: var(--blue-down, #4298e9);
      }
    }
  }
  &.controller-wide {
    padding: 16px;
    header {
      grid-template-columns: minmax(0, 1fr) auto 64px 64px;
      gap: 5px;
      h1 {
        font-weight: 700;
      }
      .lamp {
        grid-area: auto;
      }
    }
    .controller-columns {
      display: grid;
      flex: 1;
      gap: 12px;
      grid-template-columns: min(33.2%, 300px) minmax(0, 1fr);
      grid-template-rows: minmax(131px, 190fr) minmax(120px, 154fr);
      .controller-detail,
      .controller-environment {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        text-align: left;
        gap: 10px;
        justify-content: flex-start;
        font-size: 16px;
        min-width: 0;
        border-radius: 12px;
        padding: 13px;
        color: var(--muted);
        background: var(--surface);
        strong {
          font-size: 22px;
          color: var(--amber);
          overflow-wrap: anywhere;
        }
        small {
          font-size: 15px;
          color: var(--blue);
        }
      }
      .controller-detail {
        border-color: var(--line);
      }
      .controller-environment {
        border: 1px solid var(--border);
        strong {
          color: var(--text);
          font-size: 20px;
        }
        small {
          margin-top: auto;
          color: var(--muted);
        }
      }
      .controller-nozzles {
        align-self: center;
        color: var(--muted);
      }
    }
    .controller-actions {
      max-width: 600px;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      height: clamp(64px, 14.67cqh, 88px);
      flex: none;
      .controller-network {
        grid-column: auto;
        order: -1;
        min-height: 0;
      }
      .tt-symbol {
        height: 40px;
        width: 40px;
      }
    }
  }
}
@container (max-height:650px) {
  .controller-home:not(.controller-wide) {
    .controller-info {
      margin-top: 0;
      min-height: 0;
      padding: 14px;
      gap: 8px;
    }
    .controller-actions button {
      min-height: 56px;
    }
  }
}
</style>
