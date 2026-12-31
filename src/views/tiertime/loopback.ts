// Only the dedicated, same-origin Cog frame is pinned to the local Nginx proxy.
export function loopbackPanel() {
  return (
    window.location.origin === 'http://127.0.0.1' &&
    window.frameElement?.getAttribute('data-tiertime-panel') === 'portrait'
  )
}

export function holdPanelRetry(hidden: boolean, online: boolean, local: boolean) {
  return hidden || (!online && !local)
}
