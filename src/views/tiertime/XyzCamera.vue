<template>
  <div class="xyz-preview">
    <div
      class="xyz-layer"
      :style="{ transform: 'scale(' + zoom + ')' }"
    >
      <img
        v-if="frame"
        :src="frame"
        alt=""
        draggable="false"
      />
      <svg
        v-if="tip?.ok"
        class="detection"
        :viewBox="'0 0 ' + tip.width + ' ' + tip.height"
        preserveAspectRatio="xMidYMid meet"
      >
        <circle
          :cx="tip.x"
          :cy="tip.y"
          :r="tip.radius"
          fill="none"
          stroke="#ff5722"
          stroke-width="2"
          vector-effect="non-scaling-stroke"
        />
        <circle
          :cx="tip.x"
          :cy="tip.y"
          r="3"
          fill="#ff5722"
        />
      </svg>
      <svg
        v-if="guides && frame"
        class="guide-rings"
        :viewBox="guideBox"
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
      >
        <g
          :transform="guideOrigin"
          fill="none"
          stroke="#f44336"
        >
          <circle
            v-for="r in [12, 31.32]"
            :key="r"
            :r="r"
            opacity=".35"
            stroke-width=".5"
            vector-effect="non-scaling-stroke"
          />
          <circle
            r="36"
            stroke="#e53935"
            stroke-width="1.5"
            opacity=".85"
            vector-effect="non-scaling-stroke"
          />
          <path
            d="M-36 0H36M0-36V36M-25.46-25.46L25.46 25.46M-25.46 25.46L25.46-25.46"
            opacity=".55"
            vector-effect="non-scaling-stroke"
          />
        </g>
      </svg>
    </div>
    <i
      v-if="guides"
      class="crosshair"
      aria-hidden="true"
    ></i>
    <div class="xyz-select">
      <button
        type="button"
        :disabled="locked || count < 2"
        @click="$emit('step', -1)"
        >&lt;</button
      >
      <span>{{ label }}</span>
      <button
        type="button"
        :disabled="locked || count < 2"
        @click="$emit('step', 1)"
        >&gt;</button
      >
    </div>
    <button
      v-if="failed"
      type="button"
      class="xyz-retry"
      @click="start"
      >{{ words.noCamera }} · ↻</button
    >
    <div class="xyz-readings">
      <div>{{ status }}</div>
      <label
        >{{ words.zoom }} {{ zoom.toFixed(1) }}×
        <input
          type="range"
          :value="zoom"
          min="1"
          max="20"
          step="0.1"
          @input="changeZoom"
        />
      </label>
    </div>
  </div>
</template>
<script lang="ts">
import { Component, Prop, Vue, Watch } from 'vue-property-decorator'
import { languageId } from './settingsLabels'
import type { Detection } from './xyzCamera'
import locales from './xyzLocales.json'

