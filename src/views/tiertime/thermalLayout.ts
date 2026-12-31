import { dashboardKeys } from './home'
import { nozzleNumber } from './printer'

// Keep ScreenQML's primary readings together, with all other zones still reachable.
export function thermalGroups<T extends { key: string }>(items: T[]) {
  const { environment } = dashboardKeys(items.map(item => item.key))
  const main: T[] = []
  const zones: T[] = []
  for (const item of items) {
    if (nozzleNumber(item.key) || environment.includes(item.key)) main.push(item)
    else zones.push(item)
  }
  return { main, zones }
}

export function visiblePage(count: number, size: number, page: number) {
  return Math.max(0, Math.min(page, Math.ceil(count / size) - 1))
}
