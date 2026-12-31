export type NozzleProgress = {
  view: {
    title: string
    message: string
    locked: boolean
    retry: string
    done: string
    failed: boolean
    choose: (retry: boolean) => void
  } | null
}

// Only some legacy macros implement CLEAN=1 as a separate finish pass.
// Other versions always extrude, even if passed CLEAN=1.
export function separateCleaning(template: unknown) {
  if (typeof template !== 'string') return false
  const macro = template.replace(/#.*/g, '').toLowerCase().replace(/\s+/g, '')
  return (
    macro.includes('{%setisclean=params.clean|default(0)|int%}') &&
    macro.includes('{%ifisclean==0%}') &&
    !macro.includes('_tool_clean') &&
    (macro.includes('{%else%}heat_extrudertemp=0g91g1e-3') || macro.includes('extrude_no_drooling'))
  )
}

export function finishCommand(script: string | undefined, template: unknown) {
  if (
    !script?.startsWith('UI_EXTRUDE ') ||
    !script.endsWith(' CLEAN=0') ||
    !separateCleaning(template)
  ) {
    return
  }
  return script.slice(0, -1) + '1'
}
