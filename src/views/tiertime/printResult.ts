import { fileSource, type PrintFile } from './fileBrowser'
import { printable, sameFile } from './fileOperations'

export interface JobState {
  id: string
  file: string
  state: string
}

export function finishedPrint(next: JobState | null, previous: JobState | null) {
  return (
    !!next &&
    next.id === previous?.id &&
    (previous.state === 'printing' || previous.state === 'paused') &&
    (next.state === 'complete' || next.state === 'cancelled' || next.state === 'error')
  )
}

export function archiveSource(job: JobState) {
  return job.state === 'complete' && fileSource(job.file) === 0 && printable(job.file)
}

export function archivePath(file: PrintFile, list: readonly PrintFile[]) {
  const name = 'History/' + file.path
  if (
    file.permissions !== 'rw' ||
    !printable(file.path) ||
    fileSource(file.path) !== 0 ||
    !sameFile(file, list, true) ||
    list.some(f => f.path.toLowerCase() === name.toLowerCase())
  ) {
    return ''
  }
  return name
}
