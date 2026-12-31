import { Component, Mixins } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import FilesMixin from '@/mixins/files'
import ControlMixin from './ControlMixin'
import { settingsLabels } from './settingsLabels'
import { logTail, screenFile, usbName, type LogName } from './settingsProfile'

export const readOnly = { dispatch: undefined, wait: undefined, suppressError: true } as const

// Settings reuse Fluidd's authenticated file service and existing connection.
// Never hold a second subscription or dispatch a folder listing to the file browser.
@Component
export default class SettingsAccess extends Mixins(ControlMixin, FilesMixin) {
  get words() {
    return settingsLabels(this.$i18n.locale)
  }

  get connection() {
    const socket = this.$typedState.socket
    return this.socketReady && !socket.stalled && socket.connectionId !== null
      ? this.$typedGetters['config/getTokenKeys'].userToken + ':' + socket.connectionId
      : ''
  }

  get canChange() {
    return !!this.connection && this.idle && !this.hasWaits
  }

  protected async configText(signal: AbortSignal) {
    const { data } = await this.serverFilesGet<string>(screenFile, {
      signal,
      responseType: 'text',
      timeout: 7000
    })
    return data
  }

  protected async writeConfig(text: string, signal: AbortSignal) {
    const file = new File([text], 'screen.conf', { type: 'application/json' })
    await this.serverFilesUploadPost(file, '', 'config', false, { signal, timeout: 10000 })
  }

  directory(path: string) {
    return SocketActions.serverFilesGetDirectory(path, readOnly)
  }

  async usbFolder() {
    const session = this.connection
    if (!session) return
    const roots = await SocketActions.serverFilesRoots(readOnly)
    if (session !== this.connection) return
    // A folder called USB can be an unmounted directory on the internal flash.
    // Only trust a separately registered removable-media root.
    return roots.find(
      root => usbName(root.name) && /^\/(?:media|run\/media|mnt)\/[^.]/.test(root.path)
    )
  }

  async readLog(file: LogName, cancel: AbortSignal, reports = false) {
    const session = this.connection
    const url = await this.createFileUrlWithToken(file, 'logs')
    if (!session || cancel.aborted || session !== this.connection) return ''
    const limit = 64 * 1024
    const response = await fetch(url, {
      signal: cancel,
      cache: 'no-store',
      headers: { Range: 'bytes=-' + limit }
    })
    const partial = response.status === 206
    if (
      !response.ok ||
      (!partial && !response.headers.has('Content-Length')) ||
      Number(response.headers.get('Content-Length')) > limit
    ) {
      await response.body?.cancel()
      throw Error('Unavailable log')
    }
    const tail = await response.text()
    return logTail(
      tail,
      reports,
      partial && !response.headers.get('Content-Range')?.startsWith('bytes 0-')
    )
  }
}
