<template>
  <button
    type="button"
    class="tt-estop"
    :aria-label="$tc('app.general.tooltip.estop')"
    @click="$emit('stop')"
  >
    <v-icon>$estop</v-icon>
    <span>{{ labels.estop }}</span>
  </button>
</template>
<script lang="ts">
import { Component, Vue } from 'vue-property-decorator'
import { screenLabels } from './labels'

@Component
export default class PanelStop extends Vue {
  get labels() {
    return screenLabels(this.$i18n.locale)
  }
}
</script>
<style scoped>
/* Keep the touch target at app level, above Vuetify's detached dialog overlay. */
.tt-estop {
  position: fixed;
  bottom: 8px;
  right: 8px;
  z-index: 2000;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  width: calc(16.6667% - 16px);
  height: calc(clamp(64px, 8.6vh, 88px) - 16px);
  border-radius: 12px;
  color: #fff;
  background: #bd303c;
  font-size: clamp(12px, 3vw, 18px);
  font-weight: 600;
  touch-action: manipulation;
  line-height: 1.15;
}

.tt-estop .v-icon {
  color: inherit;
}
/* The landscape file pane reserves its bottom right corner for print actions. */
@media (min-width: 760px) and (orientation: landscape) {
  .tt-estop {
    left: 8px;
    right: auto;
    width: calc(clamp(92px, 10.94vw, 112px) - 16px);
    font-size: 14px;
  }
}
</style>
