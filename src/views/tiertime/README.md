# Tiertime 设备面板

Fluidd 原首页保持不变。连接打印机后，点击侧栏的 Tiertime 图标，或打开 `#/screen`。

新增或修改面板页面和控件时，遵循[触屏页面性能开发规范](./PERFORMANCE.md)，按其中的清单检查订阅、刷新、交互和 CPU 占用。

## 竖屏入口

将本机横向输出、面板竖装的浏览器地址设为 `/tiertime-portrait.html`。该入口用同源
iframe 将完整的 Fluidd 页面逆时针旋转 90°，隐藏 Fluidd 顶栏，急停入口固定在底部右侧。页面本身已是竖向时不再旋转。
普通浏览器继续使用 `/#/screen`，不需要配置设备地址、改动系统显示或校准触摸输入。
独立入口需要服务器允许同源 iframe，适用于以当前站点为根目录的部署。

普通网页按可用尺寸布局。Vuetify 的 `xs` 断点用于手机样式，Tiertime 面板通过
`ResizeObserver` 监听自身尺寸。宽度不小于高度且达到 760 个 CSS 像素时使用横版。手机在高度小于 460、宽度至少 450 个 CSS 像素时也使用横版。手机横屏在 Fluidd 工具栏和底部状态栏之间保留可点击的导航和主页操作区。
独立触屏必须在 iframe 内，且 `panel=portrait` 或入口的 `data-tiertime-panel="portrait"` 至少满足一项，详见 [panelSession.ts](./panelSession.ts)。
横竖版取决于面板尺寸。手机向导和连接标签另用 [phoneSetup.ts](./phoneSetup.ts) 的移动浏览器、窄视口和小尺寸触控判定。独立面板优先使用设备界面。

## 合并上游时

保留本目录、`tiertime/network/` 可选服务、独立入口 `public/tiertime-portrait.html` 和以下接入点。组件通过路由按需加载，沿用 Fluidd 的 Vuex 数据和 Moonraker 连接。

| 上游文件 | 保留内容 |
| --- | --- |
| `src/router/index.ts` | 路由 `screen` 加载 `@/views/tiertime/Screen.vue` |
| `src/components/layout/AppNavDrawer.vue` | 首页下方指向 `screen` 的菜单项 |
| `src/locales/en.yaml` | `app.general.title.screen` 标题 |
| `src/App.vue` | 独立面板隐藏外层导航、启用按页订阅并由面板处理断连。手机离线时仅在面板路由保留连接入口 |
| `src/api/socketActions.ts` | 允许替换订阅时单独处理返回的快照，`printerObjectsQuery` 用于只读刷新和设置回读 |
| `src/typings/moonraker.klippy_apis.d.ts` | `printer.objects.query` 的请求和响应类型 |
| `src/plugins/socketClient.ts` | 面板数据合并、断开清理、跳过系统图表采样和手机连接的一次性密钥交接 |
| `src/store/printer/actions.ts` | 首次订阅、接收快照及跳过面板不使用的历史图表 |
| `vite.config.ts` 和 `vite.config.tiertime.ts` | 保留面板样式的容器单位回退和旧版 WebKit 可识别的媒体查询 |

共享文案见 `labels.ts` 和 `panelLabels.ts`，各功能另有翻译表。没有对应译文的提示回退到英文。合并后检查
`StateMixin`、`ToolheadMixin`、`FilesMixin`、`printer` 模块的 getter 和原生控件的接口。

## 触屏数据和操作

- `panelFeed.ts` 只从打印机实际提供的对象中选择字段。打印、联锁和温度异常检查始终保留。
  风扇、测温、门开关、光电传感器和热床网格按页订阅。退出子页后保留 320 毫秒的切换缓冲，
  光电总览、料路指示、打印参数和工具附加字段保留 550 毫秒以避免反复重建订阅，
  进入尚未订阅的子页时立即申请新快照。在新快照到达前锁定相应操作。离开面板后恢复普通订阅。
  退出时如遇网络错误，按 1、2、4 秒间隔重试释放额外订阅，切页或断开连接会取消重试。
