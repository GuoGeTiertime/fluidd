<template>
  <section
    class="material-choice"
    @keydown.esc.stop="$emit('close')"
  >
    <h2>{{ title }}</h2>
    <span v-if="context">{{ context }}</span>
    <div
      v-if="message"
      class="warn"
      >{{ message }}</div
    >
    <div
      ref="list"
      class="material-options"
    >
      <button
        v-for="option in shown"
        :key="option.value"
        type="button"
        :class="{ 'main-key': selected === option.value }"
        :data-choice="option.value"
        @click="$emit('select', option.value)"
        >{{ option.label }}</button
      >
    </div>
    <panel-pager
      v-if="paged"
      v-model="page"
      :size="size"
      :count="options.length"
    />
    <button
      type="button"
      class="material-cancel"
      @click="$emit('close')"
      >{{ cancel }}</button
    >
  </section>
</template>
<script lang="ts">
import { Component, Prop, Vue } from 'vue-property-decorator'
import { panelLabels } from './panelLabels'
import PanelPager from './PanelPager.vue'
@Component({ components: { PanelPager } })
export default class MaterialChoice extends Vue {
  @Prop({ type: String, required: true }) readonly title!: string
  @Prop(String) readonly context!: string
  @Prop(String) readonly message!: string
  @Prop(String) readonly selected!: string
  @Prop({ type: Array, required: true }) readonly options!: { label: string; value: string }[]
  @Prop(Boolean) readonly paged!: boolean
  page = 0
  size = 1
  private observer?: ResizeObserver
  get shown() {
    return this.paged
      ? this.options.slice(this.page * this.size, (this.page + 1) * this.size)
      : this.options
  }
  mounted() {
    if (!this.paged) return
    const el = this.$refs.list as HTMLElement
    const measure = () => {
      const height = (el.firstElementChild as HTMLElement | null)?.offsetHeight || 64
      this.size = Math.max(1, Math.floor((el.clientHeight + 12) / (height + 12)))
      this.page = Math.max(0, Math.min(this.page, Math.ceil(this.options.length / this.size) - 1))
    }
    measure()
    this.observer = new ResizeObserver(measure)
    this.observer.observe(el)
  }
  beforeDestroy() {
    this.observer?.disconnect()
  }
  get cancel() {
    return panelLabels(this.$i18n.locale).cancel
  }
}
</script>
<style scoped lang="scss">
.material-choice {
  width: 100%;
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 24px;
  font-size: 20px;
  line-height: 29px;
  overflow-wrap: anywhere;
  h2 {
    font-weight: 400;
    font-size: 28px;
    line-height: 40px;
  }
  > span {
    font-size: 18px;
    line-height: 27px;
    color: var(--muted);
  }
  .material-options {
    min-height: 0;
    flex: 1;
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    button {
      width: 100%;
      max-width: 600px;
      + button {
        margin-top: 12px;
      }
    }
  }
  button {
    font-size: 22px;
    font-weight: 400;
    min-height: 64px;
    white-space: normal;
    line-height: 1.2;
    transition: none;
  }
  .tt-pager {
    height: 64px;
    flex: none;
  }
  .material-cancel {
    min-height: 80px;
  }
  @media (orientation: landscape) {
    .material-cancel {
      width: 224px;
      align-self: flex-end;
    }
  }
  @media (max-width: 480px), (max-height: 480px) {
    padding: 12px;
    gap: 8px;
    h2 {
      font-size: 21px;
      line-height: 28px;
    }
    > span {
      font-size: 16px;
      line-height: 22px;
    }
    button,
    .material-cancel {
      min-height: 50px;
      font-size: 17px;
    }
  }
}
@container (max-height:420px) {
  .tt-phone.tt-landscape .material-choice {
    display: grid;
    grid-template-columns: minmax(0, 1fr) clamp(96px, 24%, 160px);
    grid-template-rows: auto auto auto minmax(0, 1fr) auto;
    padding: 4px 8px;
    gap: 4px;
    h2 {
      align-self: center;
      font-size: 19px;
      line-height: 1.2;
    }
    > span,
    .warn {
      grid-column: 1/-1;
      font-size: 14px;
      line-height: 1.25;
    }
    .material-options {
      grid-area: 4/1/5/-1;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px;
      align-content: start;
      button + button {
        margin-top: 0;
      }
    }
    button {
      min-height: 42px;
      font-size: 16px;
    }
    .tt-pager {
      grid-area: 5/1/6/-1;
      height: 40px;
    }
    .material-cancel {
      grid-area: 1/2;
      width: 100%;
    }
  }
}
</style>
