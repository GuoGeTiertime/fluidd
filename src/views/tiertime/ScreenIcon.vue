<template>
  <span
    class="tt-symbol"
    :style="symbolStyle"
    aria-hidden="true"
  />
</template>

<script lang="ts">
import { Component, Prop, Vue } from 'vue-property-decorator'

@Component
export default class ScreenIcon extends Vue {
  @Prop({ type: String, required: true }) readonly src!: string
  get symbolStyle() {
    return { maskImage: 'url("' + this.src + '")' }
  }
}
</script>

<style scoped>
.tt-symbol {
  flex: none;
  display: inline-block;
  width: 32px;
  height: 32px;
  background: currentColor;
  mask: center / contain no-repeat;
}
</style>