- 本机竖屏只在空闲时分步准备常用控件，隐藏的视图不触发额外订阅。离开耗材页释放检测控件，
  回首页时释放耗材图。普通浏览器不加载这些缓存。
- 数值显示合并到约每秒一次，停止上报时也显示最后的数值。状态、目标温度、手动运动位置和
  异常读数立即处理。打印中合并位置更新，暂停时立即刷新。隐藏的温控卡片停止刷新。光电详情列表停止滚动 240 毫秒后，
  只订阅可见卡片的实时照度与极值，离屏通道仍接收有料状态与阈值变更。状态和阈值单独即时处理，
  不会带动无关的温度和照度读数一起刷新。
- `PanelDialog.vue` 提供消息和确认窗口，`NumberPad.vue` 和 `TextPad.vue` 提供数值与
  文本输入。设备参数在确认前发生变化时，关闭编辑器重新读取。颜色键盘保留十六进制前缀。

## 文件和打印

- [文件列表](./FilesPage.vue) 区分打印文件、历史目录和 U 盘。可用来源及操作取决于 Moonraker 注册的根目录和权限。仅对当前页或选中的文件读取需要的元数据。USB 接收保留原生入口和提示，串口接收仍需原生程序，U 盘读写不依赖串口。
- [文件详情](./FileDetails.vue) 在确认前后核对同一份文件和打印状态。启动等待期间只读检查状态，不重发打印请求。正在打印、暂停、停止确认、过渡等待、结果和异常分别使用独立视图。参数编辑期间仍检查实时联锁。日志保留最近 10 条打印消息。
- [结果页](./PrintResult.vue) 把选择记录到当前 Fluidd 控制台，不向外部服务上报。仅成功完成且用户确认时才尝试把可写的本地打印文件移到 `gcodes/History`。同名冲突、文件或任务变化、权限不足时保留原件。取消和失败不归档。

## 首次使用和连接

- [设备向导](./SetupWizard.vue) 只在可用的本机回环触屏、空闲且 `screen.conf` 明确包含未完成步骤时继续。依次显示欢迎、语言、网络、校准和完成页。最后一步写入 `wizard.setupStep = 10000`。设备已经完成初始化时不会重复弹出。进入校准页不会启动设备。
- [手机连接](./PrinterConnection.vue) 限输入私有 IPv4 地址或 4 至 16 位序列号。序列号使用对应的 `tiertime.vip` HTTPS 站点，局域网地址使用 HTTP，输入密钥前请确认网络和目标可信。首次进入的手机可以跳过向导，之后从设置重新打开。用户主动提交的密钥只交给匹配的 WebSocket 识别请求，使用一次或等待 30 秒后清除。不要把密钥放进 URL、日志或长久存储。

## 设备差异

- `printer.ts` 将 `extruder`、`extruder1` 显示为喷头 1、2。热床按 `heater_bed` 和
  `heater_generic heater_bedN` 的编号排列，编号不代表打印平台上的物理方位。
- 打印舱与料舱按 `PRINTING_ROOM`、`FILAMENT_ROOM` 及其编号识别。其余加热器保留原名。
- 温度检查参照 ScreenQML 的 `printer/DeviceStatus.js`。读数缺失、越界或关闭加热后达到
  `max_target` 时，本页面显示告警。异常时可确认关闭全部加热器。其他 Fluidd 页面和固件逻辑不变。
- 照明要求可控的 `output_pin LIGHT`，优先使用设备的 `LIGHT_ON`、`LIGHT_OFF` 宏。
- 供料信息来自 `filabuffer`、断料传感器和已连接的 Spoolman。ScreenQML 仅保存在本机的料卷数据不会同步。
- `gcode_macro VAR_MODEL` 的 `model` 为 5002 或 5003 时，使用来自 ScreenQML
  `images/icons` 的 UPHT-300 或 UPHT-1000 图。其余机型显示通用图。

## 维护、温控和耗材

