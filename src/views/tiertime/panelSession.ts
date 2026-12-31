import { SocketActions } from '@/api/socketActions'
import { PanelSession } from './panelFeed'

export type { PanelFeed } from './panelFeed'
// Returning from a Fluidd route (for example the console) can discard the query.
export function isPanel(query: unknown) {
  return (
    window.self !== window.top &&
    (query === 'portrait' ||
      window.frameElement?.getAttribute('data-tiertime-panel') === 'portrait')
  )
}

export const panelSession = new PanelSession(SocketActions)
