import { SocketActions } from '@/api/socketActions'
import { isMoonrakerNotFoundError, isSocketError } from '@/util/is-socket-error'
import { parseTrial, safeTrialName, type LightTrial } from './lightTrial'
const namespace = 'tiertime_feed'
const quiet = { suppressError: true }
// Keep the original three thresholds on the host, across client reloads and reconnections.
// A failed read is not evidence that there is no backup.
export async function readTrial(buffer: string) {
  if (!safeTrialName(buffer)) throw Error()
  try {
    const data = await SocketActions.serverDatabaseGetItem('trial_' + buffer, namespace, quiet)
    if (data.namespace !== namespace || data.key !== 'trial_' + buffer) throw Error()
    return parseTrial(data.value, buffer)
  } catch (e) {
    if (isSocketError(e) && (isMoonrakerNotFoundError(e) || e.code === 404)) return null
    throw e
  }
}
export async function persistTrial(trial: LightTrial, remove = false) {
  const key = 'trial_' + trial.buffer
  if (remove) await SocketActions.serverDatabaseDeleteItem(key, namespace, quiet)
  else await SocketActions.serverDatabasePostItem(key, trial, namespace, quiet)
}