三个入口均在 `#/screen` 内打开 `Maintenance.vue`。布局和交互参照 ScreenQML 的
`PageMaint.ui.qml`、`MaintAxis.qml`、`MaintFila.qml`、`MaintCalibrate.qml` 和 `MaintTools.qml`。
导航、方向、风扇和料盘图标来自 ScreenQML 的 `images/icons/`。各功能从 Fluidd 的实时对象、
配置和可用命令判断能力，通用页不依赖机型名称。更换喷头配置、选择校准模型时额外核对受支持的机型和文件。

| 场景 | 适配方式 |
| --- | --- |
| UPHT300 | 多喷头、缓冲供料、多组成型室、料仓。按 `VAR_MODEL.jog_turn` 旋转方向，查看通道不改变供料。 |
| UP400 | 兼容旧固件的断料传感器、外置料盘和普通送丝机。缺少专用宏时只允许活动喷头在可挤出状态下进退料。 |
| UP700 | 配置可能沿用 UP400 的名称或编号。读取实际热床、成型室、风扇和送丝机。 |
| UP1000 | 多区热床按设备的 `sync_heaters` 联动。跟随区只读，主热床发出一次设温命令。 |

- `ControlMixin.ts` 复用 Fluidd 的连接、打印状态和等待标志。所有控制操作均通过原有
  Moonraker 连接发送。等待确认期间再次检查状态及指令，页面被销毁时撤销待处理的确认。
- `controls.ts` 使用 `max_temp` 和 `max_target` 中较低的有效值。没有目标上限且传感器量程
  异常大时，旧配置采用保守的网页设温上限，喷头 250 °C、热床 80 °C、成型室 40 °C。
  缺少有效配置时禁止升温。与材料关联的喷头进一步限定在挤出温度加 30 °C 以内。
- 配有 `_MATERIAL_TEMP_STATE` 的固件通过 `SET_MATERIAL_TEMPERATURE` 保存温度。
  仅触摸屏可见的名称、颜色、重量和手工通道绑定无法从网页同步。网页备注按服务端地址和
  机型保存在浏览器。手动指定的料位只用于查看和编辑，换料绑定要另行确认。
- 缓冲供料没有明确的有效路径时禁用远程挤出。光学阈值编辑要求相关缓冲器已停止，
  且设备提供相应宏。远程料仓需要在线心跳和有效温度限制。
- 校准与检测采用 ScreenQML 的分组、机型判断和独立子页。切换页面不执行校准。
  尺寸和对角线分别校验 2% 和 4% 的容差。热床基准按温度匹配，仅对相同采样网格计算差值。
  显式读取基准使用 `APPLY=0`。设置写入、加热校准、重置偏斜和大步长移动需要确认。
- [供料总览](./FeedOverview.vue) 区分缓冲、手动、透料和外置料盘。进入指定料路后才读取该料路的光电数据。旧版透料试用需要 Moonraker 数据库保存恢复信息。切割、进退料和清理单独确认。
- [料卷编辑](./SpoolEditor.vue) 的材料备注、颜色、压力提前参数和重量估算保存在当前浏览器。估算依赖打印进度和有效的料卷记录，不替代称重。设备可保存的挤出和舱室温度另按宏能力处理。
- [喷头配置](./NozzleConfiguration.vue) 仅在匹配的 UP300、UP600 模板、配置和命令齐备时开放。更换会备份 `printer.cfg`、写入设备配置并重启。仅在设备旁按实物确认后使用。
- [双喷头 XYZ](./XyzPage.vue) 包含相机、点动、参考位置、自动测量、扫描、偏移和报告。需要匹配的双喷头配置、运动范围和固件命令。读取报告与提交新偏移分开。
- [校准模型](./CalibrationPrint.vue) 从打印文件根目录或 `History` 选择相应机型的原厂文件。确认打印前检查文件身份、字节数、内容摘要、喷嘴和耗材直径、运动范围及所需命令。没有匹配文件或机型不明确时给出提示。网页包不包含 G-code。

## 维护工具

