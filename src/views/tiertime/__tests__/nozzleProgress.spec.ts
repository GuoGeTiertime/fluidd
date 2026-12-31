import { describe, expect, it } from 'vitest'
import { finishCommand, separateCleaning } from '../nozzleProgress'
const script = 'UI_EXTRUDE N=0 TEMP=225 SPEED=5 LEN=10 CLEAN=0'
const branch = `{% set isclean = params.CLEAN|default(0)|int %}
{% if isclean == 0 %}G1 E{len} F{speed}
{% else %}
HEAT_EXTRUDER TEMP=0
G91
G1 E-3 F1200
{% endif %}`
describe('separate nozzle clean cycle', () => {
  it('uses the selected nozzle and original extrusion settings on a known finish path', () => {
    expect(finishCommand(script, branch)).toBe(script.slice(0, -1) + '1')
    expect(separateCleaning(branch.replace('G1 E-3 F1200', 'EXTRUDE_NO_DROOLING'))).toBe(true)
  })
  it('never repeats a purge on a dual tool or an unknown controller', () => {
    for (const config of [
      null,
      '',
      '# ' + branch.replace(/\n/g, ' '),
      '_TOOL_CLEAN TOOL=0',
      branch + '\n_TOOL_CLEAN TOOL=1',
      branch.replace('E-3', 'E60')
    ]) {
      expect(finishCommand(script, config)).toBeUndefined()
    }
    expect(finishCommand(script.replace('EXTRUDE', 'WITHDRAW'), branch)).toBeUndefined()
    expect(finishCommand(script.slice(0, -1) + '1', branch)).toBeUndefined()
  })
})
