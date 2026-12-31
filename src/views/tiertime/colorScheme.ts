// Keep the touchscreen palette independent of Fluidd's dashboard theme.
export const schemes = ['classic', 'darkContrast', 'light', 'lightContrast'] as const
export type Scheme = (typeof schemes)[number]
const valid = (id: unknown) => schemes.find(item => item === id) ?? 'classic'

export function readScheme(key: string): Scheme {
  try {
    return valid(localStorage.getItem(key))
  } catch {
    return 'classic'
  }
}

export function saveScheme(key: string, id: Scheme) {
  const scheme = valid(id)
  try {
    localStorage.setItem(key, scheme)
  } catch {
    // A private browsing session may have no storage. Keep this choice in memory.
  }
  return scheme
}