与 ScreenQML 的 `MaintTools.qml` 一致，入口在 **维护 → 校准 → 检测**。三个子页沿用同一个返回入口。
设备是否具备相关传感器或宏，由对象列表、配置及可用命令决定。

| 子页 | 行为和数据来源 |
| --- | --- |
| 传感器状态 | 门与限位、温度与探针、送料器三组读数。限位用 `printer.query_endstops.status` 读取。可点击读数查看详情。只有设备具备 HX714 和 `TARE_WAIT`、空闲且操作人确认后才执行清零。 |
| 智能检测 | 安全检查与打印前设置从 `save_variables.variables` 读取。切换开关即提交，关闭预清洁、启用基准网格前另行确认。开启网格差值检查时从 0.2、0.3、0.4、0.5 mm 中选择。只支持预定义的设置和命令。 |
| 设备详情 | 显示连接、最近 10 条 G-code 错误、任务、设备、探针和送料器数据。刷新只请求打印机与服务器信息。 |

- 设置写入后回读设备值。开启基准网格后检查 `config/bed_matrix.json` 是否有 30、60、90 °C 的有效基准。
  读不到文件或缺基准时给出提示，网页不会自动加热、采样或补写。
- 独立面板快速切换工具页时，仅复用同一连接上已访问且仍在订阅的字段。停留 550 毫秒后收缩到当前页，
  回到菜单后同样等待 550 毫秒再释放。没有独立门开关时，限位页复用共享字段。停留 320 毫秒后读取一次限位，
  手动刷新、切页和离开都会取消待发送的自动读取。
- 详情页只在接近探针和送料统计区域时申请这些字段。离开视口后停止显示更新，
  离开检测时释放子页、观察器和未完成的确认。普通浏览器仍保留 Fluidd 完整订阅。
- 传感器与报告字段见 [toolSensors.ts](./toolSensors.ts)，操作条件及命令见 [toolSettings.ts](./toolSettings.ts)，
  订阅选择及延迟释放见 [panelFeed.ts](./panelFeed.ts)。

## 设置

[设置页](./SettingsPage.vue) 从 Tiertime 底部或侧边的「设置」进入，首次点击才加载。
沿用 ScreenQML 的 `PageSettings.ui.qml`、`components/SettingsDashboard.qml`、
`SettingInfo.qml`、`SettingLog.qml` 和 `SettingUpdate.qml` 的结构。
Fluidd 的原有 `#/settings` 保持独立。触屏与电脑提供通用、信息、日志和更新，手机以连接页替换更新。

| 操作 | 数据来源与生效范围 |
| --- | --- |
| 名称、语言 | 名称使用 Fluidd 实例名，序列号从设备配置读取。改名和语言调用 Fluidd 的设置接口。设置页的主要文案取自 ScreenQML 的 14 种翻译，附加的网页提示使用中文或英文。 |
| 配色 | 四套 Tiertime 配色在当前浏览器按设备保存。未选时保持经典深色。与原版 Fluidd 仪表盘、原生 ScreenQML 的主题相互独立。 |
| 摄像头 | 仅在设备提供 Crowsnest 服务时允许启停。确认后调用 Moonraker 的服务接口，读取服务状态验证结果。关闭服务会影响其他客户端。 |
| 定时截图 | 使用同源相机快照，在预览可见时刷新。选择间隔和时长后需确认才开始，在当前面板内跨页继续。照片存入 `gcodes/screenshots` 下的独立任务目录。结束、断连、关闭或刷新面板都会停止。浏览器休眠或后台节流可能跳帧。 |
| 诊断报告、在线更新检查、重置初始向导 | 明确确认后才修改 `config/screen.conf` 的指定项，供 ScreenQML 下次启动读取。重置向导同时将原生语言恢复为英语。网页自身不会启动原生上报或更新服务。 |
| 设备与存储 | 型号、版本及尺寸取自 `VAR_MODEL`，缺少尺寸时尝试使用运动范围。清理前重读清单，仅处理相应目录第一层的可写打印文件、可写的指定归档日志。保留子目录、活动日志、配置文件和 Moonraker 历史库。重启屏幕重新加载当前网页，系统重启另需确认。 |
| 信息 | 展开时读取打印机、任务、Webhooks 及服务信息。原生上报服务未提供状态时给出说明，上报日志从 `ScreenQML.log` 筛选。 |
| 日志 | 点选后读取 Klipper、Moonraker 或 ScreenQML 日志末尾，预览做有限脱敏。导出完整日志前需确认，文件可能包含隐私信息。没有可写 U 盘根目录时，普通浏览器可选择本地下载。 |
| 更新 | 网络检查依赖 Moonraker 的 `update_manager`。U 盘扫描需要已挂载且由 Moonraker 注册的独立 USB 根目录。原生 `.tt` 包仍经 ScreenQML 验证和安装，无对应接口时显示说明。 |

