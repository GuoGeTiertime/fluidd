<template>
  <material-keyboard
    :title="words.rename"
    :context="words.nameHint"
    :accept="words.ok"
    :wide="wide"
    :initial="initial"
    :limit="64"
    hide-back
    :pattern="pattern"
    :warning="words.nameRules"
    @apply="$emit('apply', $event)"
    @close="close"
  />
</template>
<script lang="ts">
import { Component, Prop, Vue, Watch } from 'vue-property-decorator'
import MaterialKeyboard from './MaterialKeyboard.vue'
import { settingsLabels } from './settingsLabels'
import { namePattern } from './settingsProfile'

@Component({ components: { MaterialKeyboard } })
export default class TextPad extends Vue {
  @Prop({ type: String, required: true }) readonly initial!: string
  @Prop(Boolean) readonly wide!: boolean
  readonly pattern = namePattern
  get words() {
    return settingsLabels(this.$i18n.locale)
  }
  @Watch('initial')
  close() {
    this.$emit('close')
  }
  mounted() {
    document.addEventListener('visibilitychange', this.close)
  }
  beforeDestroy() {
    document.removeEventListener('visibilitychange', this.close)
  }
}
</script>
