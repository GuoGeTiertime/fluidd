// Dashboard labels and language order follow ScreenQML's settings contexts.
import locales from './settingsLocales.json'

export const languages = [
  ['en', 'English', 'en_US'],
  ['zh-CN', '简体中文', 'zh_CN'],
  ['zh-HK', '繁體中文', 'zh_TW'],
  ['de', 'Deutsch', 'de_DE'],
  ['es', 'Español', 'es_ES'],
  ['fr', 'Français', 'fr_FR'],
  ['it', 'Italiano', 'it_IT'],
  ['ja', '日本語', 'ja_JP'],
  ['ko', '한국어', 'ko_KR'],
  ['nl', 'Nederlands', 'nl_NL'],
  ['pl', 'Polski', 'pl_PL'],
  ['pt', 'Português', 'pt_PT'],
  ['ru', 'Русский', 'ru_RU'],
  ['tr', 'Türkçe', 'tr_TR']
] as const

export function languageId(code: string) {
  const normalized = code.replace('_', '-')
  if (/^zh-(?:TW|HK|Hant)/i.test(normalized)) return 'zh-HK'
  if (/^zh/i.test(normalized)) return 'zh-CN'
  return languages.find(([id]) => id === normalized.split('-')[0])?.[0] ?? 'en'
}

