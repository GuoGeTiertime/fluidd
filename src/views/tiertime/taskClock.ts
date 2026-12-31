export function taskClock(seconds?: number) {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return '00:00'
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  return (hours ? hours + 'h' : '') + minutes + 'm'
}

export function remainingClock(estimate: number | undefined, percent: number) {
  if (!estimate || !Number.isFinite(estimate) || estimate <= 0 || !Number.isFinite(percent)) return
  return taskClock(estimate * (1 - Math.min(100, Math.max(0, percent)) / 100))
}
