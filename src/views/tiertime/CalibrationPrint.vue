<template>
  <panel-dialog
    variant="confirm"
    :title="error ? w.notAvailable : w.printModel"
    :message="message"
    :accept="error ? w.files : checking ? w.reading : w.print"
    :disabled="checking"
    :cancel="w.cancel"
    @close="close"
    @accept="accept"
  />
</template>

<script lang="ts">
import { Component, Mixins, Prop, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import FilesMixin from '@/mixins/files'
import calibrationLocales from './calibrationLocales.json'
import ControlMixin from './ControlMixin'
import { factoryTemplate, fitsModel, modelFile, verifyModel } from './factoryModel'
import { sameFile } from './fileOperations'
import PanelDialog from './PanelDialog.vue'
import { readOnly } from './settingsAccess'
import { languageId } from './settingsLabels'
import { calibrationState } from './setupCalibration'

@Component({ components: { PanelDialog } })
export default class CalibrationPrint extends Mixins(ControlMixin, FilesMixin) {
  @Prop(Boolean) readonly height!: boolean
  private request?: AbortController
  private clock?: ReturnType<typeof setTimeout>
  checking = false
  failure = ''

  get w() {
    return calibrationLocales[languageId(this.$i18n.locale)]
  }
  get template() {
    return factoryTemplate(this.machine['gcode_macro VAR_MODEL'], this.height)
  }
  get deviceReady() {
    if (
      !this.template ||
      this.activeTool !== 0 ||
      !this.supports('PRINT_START') ||
      !this.supports('PRINT_END')
    ) {
      return false
    }
    const tool = this.heatOptions.find(row => row.key === 'extruder')
    const bed = this.heatOptions.find(row => row.key === 'heater_bed')
    return (
      !!tool?.editable &&
      tool.max >= 220 &&
      this.minExtrusion(0) <= 210 &&
      !!bed?.editable &&
      bed.max >= 60 &&
      fitsModel(this.template, this.machine.toolhead, this.toolConfig(0))
    )
  }
  get error() {
    if (!this.template) return this.ui.checkModel
    if (!this.deviceReady) return this.ui.modelLimits
    return this.failure
  }
  get message() {
    const file = this.template?.file
    if (this.error) return [file, this.error].filter(Boolean).join('\n')
    return [
      this.height ? this.w.printHeight : this.w.printSize,
      file,
      'PLA Ø1.75 mm · T0 Ø0.4 mm',
      'T0 220 °C · ' + this.ui.bed + ' 60 °C'
    ].join('\n')
  }
  get context() {
    return JSON.stringify([
      this.$typedState.socket.connectionId,
      this.printerKey,
      this.deviceReady,
      this.idle,
      calibrationState(this.machine),
      this.activeTool,
      this.activeSlot(0)
    ])
  }
  @Watch('context')
  close() {
    this.request?.abort()
    this.$emit('close')
  }
  mounted() {
    document.addEventListener('visibilitychange', this.visibility)
  }
  visibility() {
    if (document.hidden) this.close()
  }
  beforeDestroy() {
    clearTimeout(this.clock)
    document.removeEventListener('visibilitychange', this.visibility)
    this.request?.abort()
  }

  async accept() {
    if (this.checking || document.hidden) return
    if (this.error) {
      this.$emit('files')
      return
    }
    const template = this.template
    if (!template || !this.idle || calibrationState(this.machine) !== 'idle') return
    const key = this.context
    const controller = new AbortController()
    const { signal } = controller
    this.request = controller
    this.checking = true
    const current = () => !signal.aborted && !document.hidden && this.context === key
    this.clock = setTimeout(() => {
      if (current()) {
        controller.abort()
        this.failure = this.w.checkFile
        this.checking = false
      }
    }, 20000)
    try {
      const files = await SocketActions.serverFilesList('gcodes', readOnly)
      if (!current()) return
      const file = modelFile(template, files)
      if (!file) {
        this.failure = this.ui.modelMissing
        return
      }
      const url = await this.createFileUrlWithToken(file.path, 'gcodes')
      if (!current()) return
      if (!(await verifyModel(url, template, signal))) {
        this.failure = this.ui.modelMismatch
        return
      }
      if (!current()) return
      const latest = await SocketActions.serverFilesList('gcodes', readOnly)
      if (!current()) return
      if (!sameFile(file, latest)) {
        this.failure = this.ui.modelMismatch
        return
      }
      this.$emit('start', file.path)
    } catch {
      if (current()) this.failure = this.ui.modelMismatch
    } finally {
      clearTimeout(this.clock)
      if (this.request === controller) {
        this.request = undefined
        this.checking = false
      }
    }
  }
}
</script>
