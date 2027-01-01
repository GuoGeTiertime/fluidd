import type { Plugin } from 'vite'

// The embedded WPE WebKit predates container units and media range syntax.
// Derive panel lengths from viewport units on that engine only. The dedicated
// panel fills the (already rotated) iframe. Desktop panels may be narrower.
export default function tiertime(): Plugin {
  return {
    name: 'tiertime:panel-css',
    config() {
      return {
        build: { cssTarget: 'safari15' },
        css: {
          postcss: {
            plugins: [
              {
                postcssPlugin: 'tiertime-panel-units',
                Once(root) {
                  const file = root.source?.input.file?.replaceAll('\\', '/')
                  if (!file?.includes('/src/views/tiertime/')) return
                  root.walkDecls(decl => {
                    if (decl.prop.startsWith('--tt-cq') || !decl.value.includes('cq')) return
                    decl.value = decl.value.replace(
                      /(\d+(?:\.\d+)?)cq([wh])\b/g,
                      'calc($1 * var(--tt-cq$2, 1v$2))'
                    )
                  })
                }
              }
            ]
          }
        }
      }
    }
  }
}