`screen.conf` 可能含私密字段。只保留 [settingsProfile.ts](./settingsProfile.ts) 允许的显示数据，
不要记录原文、请求体或完整响应。用户确认后重新读取文件，核对设备与相关配置，再提交并回读。
Moonraker 的文件上传没有原子比较并替换保证，避免原生程序和网页同时编辑该文件。
连接中断、更换设备或打印状态变化时，重新检查操作条件。新任务和温度告警会使已打开的设置页退回主页。

## 网络

[网络页](./NetworkPage.vue) 对照 ScreenQML 的 `NetworkDashboard.qml`、`LandscapeNetworkView.qml` 和触屏键盘。
从底部或侧边的「网络」进入。独立竖屏保持 600 × 936 的内容区域和 88 像素导航栏，右下角始终保留急停。
电脑和手机沿用 Fluidd 布局，按面板的实际尺寸在横版和竖版之间切换。

| 页面 | 查看和操作 |
| --- | --- |
| WiFi | 读取链路、IP、网关、DNS、MAC 和 NetworkManager 已缓存的接入点。触屏手动刷新网络时才发起扫描，切换网络、热点和无线开关前再次确认。 |
| 有线网络 | 按设备实际网卡选择接口。支持 DHCP、静态 IPv4 和设备已提供的 USBLink 地址预置。未插网线时将已保存的配置和当前实际地址分开显示。 |
| 远程 | 按配置显示 FRP 和 Cloudflare 状态及已启用的访问二维码。隧道启停仍由 ScreenQML 处理，可信局域网只读。仅通过本机身份检查的触屏读取账户，可在确认后添加或删除账户。 |

- [可选服务](../../../tiertime/network/README.md)通过 Moonraker 扩展提供只读信息。没有服务时只显示可获取的网卡信息。
  本机写操作还须验证触屏进程、网络地址和授权。电脑和手机只读，切换为竖屏网址不会获得修改权限。
- 通过局域网地址启动的触屏禁止改动承载界面的网卡。设备也可用 `http://127.0.0.1/tiertime-portrait.html` 启动专用触屏。
  回环入口固定使用本机 Nginx 的 `/websocket`，忽略已保存的局域网实例。页面可见时即使系统报告离线也继续退避重连。
  本机入口须预先配置可用的 Moonraker 身份验证。安装网页和网络助手不会自动更改系统信任列表或端口。
- 切页时丢弃草稿、口令和授权。新任务与温度告警优先，提交前由服务再次核对打印和加热状态。
  服务安装、权限与回滚条件见[部署说明](../../../tiertime/network/README.md#部署和回退)，性能记录见[网络页实测](./PERFORMANCE.md#网络页实测)。

## 验证

从 Fluidd 根目录执行以下命令。

```sh
pnpm exec vitest run src/views/tiertime
pnpm run type-check
pnpm exec oxlint --deny-warnings src/views/tiertime
pnpm exec eslint src/views/tiertime --max-warnings 0
pnpm run build
```

界面回归时，用模拟设备检查待机、打印、暂停、取消确认、温度异常和断连。分别检查单喷头六区热床、
双喷头、没有供料器或灯光的配置，以及手机竖屏下的急停按钮位置。
