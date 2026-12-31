// Leave incomplete decimal text editable, but never submit it as zero.
export function parseEntry(
  raw: string,
  min: number,
  max: number,
  decimals: number,
  allowOff = false
) {
  if (!/^-?(?:\d+|\d*\.\d+)$/.test(raw) || raw.length > 10) return
  if ((raw.split('.')[1]?.length ?? 0) > decimals || (min >= 0 && raw.startsWith('-'))) return
  const value = Number(raw)
  if (
    Number.isFinite(value) &&
    ((allowOff && value === 0 && max >= 0) || (value >= min && value <= max))
  ) {
    return value
  }
}

export function editEntry(
  raw: string,
  start: number,
  end: number,
  key: string,
  decimals: number,
  signed: boolean
) {
  const remove = key === '⌫'
  const head = remove && start === end ? Math.max(0, start - 1) : start
  const insert = remove ? '' : key === '−' ? '-' : key === '.' && head === 0 ? '0.' : key
  const next = raw.slice(0, head) + insert + raw.slice(end)
  if (next.length > 10 || !/^-?\d*(?:\.\d*)?$/.test(next)) return
  if (!signed && next.startsWith('-')) return
  if (next.includes('.') && (!decimals || next.split('.')[1].length > decimals)) return
  return { value: next, cursor: head + insert.length }
}
