<template>
  <section
    class="material-colors"
    :class="{ wide }"
    @keydown.esc.stop="$emit('close')"
  >
    <h2>{{ title }}</h2><small v-if="context">{{ context }}</small>
    <div>{{ value }}</div>
    <div class="color-scroll"
      ><div class="swatches">
        <button
          v-for="color in palette"
          :key="color"
          type="button"
          :aria-label="color"
          :aria-pressed="value.toUpperCase() === color"
          :style="{ background: color }"
          @click="value = color"
        >
          <span v-if="value.toUpperCase() === color">✓</span>
        </button>
      </div></div
    >
    <footer>
      <button
        type="button"
        @click="$emit('close')"
        >{{ labels.cancelItem }}</button
      >
      <button
        type="button"
        class="main-key"
        :disabled="!valid"
        @click="$emit('select', value)"
        >{{ accept || labels.item }}</button
      >
    </footer>
  </section>
</template>
<script lang="ts">
import { Component, Prop, Vue } from 'vue-property-decorator'
import locales from './feedModeLocales.json'
import { materialColors } from './materialProfiles'
import { languageId } from './settingsLabels'

@Component
export default class MaterialColors extends Vue {
  @Prop(String) readonly accept?: string
  @Prop(String) readonly title!: string
  @Prop(String) readonly initial!: string
  @Prop(String) readonly context!: string
  @Prop(Boolean) readonly wide!: boolean
  readonly palette = materialColors
  value = this.initial || '#000000'
  get valid() {
    return /^#[a-f\d]{6}$/i.test(this.value)
  }
  get labels() {
    return locales[languageId(this.$i18n.locale)]
  }
}
</script>
<style scoped lang="scss">
.material-colors {
  min-height: 0;
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 12px;
  padding: 24px;
  font-size: 22px;
  line-height: 32px;
  h2 {
    font-size: 28px;
    font-weight: 400;
    line-height: 40px;
  }
  small {
    color: var(--muted);
    font-size: 18px;
    line-height: 27px;
  }
  .color-scroll {
    min-height: 0;
    flex: 1;
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
  }
  .swatches {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 12px;
    max-width: 1000px;
    button {
      min-height: 80px;
      padding: 0;
      border-radius: 10px;
      transition: none;
      &[aria-pressed='true'] {
        border: 3px solid var(--blue);
      }
    }
    span {
      font-size: 30px;
      color: white;
      text-shadow: 0 0 3px #071e33;
    }
  }
  footer {
    display: flex;
    gap: 12px;
    width: 100%;
    button {
      flex: 1;
      min-height: 80px;
      font-size: 22px;
      white-space: normal;
      line-height: 1.2;
    }
  }
  &.wide {
    .swatches {
      grid-template-columns: repeat(auto-fit, minmax(80px, 1fr));
    }
    span {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 36px;
      height: 36px;
      border-radius: 50%;
      background: var(--card, #182532);
      font-size: 24px;
    }
    footer {
      max-width: 464px;
      align-self: flex-end;
    }
  }
}
@container (max-height:859px) {
  .material-colors {
    gap: 8px;
  }
}
@container (max-width:480px) or (max-height:470px) {
  .material-colors {
    padding: 12px;
    gap: 8px;
    font-size: 18px;
    line-height: 22px;
    h2 {
      font-size: 21px;
      line-height: 28px;
    }
    small {
      font-size: 16px;
      line-height: 21px;
    }
    .swatches button,
    footer button {
      min-height: 54px;
      font-size: 17px;
    }
  }
}
</style>