@Component
export default class XyzCamera extends Vue {
  get guideBox() {
    return this.tip?.ok ? '0 0 ' + this.tip.width + ' ' + this.tip.height : '0 0 640 480'
  }
  get guideOrigin() {
    const tip = this.tip
    return tip?.ok ? 'translate(' + tip.x + ' ' + tip.y + ')' : 'translate(320 240)'
  }
  @Prop({ type: String, required: true }) readonly url!: string
  @Prop({ type: String, required: true }) readonly label!: string
  @Prop({ type: String, required: true }) readonly status!: string
  @Prop(Number) readonly count!: number
  @Prop(Number) readonly zoom!: number
  @Prop(Boolean) readonly locked!: boolean
  @Prop(Boolean) readonly guides!: boolean
  @Prop(Object) readonly tip?: Detection | null
  frame = ''
  failed = false
  private current?: AbortController
  private refresh?: ReturnType<typeof setTimeout>
  get words() {
    return locales[languageId(this.$i18n.locale)]
  }
  changeZoom(event: Event) {
    const input = event.target as HTMLInputElement
    this.$emit('zoom', input.valueAsNumber)
  }
  mounted() {
    document.addEventListener('visibilitychange', this.start)
    this.start()
  }
  beforeDestroy() {
    document.removeEventListener('visibilitychange', this.start)
    this.stop()
  }
  stop() {
    clearTimeout(this.refresh)
    this.current?.abort()
    this.current = undefined
    if (this.frame) URL.revokeObjectURL(this.frame)
    this.frame = ''
  }
  @Watch('url')
  start() {
    this.stop()
    this.failed = false
    if (!document.hidden && this.url) this.snapshot()
  }
  async snapshot() {
    if (document.hidden || !this.url || this.current) return
    const controller = new AbortController()
    this.current = controller
    const timeout = setTimeout(() => controller.abort(), 6000)
    let next = ''
    try {
      const res = await fetch(this.url, {
        cache: 'no-store',
        credentials: 'same-origin',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        signal: controller.signal
      })
      if (!res.ok || !/^image\/(?:jpeg|webp|png)\b/i.test(res.headers.get('content-type') ?? '')) {
        throw Error()
      }
      const blob = await res.blob()
      if (this.current !== controller || document.hidden) return
      if (blob.size === 0 || blob.size > 8388608) throw Error()
      next = URL.createObjectURL(blob)
      const image = new Image()
      image.src = next
      await image.decode()
      if (this.current !== controller || document.hidden) return
      if (controller.signal.aborted) throw Error()
      const last = this.frame
      this.frame = next
      next = ''
      if (last) URL.revokeObjectURL(last)
      this.refresh = setTimeout(this.snapshot, 500)
    } catch {
      if (this.current === controller) {
        this.failed = true
        if (this.frame) URL.revokeObjectURL(this.frame)
        this.frame = ''
        this.$emit('unavailable')
      }
    } finally {
      clearTimeout(timeout)
      if (next) URL.revokeObjectURL(next)
      if (this.current === controller) this.current = undefined
    }
  }
}
</script>
<style lang="scss" scoped>
.xyz-preview {
  container: preview / size;
  flex: 1;
  min-height: 0;
  position: relative;
  overflow: hidden;
  border-radius: 6px;
  background: #1a1a1a;
  --preview-control: 64px;
  .xyz-layer,
  img,
  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
    pointer-events: none;
  }
  .crosshair {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: 5px;
    height: 5px;
    border: 1px solid #ffeb3b;
    &::before,
    &::after {
      content: '';
      position: absolute;
      top: 50%;
      left: 50%;
      height: 2px;
      width: calc(24cqmin + 8px);
      background: linear-gradient(
        90deg,
        #ffeb3b calc(50% - 4px),
        transparent calc(50% - 4px) calc(50% + 4px),
        #ffeb3b calc(50% + 4px)
      );
      transform: translate(-50%, -50%);
    }
    &::after {
      transform: translate(-50%, -50%) rotate(90deg);
    }
  }
  .xyz-select {
    position: absolute;
    top: 6px;
    left: 6px;
    display: flex;
    gap: 4px;
    max-width: calc(100% - 12px);
    height: var(--preview-control);
    > span {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      line-height: var(--preview-control);
      padding: 0 6px;
      font-size: 16px;
      background: #0009;
      color: #eee;
      border-radius: 4px;
      max-width: 160px;
    }
    > button {
      width: var(--preview-control);
      height: 100%;
      font-size: 26px;
      flex: none;
    }
  }
  button.xyz-retry {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    font-size: 16px;
    min-height: 44px;
  }
  .xyz-readings {
    position: absolute;
    bottom: 2px;
    left: 2px;
    right: 2px;
    padding: 4px;
    background: var(--panel);
    font-size: 14px;
    > div {
      white-space: pre;
      overflow: hidden;
      text-overflow: ellipsis;
      line-height: 20px;
    }
    label {
      display: flex;
      align-items: center;
      height: var(--preview-control);
      margin-top: 4px;
      gap: 5px;
      font-size: 16px;
    }
    input {
      flex: 1;
      min-width: 60px;
      border: none;
      padding: 0;
      border-radius: 0;
      appearance: none;
      cursor: pointer;
      touch-action: pan-y;
      height: var(--preview-control);
      background: none;
    }
    input::-webkit-slider-runnable-track {
      height: 6px;
      border-radius: 4px;
      background: #e4e4e4;
    }
    input::-webkit-slider-thumb {
      appearance: none;
      width: 28px;
      height: 28px;
      background: white;
      border: 1px solid #b3b3b3;
      border-radius: 50%;
      margin-top: -11px;
    }
    input::-moz-range-track {
      height: 6px;
      border-radius: 4px;
      background: #e4e4e4;
    }
    input::-moz-range-thumb {
      width: 28px;
      height: 28px;
      background: white;
      border-radius: 50%;
    }
  }
}
@container preview (max-height:230px) or (max-width:390px) {
  .xyz-preview .xyz-select,
  .xyz-preview .xyz-readings {
    --preview-control: 44px;
  }
  .xyz-preview .xyz-readings label {
    font-size: 14px;
    margin-top: 0;
  }
}
</style>