// Additional wording for actions whose web and native implementations differ.
const extra = {
  langHint: ['选择后立即应用到 Fluidd。', 'The language will change in Fluidd immediately.'],
  nameRules: [
    '用于 Fluidd。可输入字母、数字及 _ = + , -',
    'Fluidd name. Use letters, digits or _ = + , -'
  ],
  unavailable: ['当前设备未提供此功能。', 'This function is unavailable on this printer.'],
  notReady: ['设备未就绪，请检查连接。', 'Check the printer connection.'],
  noProfile: [
    '未能读取 ScreenQML 配置。请检查设备连接和权限。',
    'Cannot read ScreenQML settings. Check the connection and permissions.'
  ],
  changed: [
    '设置或设备状态已变化，请重新检查。',
    'Settings or printer state changed. Please review and try again.'
  ],
  saveError: [
    '无法确认设置已保存，请检查设备后重试。',
    'Could not verify the saved settings. Check the device and try again.'
  ],
  savedHint: [
    '设置已保存，ScreenQML 下次启动时生效。',
    'Saved. This applies next time ScreenQML starts.'
  ],
  working: ['请稍候…', 'Please wait…'],
  retry: ['重试', 'Retry'],
  bugOn: [
    '在 ScreenQML 下次启动后允许其发送诊断报告？报告可能包含设备信息和日志。',
    'Allow ScreenQML to send diagnostic reports when next launched? Reports may include device information and logs.'
  ],
  bugOff: [
    '关闭 ScreenQML 的诊断上报？将在下次启动时生效。',
    'Disable diagnostic reporting the next time ScreenQML starts?'
  ],
  autoConfirm: [
    '切换 ScreenQML 的在线更新检查？下次启动时生效，不会自动安装。',
    'Change update checks for the next ScreenQML session? No packages will be installed automatically.'
  ],
  cameraStart: ['启动摄像头服务？', 'Start the camera service?'],
  cameraStop: [
    '停止摄像头服务？其他客户端的预览也会中断。',
    'Stop the camera service? This also stops previews on other clients.'
  ],
  cameraFailure: ['无法确认摄像头服务状态。', 'Unable to verify camera service status.'],
  storageMissing: ['设备未提供打印历史目录。', 'The printer history folder is unavailable.'],
  busy: ['请在打印机空闲后重试。', 'Try again when the printer is idle.'],
  rebootScreenHint: [
    '重新载入当前 Fluidd 界面？不会重启打印机。',
    'Reload this Fluidd screen? The printer stays on.'
  ],
  finished: ['操作已完成。', 'Done.'],
  rebooting: ['已请求系统重启，请稍候再连接。', 'Restart requested. Please reconnect shortly.'],
  cleanHint: [
    '将从 %1 永久删除 %2 个打印文件，不含子目录。请先备份。',
    'Permanently delete %2 print files from %1? Subfolders are excluded. Back up first.'
  ],
  readonlyLogs: [
    '日志目录只读，日志将保留。',
    'The logs directory is read-only. Logs will be kept.'
  ],
  cleanLogsHint: [
    '还将永久删除 %1 个已归档的日志文件。当前日志会保留。',
    'This also deletes %1 archived logs. Active logs will be kept.'
  ],
  noFilesToClean: ['没有可清理的文件。', 'There are no eligible files to clean.'],
  removed: ['已删除 %1 个文件。', 'Deleted %1 files.'],
  partial: [
    '清理已停止。已删除 %1 个文件，请重新检查。',
    'Cleanup stopped after %1 deletions. Review the remaining files.'
  ],
  logFailed: [
    '无法读取日志。请检查文件是否存在及访问权限。',
    'Could not read this log. Check that it exists and is readable.'
  ],
  noReports: [
    '当前界面未连接 ScreenQML 上报服务。',
    'This panel is not connected to the ScreenQML reporting service.'
  ],
  noReportLog: ['最近的界面日志中没有上报记录。', 'No reporting entries in the recent UI log.'],
  noUsb: [
    '未找到已挂载并向 Moonraker 开放的 U 盘。',
    'No mounted USB drive is available through Moonraker.'
  ],
  exportBrowser: [
    '浏览器可以下载完整日志。文件中可能包含隐私信息，请选择 U 盘作为保存位置。',
    'Download the complete log in your browser and choose a USB drive. Logs may contain private information.'
  ],
  download: ['下载日志', 'Download log'],
  logged: ['文件已复制到 U 盘。', 'Log copied to USB.'],
  privateLog: ['完整日志可能包含隐私信息。', 'The full log may contain private information.'],
  updateNative: [
    '设备没有开放 Tiertime 在线更新接口。请在 ScreenQML 中检查更新。',
    'No Tiertime network update interface is available. Check for packages in ScreenQML.'
  ],
  networkSource: ['Moonraker 组件版本', 'Moonraker component versions'],
  updateSource: ['当前版本 / 可用版本', 'Current / available version'],
  installNative: [
    '请在 ScreenQML 的「设置 → 更新」中核对并安装此 .tt 文件。',
    'Review and install the .tt file in Settings → Update on ScreenQML.'
  ],
  resetHint: [
    '已重置为英语。本机触屏网页或 ScreenQML 下次启动时显示向导。',
    'Setup will open in English the next time the printer panel or ScreenQML starts.'
  ],
  openSetup: [
    '将设备初始向导重置为英语并立即打开吗？',
    'Reset the printer setup wizard to English and open it now?'
  ],
  confirmReset: [
    '将设备初始向导重置为英语吗？本机触屏网页或 ScreenQML 下次启动时显示向导。',
    'Reset the setup wizard to English? It will open the next time the printer panel or ScreenQML starts.'
  ],
  stale: ['数据连接已中断。', 'Connection interrupted.'],
  noSpace: ['剩余空间不足，已停止截图。', 'Not enough free space. Capture stopped.'],
  cameraError: [
    '截图失败，请检查摄像头和保存目录。',
    'Capture failed. Check the camera and storage folder.'
  ],
  cameraComplete: ['定时截图已完成。', 'Capture complete.'],
  cameraEnded: ['定时截图已停止。', 'Capture stopped.'],
  cameraOffline: ['连接已断开，截图已停止。', 'Connection lost. Capture stopped.'],
  cameraRunning: ['正在定时截图。请保持此面板打开。', 'Capturing snapshots. Keep this panel open.'],
  captureBusy: ['请先停止定时截图。', 'Stop the capture first.'],
  startHint: [
    '将按设定间隔保存到打印机。关闭或刷新面板将停止截图。',
    'Save images on the printer at the selected interval? Closing or refreshing this panel will stop capture.'
  ],
  folderHint: ['保存位置', 'Save location']
}

function translated(i: number) {
  return Object.fromEntries(Object.entries(extra).map(([key, pair]) => [key, pair[i]])) as Record<
    keyof typeof extra,
    string
  >
}

const zh = translated(0)
const en = translated(1)
const labels = new Map<string, typeof locales.en & typeof zh>()
export function settingsLabels(code: string) {
  const id = languageId(code)
  let result = labels.get(id)
  if (!result) {
    result = Object.freeze({ ...locales[id], ...(id.startsWith('zh') ? zh : en) })
    labels.set(id, result)
  }
  return result
}

export function substitute(message: string, ...args: (string | number)[]) {
  return message.replace(/%([1-3])/g, (part, index: string) =>
    String(args[Number(index) - 1] ?? part)
  )
}
