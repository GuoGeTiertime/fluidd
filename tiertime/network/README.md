# Tiertime 触屏网络服务

[Fluidd 网络页](../../src/views/tiertime/NetworkPage.vue)使用这个可选模块。服务只处理用户查看网络状态或操作网络的请求，不定时刷新，不订阅 Klipper 对象。服务未安装时，页面回退到 Moonraker 的网卡地址，缺失字段显示破折号。

## 权限边界

- 普通浏览器通过现有 Moonraker 会话访问 `tiertime-network` 扩展。扩展只允许 `status` 和 `remote` 两个只读方法。前者只取 NetworkManager 缓存，后者从 `screen.conf` 提取开关、已启用的公开地址及可信局域网显示值。仅在确认本机触屏身份后，网络页才通过 Moonraker 的账户接口读取账户列表。没有提供网络写入的外部 HTTP 端口。
- 网页入口使用设备当前 IPv4 地址或本机 127.0.0.1 的 HTTP 默认端口，Fluidd 可通过同一 IP 的网页代理或现有 7125 端口连接 Moonraker。设备触屏还需要访问 `127.0.0.1:17821/v1/network`。仅接受本机网卡 IPv4 或 127.0.0.1 对应的 HTTP 来源、指定 Host、JSON 及自定义请求头。服务核对实际 TCP 连接是否归属于 `fluidd-panel-cog.service` 的 Cog 网络进程，同时确认该进程正在通过同一地址连接 Fluidd 或 Moonraker。单次授权绑定地址、进程实例和配置版本，过期后需刷新。单靠客户端宽度、User-Agent 或竖屏参数不能取得写权限。
- 提交前重新检查设备空闲、打印状态、所有加热器目标、网卡和网络版本。局域网入口只允许修改另一张网卡。正在承载触屏的网卡会拒绝关闭 WiFi、换网、热点和 IP 变更，另一张网卡的固定地址也不能与承载网段重叠。激活新配置后再次核对两张网卡的地址和掩码，拒绝保存与触屏网段冲突的 DHCP 租约或热点地址。WiFi 扫描需要触屏明确发起并受间隔限制。当 Cog 的网页和数据连接已验证为本机回环时，无需第二张联网网卡。服务仍校验两张网卡的网段冲突，电脑和手机的网络页继续只读。
- 访问点密码只由触屏输入，经回环传输，在进程内构造 NetworkManager 的 D-Bus 参数。新配置从未保存的连接开始，成功后交由 NetworkManager 存储。保留先前的网络配置，出现错误时请求恢复 NetworkManager 检查点，超时由 NetworkManager 处理。无线开关涉及无线电本身，不能用作恢复触屏连接的手段。
- 安装网络助手不会修改 Moonraker 信任配置、现有监听端口、Nginx、Cog 启动地址或隧道。远程访问和可信局域网由 ScreenQML 管理。页面依据已启用服务的地址在本地生成二维码。账户创建和删除要求触屏确认，服务启用时不能删除最后一个账户。此限制适用于新增网络页和服务，不会重写 Fluidd 其他入口的既有权限。
- 任何已有本机程序、Web 内容和账户权限都应按设备本身的安全策略保护。本机服务不替代 Moonraker 身份验证和浏览器安全措施。

## 本机回环入口

`http://127.0.0.1/tiertime-portrait.html` 要求 Nginx 的同源代理和已授权的本机 Moonraker 会话。仅让网页可访问不足以读取状态。启用本机免认证前须评估转发头的来源、直接访问后端的客户端及本机其他进程的权限。不要将回环地址用作网卡静态 IP。回环模式下更改 Wi-Fi 仍可能中断其他设备的远程访问。

## 部署和回退

使用含本模块的 Tiertime Fluidd 安装包。设备更新器需要以 root 运行，服务本身以 `tier` 运行。兼容条件为 Linux、Python 3.9 以上、NetworkManager、libnm、GIO、systemd、Moonraker 扩展及其 Unix 套接字。触屏写入依赖独立 Cog 服务、可读进程信息和现有 NetworkManager 权限。不同型号使用系统返回的实际无线/以太网接口。若有多个同类型接口，优先使用有 IPv4 地址的接口。USBLink 使用设备提供的地址预置。

安装器验证辅助文件摘要后写入 `/opt/tiertime-network` 与 `/etc/systemd/system/tiertime-network.service`，保留已有非托管文件。只有在回环服务监听成功且完成扩展注册后才报告服务就绪。服务启动失败会回滚服务和网页。缺少可选运行条件时只更新网页。需要停用时可在设备执行 `sudo systemctl disable --now tiertime-network.service`。网页恢复使用升级时打印的备份路径。无需重启打印机或修改打印参数。

## 开发与验证

- 在 Linux 或 WSL 中进入本目录，运行 `python3 -B -m unittest test_network test_installer`，使用模拟数据和临时目录。测试不对真实网卡执行任何更改。
- 根据[开发规范](../../src/views/tiertime/PERFORMANCE.md)复测切页、输入、取消、断连和浏览器只读行为。实机验收仅验证只读数据、权限和界面。涉及断网、账户变动或修改设备状态的用例使用模拟环境。
