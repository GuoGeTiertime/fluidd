<template>
  <img
    v-if="url"
    :key="url"
    :src="url"
    alt=""
    decoding="async"
    @error="onError"
  />
  <screen-icon
    v-else
    :src="icon"
  />
</template>

<script lang="ts">
import { Component, Prop, Watch } from 'vue-property-decorator'
import FilesMixin from '@/mixins/files'
import icon from './icons/file_black.svg'
import ScreenIcon from './ScreenIcon.vue'

@Component({ components: { ScreenIcon } })
export default class FileThumbnail extends FilesMixin {
  @Prop({ type: String, required: true }) readonly path!: string
  @Prop({ type: String, default: '' }) readonly fallback!: string
  @Prop({ type: Number, required: true }) readonly modified!: number
  @Prop(Boolean) readonly active!: boolean

  readonly icon = icon
  url = ''
  private failed = ''
  private loaded = ''

  get source() {
    if (!this.active) return ''
    return this.failed === this.path ? this.fallback : this.path
  }

  @Watch('source', { immediate: true })
  async load(path: string) {
    // Keep a loaded image across a brief panel exit. Never request a token
    // for an obscured list or a stowed detail pane.
    if (!path || path === this.loaded) return
    this.url = ''
    try {
      const url = await this.createFileUrlWithToken(path, '', this.modified)
      if (path !== this.source) return
      this.loaded = path
      this.url = url
    } catch {
      if (path === this.source) this.onError()
    }
  }

  onError() {
    this.url = ''
    this.failed = this.path
  }
}
</script>
