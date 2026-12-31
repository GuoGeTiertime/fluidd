<template>
  <div
    v-if="pages > 1"
    class="tt-pager"
  >
    <button
      type="button"
      :disabled="value <= 0"
      @click="$emit('input', value - 1)"
      >{{ ui.previousPage }}</button
    >
    <span>{{ value + 1 }} / {{ pages }} · {{ count }} {{ ui.items }}</span>
    <button
      type="button"
      :disabled="value + 1 >= pages"
      @click="$emit('input', value + 1)"
      >{{ ui.nextPage }}</button
    >
  </div>
</template>
<script lang="ts">
import { Component, Prop, Vue } from 'vue-property-decorator'
import { panelLabels } from './panelLabels'

@Component
export default class PanelPager extends Vue {
  @Prop({ type: Number, required: true }) readonly count!: number
  @Prop({ type: Number, required: true }) readonly size!: number
  @Prop({ type: Number, required: true }) readonly value!: number
  get ui() {
    return panelLabels(this.$i18n.locale)
  }
  get pages() {
    return Math.ceil(this.count / this.size)
  }
}
</script>
<style scoped lang="scss">
.tt-pager {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  color: var(--muted);
  font-size: 16px;
  min-width: 0;
  button {
    font-size: 17px;
    min-width: min(112px, 31%);
    height: 100%;
    min-height: 0;
    padding: 4px;
  }
  span {
    text-align: center;
  }
}
@container (max-height:540px) or (max-width:900px) {
  .tt-pager,
  .tt-pager button {
    font-size: 14px;
  }
}
</style>
