import { Component, Prop, Watch } from 'vue-property-decorator'
import { SocketActions } from '@/api/socketActions'
import ControlMixin from './ControlMixin'
import { record } from './controls'
import {
  fallback,
  localPanel,
  networkAgent,
  panelRequest,
  remoteInfo,
  snapshot,
  updateSnapshot,
  type NetworkOperation,
  type Section
} from './network'
import { networkLabels } from './networkLabels'

const readOnly = { dispatch: undefined, wait: undefined, suppressError: true } as const
type Outcome = 'ok' | 'failed' | 'stale' | 'protected' | 'busy' | 'unsupported' | 'aborted'

// The agent never accepts a mutation. A second, loopback-only check is needed even in
// a portrait iframe. A connection id or a URL flag is not proof of physical access.
@Component
export default class NetworkAccess extends ControlMixin {
  @Prop(Boolean) readonly active!: boolean
  @Prop(Boolean) readonly landscape!: boolean
  @Prop(Boolean) readonly panel!: boolean

  tab: Section = 'wifi'
  data = snapshot()
  remote = remoteInfo()
  users: string[] = []
  usersFailed = false
  usersLoaded = false
  loading = false
  saving = false
  scanning = false
  local = false
  fresh = false
  visible = !document.hidden
  private token = ''
  private delay?: ReturnType<typeof setTimeout>
  private job?: AbortController

  get w() {
    return networkLabels(this.$i18n.locale)
  }
  get session() {
    const socket = this.$typedState.socket
    return this.socketReady && !socket.stalled && socket.connectionId !== null
      ? this.$typedGetters['config/getTokenKeys'].userToken + ':' + socket.connectionId
      : ''
  }
  get currentUser() {
    return this.$typedState.auth.currentUser?.username
  }
  get userCount() {
    return this.usersLoaded ? this.users.length : undefined
  }
  get showing() {
    return this.active && this.visible && !!this.session
  }
  get context() {
    return this.showing ? this.session + ':' + this.tab : ''
  }
  get busy() {
    return this.loading || this.saving || this.scanning
  }
  get ready() {
    return this.showing && this.idle && !this.hasWaits
  }
  get editable() {
    return this.local && this.fresh && this.ready && !this.busy
  }
  get reason() {
    if (!this.data.supported) return this.w.noService
    if (!this.local) return this.w.readonlyMode
    return this.ready ? '' : this.w.busy
  }
  get agent() {
    return this.$typedState.extensions.agents.some(a => a.name === networkAgent)
  }
  get panelOrigin() {
    return localPanel(this.panel, window.location.origin, this.$typedState.config.apiUrl)
  }
  mounted() {
    document.addEventListener('visibilitychange', this.visibility)
  }
  beforeDestroy() {
    document.removeEventListener('visibilitychange', this.visibility)
    this.stop()
  }
  visibility() {
    this.visible = !document.hidden
  }
  stop() {
    clearTimeout(this.delay)
    this.job?.abort()
    this.job = undefined
    this.scanning = false
    this.saving = false
    this.loading = false
    this.fresh = false
    this.local = false
    this.token = ''
  }
  @Watch('session')
  @Watch('agent')
  @Watch('panelOrigin')
  clearConnection() {
    this.stop()
    this.data = snapshot()
    this.remote = remoteInfo()
    this.remoteRevision = ''
    this.schedule()
  }
  @Watch('context', { immediate: true })
  schedule() {
    this.stop()
    // Account names are available only to the current, verified touchscreen.
    if (this.users.length) this.users = []
    this.usersLoaded = false
    this.usersFailed = false
    if (!this.showing) return
    // Cache the DOM but not actionable privileges. Never scan on navigation.
    const cached = this.tab === 'remote' ? !!this.remoteRevision : this.data.supported
    this.delay = setTimeout(() => this.refresh(false), cached ? 760 : 550)
  }
  async refresh(force = true) {
    if (!this.showing || this.saving || this.scanning) return
    this.stop()
    const context = this.context
    const job = new AbortController()
    this.job = job
    this.loading = true
    const current = () => this.job === job && context === this.context && !job.signal.aborted
    const remote = this.tab === 'remote'
    const timer = setTimeout(() => {
      if (this.job === job) this.stop()
    }, 10000)
    job.signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
    try {
      let raw: Record<string, unknown> = {}
      if (this.agent) {
        try {
          raw = record(
            await SocketActions.serverExtensionsRequest(
              {
                agent: networkAgent,
                method: remote ? 'remote' : 'status',
                arguments: force ? { refresh: true } : undefined
              },
              readOnly
            )
          )
        } catch {
          /* Use Moonraker's own network data below. */
        }
      }
      if (!current()) return
      if (remote) {
        this.remote = remoteInfo(raw.remote)
      } else if (raw.version === 1) {
        this.data = updateSnapshot(this.data, raw)
      } else {
        const status = await SocketActions.machineSystemInfo(readOnly)
        if (current()) this.data = fallback(status.system_info.network)
      }
      if (!current()) return
      if (
        this.panelOrigin &&
        typeof raw.instance === 'string' &&
        raw.instance &&
        typeof raw.revision === 'string' &&
        raw.revision
      ) {
        const grant = await panelRequest(
          { action: 'status', instance: raw.instance, revision: raw.revision },
          job.signal
        )
        if (!current()) return
        if (
          grant.instance === raw.instance &&
          typeof grant.token === 'string' &&
          grant.token &&
          grant.revision === raw.revision
        ) {
          this.token = grant.token
          this.local = true
          if (remote) {
            this.remoteRevision = raw.revision
            await this.loadUsers(job)
          }
        }
      }
      this.fresh = current()
    } catch {
      if (current() && !remote && !this.data.supported) {
        this.data = fallback(this.$typedState.server.system_info?.network)
      }
    } finally {
      clearTimeout(timer)
      if (this.job === job) {
        if (job.signal.aborted) this.stop()
        this.loading = false
        this.job = undefined
      }
    }
  }
  private remoteRevision = ''
  private async loadUsers(job: AbortController) {
    this.usersFailed = false
    try {
      const result = await SocketActions.accessUsersList(readOnly)
      if (this.job !== job || job.signal.aborted) return
      this.users = [
        ...new Set(
          result.users
            .map(user => user.username)
            .filter(name => !!name && name !== '_TRUSTED_USER_')
        )
      ]
      this.usersLoaded = true
    } catch {
      if (this.job !== job || job.signal.aborted) return
      this.users = []
      this.usersFailed = true
      this.usersLoaded = false
    }
  }
  async execute(command: NetworkOperation): Promise<Outcome> {
    if (!this.editable || !this.panelOrigin || !this.token) return 'stale'
    const context = this.context
    const revision = this.tab === 'remote' ? this.remoteRevision : this.data.revision
    const job = new AbortController()
    this.job = job
    this.scanning = command.action === 'scan'
    this.saving = !this.scanning
    const timeout = setTimeout(() => job.abort(), 52000)
    job.signal.addEventListener('abort', () => clearTimeout(timeout), { once: true })
    this.fresh = false
    try {
      const result = await panelRequest({ ...command, revision, token: this.token }, job.signal)
      if (this.job !== job || this.context !== context) return 'aborted'
      switch (result.result) {
        case 'ok':
        case 'protected':
        case 'stale':
        case 'unsupported':
        case 'busy':
          return result.result
        default:
          return 'failed'
      }
    } catch {
      return this.job === job ? 'failed' : 'aborted'
    } finally {
      clearTimeout(timeout)
      if (this.job === job) {
        this.stop()
        if (this.context === context) this.refresh()
      }
    }
  }
}
