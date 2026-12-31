<template>
  <div class="panel-box stack optical-card">
    <div class="row-line"
      ><h3>{{ name }}</h3><strong>{{ showValue ? (reading.lux ?? '—') : '—' }} lx</strong></div
    >
    <div class="data-line"
      >{{ ui.range }}
      <strong v-if="showValue"
        >{{ reading.lux_min ?? '—' }} – {{ reading.lux_max ?? '—' }} lx</strong
      >
      <strong v-else>—</strong>
    </div>
    <button
      type="button"
      :disabled="!editable"
      @click="$emit('edit', name)"
      >{{ ui.threshold }}</button
    >
  </div>
</template>
<script lang="ts">
import { Component, Prop, Vue } from 'vue-property-decorator'
import { panelLabels } from './panelLabels'
import { panelSession } from './panelSession'

@Component
export default class OpticalCard extends Vue {
  @Prop({ required: true, type: String }) readonly name!: string
  @Prop({ required: true, type: Object }) readonly reading!: Record<string, unknown>
  @Prop(Boolean) readonly editable!: boolean
  visible = false
  private observer?: IntersectionObserver
  get ui() {
    return panelLabels(this.$i18n.locale)
  }
  get showValue() {
    if (!this.visible) return false
    const scope = panelSession.status.lightScope
    return !scope || scope.includes(this.name)
  }
  mounted() {
    if (typeof IntersectionObserver === 'undefined') {
      this.visible = true
      return
    }
    this.observer = new IntersectionObserver(entries => {
      this.visible = entries[entries.length - 1].isIntersecting
      this.$emit('visibility', this.name, this.visible)
    })
    this.observer.observe(this.$el)
  }
  beforeDestroy() {
    this.observer?.disconnect()
  }
}
</script>
<style scoped>
.optical-card {
  overflow-wrap: anywhere;
}
.optical-card strong {
  font-variant-numeric: tabular-nums;
}
.tt-local-panel .optical-card strong {
  display: block;
  width: 68%;
  min-width: 0;
  height: 28px;
  text-align: right;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
  contain: strict;
  transform: translateZ(0);
  backface-visibility: hidden;
}
/* Leave room for both limits and the unit on narrow or enlarged displays. */
@media (max-width: 519px) {
  .tt-local-panel .optical-card strong {
    contain: layout paint;
    height: auto;
    white-space: normal;
  }
}
</style>
