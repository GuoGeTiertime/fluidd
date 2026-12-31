// Text is shared with NetworkDashboard, LandscapeNetworkView and NetworkTouchKeyboard.
import locales from './networkLocales.json'

const hints = {
  readonlyMode: [
    '仅设备触屏可修改网络。',
    'Use the printer touchscreen to change network settings.'
  ],
  noService: [
    '网络服务不可用。仅显示设备已提供的信息。',
    'Network service unavailable. Showing the reported addresses only.'
  ],
  protectedLink: [
    '触屏正在使用这条连接。请先让触屏通过另一张网卡访问设备，再切换网络或修改地址。',
    'The touchscreen uses this connection. Connect the panel through another adapter before changing its network or address.'
  ],
  noLink: [
    '请先连接网络，再设置 IP 地址。',
    'Connect to a network first, then change its IP address.'
  ],
  nativeOnly: [
    '请在设备的 ScreenQML 中管理此项。',
    'Manage this setting in ScreenQML on the printer.'
  ],
  busy: [
    '请等待打印机就绪并停止加热。',
    'Wait for the printer to be idle and all heaters to turn off.'
  ],
  disconnected: [
    '设备连接或网络配置已变化，请刷新后重试。',
    'The connection or network changed. Refresh and try again.'
  ],
  invalid: [
    '请检查 IP 地址、子网掩码、网关和 DNS。',
    'Check the IP address, subnet mask, gateway and DNS.'
  ],
  unsupported: ['此网络的认证方式暂不支持。', 'This authentication method is unavailable.'],
  problem: [
    '未能完成操作，请刷新并核对设备上的网络状态。',
    'Could not complete the operation. Refresh to check the network status.'
  ],
  retry: ['重试', 'Retry'],
  warning: [
    '网络切换可能中断其他设备的连接。确认继续？',
    'Changing the network may disconnect other devices. Continue?'
  ],
  openWarning: [
    '该网络未加密。连接后其他设备可能断开。确认连接？',
    'This is an open network. Other devices may disconnect. Connect anyway?'
  ],
  passwordHint: ['输入 8 至 63 位 WiFi 密码。', 'Enter an 8–63 character WiFi password.'],
  apName: ['热点名称', 'Hotspot name'],
  invalidName: ['名称不能为空，最长 32 字节。', 'Enter a name of 1 to 32 bytes.'],
  accountHint: [
    '请检查用户名、密码长度和两次输入的密码。',
    'Check the username, password length and password confirmation.'
  ],
  operation: ['已应用网络配置。', 'Network configuration applied.'],
  failedUsers: ['无法读取账户。', 'Could not load accounts.'],
  forget: ['删除后该用户将不能再登录。', 'This user will no longer be able to sign in.'],
  unavailable: ['暂不可用', 'Unavailable'],
  accountFailed: [
    '操作失败，请检查账户和权限后重试。',
    'Check the account and permissions, then try again.'
  ]
} as const

export function networkLabels(code: string) {
  const lang = code.replace('_', '-')
  const key = /^zh-(?:TW|Hant|HK)/i.test(lang)
    ? 'zh-HK'
    : /^zh/i.test(lang)
      ? 'zh-CN'
      : lang.split('-')[0]
  const words = Object.prototype.hasOwnProperty.call(locales, key)
    ? locales[key as keyof typeof locales]
    : locales.en
  const extras = Object.fromEntries(
    Object.entries(hints).map(([k, v]) => [k, v[key.startsWith('zh') ? 0 : 1]])
  ) as Record<keyof typeof hints, string>
  return Object.freeze({ ...words, ...extras })
}
export type NetworkWords = ReturnType<typeof networkLabels>
