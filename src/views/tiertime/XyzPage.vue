<template>
  <xyz-scan
    v-if="editScan && scan"
    :settings="scan"
    :ready="allows('scan')"
    @change="scan = $event"
    @start="startScan"
    @back="editScan = false"
  />
  <calibration-frame
    v-else
    :key="tab"
    class="xyz-page"
    :back-disabled="busy"
    :title="words.title"
    :subtitle="message"
    @back="$emit('back')"
  >
    <div class="xyz-body">
      <div class="xyz-tabs">
        <button
          v-for="name in tabs"
          :key="name"
          type="button"
          :data-xyz="name"
          :aria-pressed="tab === name"
          :disabled="busy || name === 'reports'"
          @click="selectTab(name)"
          >{{ words[name] }}</button
        >
      </div>
      <xyz-camera
        v-if="tab === 'camera' && camera"
        :key="camera.path"
        :url="active ? camera.url : ''"
        :label="cameraLabel"
        :count="cameras.length"
        :status="summary"
        :locked="busy"
        :zoom="zoom"
        :guides="guides"
        :tip="tip"
        @zoom="zoom = $event"
        @step="stepCamera"
        @unavailable="tip = null"
      />
      <xyz-jog
        v-else-if="tab === 'jog'"
        :step="step"
        :enabled="operable"
        @step="step = $event"
        @edit="editStep = true"
        @moving="tip = null"
      />
      <div
        v-else-if="tab === 'calibrate'"
        class="xyz-calibrate"
      >
        <div class="xyz-grid">
          <button
            v-for="kind in positions"
            :key="kind"
            type="button"
            :data-align="kind"
            :disabled="!allows(kind)"
            @click="runAlignment(kind)"
            >{{ words[kind] }}</button
          >
        </div>
        <div class="xyz-sites"
          ><div>{{ words.main }}: {{ mainLabel }}</div
          ><div>{{ words.second }}: {{ secondLabel }}</div><div>{{ t1Label }}</div></div
        >
        <div class="xyz-grid">
          <button
            type="button"
            data-align="center"
            :disabled="running === 'center' || running === 'scan' ? !canCancel : !allows('center')"
            @click="
              running === 'center' || running === 'scan'
                ? cancelAlignment()
                : runAlignment('center')
            "
            >{{
              running === 'center' || running === 'scan' ? words.cancelCenter : words.center
            }}</button
          >
          <button
            type="button"
            data-align="scan"
            :disabled="running === 'scan' ? !canCancel : !canSetupScan"
            @click="running === 'scan' ? cancelAlignment() : openScan()"
            >{{ running === 'scan' ? words.cancelScan : words.scan }}</button
          >
        </div>
        <button
          type="button"
          class="xyz-radius"
          data-align="radius"
          :disabled="!canMeasure"
          @click="measureRadius"
          >{{ words.radius }}</button
        >
      </div>
      <div
        v-else-if="tab === 'more'"
        class="xyz-more"
      >
        <button
          v-for="name in moreKeys"
          :key="name"
          type="button"
          class="cal-field"
          :data-more="name"
          :disabled="name === 'detector' || name === 'rings' ? !operable : !canWrite"
          @click="changeOption(name)"
        >
          <small>{{ words[name] }}</small>
          <span>{{ moreLabels[name] }}</span>
        </button>
      </div>
    </div>
    <template
      v-if="editStep || write"
      #keypad
    >
      <xyz-offset-pad
        v-if="write"
        :draft="write"
        @save="saveOffsets"
        @close="write = null"
      />
      <calibration-pad
        v-else
        :title="words.step"
        :initial="step"
        :min="0.01"
        :max="50"
        unit="mm"
        decimal
        @apply="changeStep"
        @close="editStep = false"
      />
    </template>
    <template
      v-if="tab === 'camera' || tab === 'calibrate' || tab === 'more'"
      #actions
    >
      <button
        v-if="tab === 'camera'"
        class="xyz-action"
        type="button"
        :disabled="!canDetect"
        @click="detect()"
        >{{ words.once }}</button
      >
      <button
        v-else-if="tab === 'more'"
        class="xyz-action"
        type="button"
        :disabled="busy"
        @click="selectTab('camera')"
        >{{ words.returnCamera }}</button
      >
      <button
        v-else
        class="xyz-action main-key"
        data-align="auto"
        type="button"
        :disabled="running === 'auto' ? !canCancel : !allows('auto')"
        @click="running === 'auto' ? cancelAlignment() : runAlignment('auto')"
        >{{ running === 'auto' ? words.cancelAuto : words.auto }}</button
      >
    </template>
  </calibration-frame>
</template>

<script lang="ts">
import { Component } from 'vue-property-decorator'
import CalibrationFrame from './CalibrationFrame.vue'
import CalibrationPad from './CalibrationPad.vue'
import XyzCamera from './XyzCamera.vue'
import XyzController from './XyzController'
import XyzJog from './XyzJog.vue'
import XyzOffsetPad from './XyzOffsetPad.vue'
import XyzScan from './XyzScan.vue'

@Component({
  components: { CalibrationFrame, CalibrationPad, XyzCamera, XyzJog, XyzScan, XyzOffsetPad }
})
export default class XyzPage extends XyzController {}
</script>

<style lang="scss" scoped>
.xyz-page {
  .xyz-body {
    height: 100%;
    min-height: 270px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .xyz-tabs {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    flex: none;
    > button {
      min-width: 0;
      height: 64px;
      font-size: 16px;
      border: none;
      border-radius: 0;
      padding: 2px;
      color: var(--muted);
      background: transparent;
      white-space: normal;
      line-height: 1.2;
      overflow-wrap: anywhere;
      &[aria-pressed='true'] {
        color: var(--blue);
        box-shadow: inset 0 -3px var(--blue);
      }
    }
  }
  button.xyz-action {
    width: min(440px, 100%);
  }
}
.tt-portrait .xyz-page button.xyz-action {
  width: 100%;
}
@container (max-height:470px) or (max-width:500px) {
  .xyz-page {
    .xyz-body {
      gap: 8px;
      min-height: 235px;
    }
    .xyz-tabs > button {
      height: 50px;
      font-size: clamp(11px, 3cqw, 15px);
    }
  }
}
.xyz-more {
  display: grid;
  gap: var(--cal-gap);
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.tt-portrait .xyz-more {
  grid-template-columns: minmax(0, 1fr);
}
.xyz-calibrate {
  display: grid;
  gap: var(--cal-gap);
  .xyz-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--cal-gap);
    button {
      height: var(--cal-row);
      white-space: normal;
      line-height: 1.2;
      overflow-wrap: anywhere;
    }
  }
  .xyz-sites {
    min-height: 84px;
    font-size: var(--cal-label);
    line-height: 23px;
    color: var(--muted);
    overflow-wrap: anywhere;
  }
  button.xyz-radius {
    width: min(400px, 100%);
    min-height: 64px;
    line-height: 1.15;
    white-space: normal;
  }
}
.tt-portrait .xyz-calibrate button.xyz-radius {
  width: 100%;
}
.xyz-page ::v-deep .cal-viewport {
  scrollbar-width: none;
  &::-webkit-scrollbar {
    display: none;
  }
}
</style>
