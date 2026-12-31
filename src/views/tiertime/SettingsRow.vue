<template>
  <button
    type="button"
    class="pref-row"
    :role="toggle ? 'switch' : undefined"
    :aria-checked="toggle ? (checked ? 'true' : 'false') : undefined"
    :aria-label="detail ? heading + ' · ' + detail : heading"
    @click="$emit('click')"
  >
    <span class="pref-copy">
      <span
        class="pref-name"
        :class="{ 'pref-line': detail }"
        :title="heading"
        >{{ heading }}</span
      >
      <span
        v-if="detail"
        class="pref-detail"
        :title="detail"
        >{{ detail }}</span
      >
    </span>
    <span
      v-if="toggle"
      aria-hidden="true"
      class="pref-switch"
    />
    <span
      v-else
      aria-hidden="true"
      class="pref-arrow"
      >›</span
    >
  </button>
</template>
<script lang="ts">
import { Component, Prop, Vue } from 'vue-property-decorator'

@Component
export default class SettingsRow extends Vue {
  @Prop({ type: String, required: true }) readonly heading!: string
  @Prop({ type: String, default: '' }) readonly detail!: string
  @Prop(Boolean) readonly toggle!: boolean
  @Prop(Boolean) readonly checked!: boolean
}
</script>
