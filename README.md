<div align="center">

# Host Updater for OpenWrt

**在 OpenWrt 25.12 的原生 LuCI 里，把多个 hosts 订阅源、手动记录、自动更新和备份还原放进一个页面。**

[![OpenWrt 25.12](https://img.shields.io/badge/OpenWrt-25.12-00B5E2?logo=openwrt&logoColor=white)](https://openwrt.org/)
[![Version 1.2.0-r7](https://img.shields.io/badge/version-1.2.0--r7-2563EB)](CHANGELOG.md)
[![License MIT](https://img.shields.io/badge/license-MIT-16A34A)](LICENSE)
[![LuCI JavaScript](https://img.shields.io/badge/LuCI-JavaScript-0EA5E9)](files/www/luci-static/resources/view/hostupdater.js)

[功能](#功能) · [安装](#安装) · [快速上手](#快速上手) · [命令](#命令行参考) · [验证记录](#已验证与已知限制) · [English](README.en.md)

<img src="docs/images/desktop-light.png" width="760" alt="Host Updater 桌面浅色界面预览">

</div>

## 这是什么

**Host Updater** 是一个面向 **OpenWrt 25.12** 的 hosts 管理应用：它把多个远程订阅源与手动添加的 hosts 记录合并，经清洗、校验和去重后写入系统 `/etc/hosts`，并通过 LuCI 提供自动更新、备份还原、当前 hosts 查看和运行日志。

本项目是基于 **Gxxkx 的 Host Updater 1.0.0（MIT）** 的 OpenWrt 25.12 适配版本：前端重写为原生 LuCI JavaScript 视图，后端补齐多源更新、失败保护、手动 hosts 和原子写入。它不是 OpenWrt 官方组件；当前发布包是本地构建的 `noarch` APK，尚未接入官方软件源。

## 功能

| | 能力 | 说明 |
| --- | --- | --- |
| 🧩 | **多源订阅** | 保存多个 IPv4 / IPv6 hosts 源，可逐源启用、停用、单独更新、删除，也可一键更新全部已启用源。 |
| ✍️ | **手动 hosts** | 在页面添加或删除单条 `IP + 主机名`，校验通过后**立即在本地重新合并并写入**，不访问任何订阅源。 |
| 🥇 | **确定的优先级** | 主机名冲突时按 **原始 hosts → 手动 hosts → 已启用订阅源（按保存顺序）** 取值，首个有效记录优先。 |
| ⏱️ | **定时自动更新** | 可选开启，间隔 1–24 小时，由 `/etc/crontabs/root` 中带标记的托管任务执行；保存并应用后生效。 |
| 🛡️ | **失败保护** | 更新失败、没有有效记录或全部启用源失败时，不会用空结果覆盖现有 hosts；写入带锁、临时文件与原子替换。 |
| 🧷 | **备份与还原** | 首次安装保留 `hosts.original`；随时可备份当前 hosts，或还原到安装前备份。 |
| 📜 | **运行日志** | 页面查看最近 300 条日志，支持刷新和确认后删除；日志位于 `/var/log/hostupdater.log`。 |
| 🎨 | **原生、响应式界面** | 深色 / 浅色主题自适应，桌面双列、移动端单列；保留 LuCI 原生“保存并应用 / 保存 / 重置”操作条。 |
| ♻️ | **完整生命周期** | 安装后启用启动脚本与 cron 集成；卸载时停止自启动、移除托管定时任务和配置，并尝试从原始备份恢复 hosts。 |

> Host Updater 管理的是本机 `/etc/hosts`，**不是** DNS 代理、广告拦截器或订阅源托管服务。它不会绕过 DNS 缓存，也不保证第三方订阅内容实时可用。

## 界面预览

桌面浅色界面：

<img src="docs/images/desktop-light.png" width="880" alt="桌面浅色：自动更新、备份、订阅源、当前 hosts、手动 hosts 与日志">

<details>
<summary><b>移动端界面（浅色 / 深色）与 r7 真实浏览器检查截图</b></summary>
<br>
<p>
<img src="docs/images/mobile-light.png" width="270" alt="移动端浅色界面">
<img src="docs/images/mobile-dark.png" width="270" alt="移动端深色界面">
</p>

下面是 r7 在真实 Chromium 中通过测试用 mock API 渲染的桌面截图。它用于检查原生保存按钮与卡片等高布局，页面数据来自测试夹具，不是生产环境数据：

<img src="docs/images/r7-responsive-check.png" width="880" alt="r7 真实 Chromium mock API 响应式检查截图">

</details>

> 前三张预览取自 **1.2.0-r4 的视觉基线**，r7 沿用了这一设计，主要修复 label 关联和桌面卡片等高；它不是 r7 在真实路由器上的截图。最后一张是 r7 的浏览器检查截图。

## 版本与适用环境

| 项目 | 值 |
| --- | --- |
| 当前版本 | **1.2.0-r7**（OpenWrt `PKG_RELEASE=7`） |
| 适用系统 | OpenWrt **25.12.x**，使用原生 LuCI（`luci-base`、JavaScript 视图）；不面向 24.10 及更早的 Lua CBI |
| 包格式 | `.apk`，`PKGARCH:=all`（无架构相关二进制） |
| 运行时依赖 | `curl`、`ca-bundle`、`luci-base` |
| 构建验证 | OpenWrt 25.12.7 x86-64 SDK；QEMU x86-64 generic/ext4 虚拟机中的历史阶段验证 |
| 许可证 | [MIT](LICENSE) |
| 发布包 | [`dist/hostupdater-1.2.0-r7.apk`](dist/hostupdater-1.2.0-r7.apk) · [`SHA-256`](dist/hostupdater-1.2.0-r7.apk.sha256) |

## 安装

### 从发布包安装

发布页的 APK 由本项目源码使用 OpenWrt SDK 构建，**没有使用 OpenWrt 官方签名密钥**。`--allow-untrusted` 只应对你信任且已核对校验值的这一个本地包放行，不要为此全局关闭 APK 验签。

先把 APK 复制到路由器（示例地址请替换为自己的路由器）：

```sh
scp dist/hostupdater-1.2.0-r7.apk root@192.168.1.1:/tmp/
```

SSH 登录路由器后核对 SHA-256 并安装：

```sh
sha256sum /tmp/hostupdater-1.2.0-r7.apk
# 应得到：1ced7bffc473270455ec870e42a193a56a31e4dae533fb8d2f1703f8aa199f31

apk add --allow-untrusted /tmp/hostupdater-1.2.0-r7.apk
```

Windows 上下载发布包后，可先在 PowerShell 中核对：

```powershell
(Get-FileHash -Algorithm SHA256 .\hostupdater-1.2.0-r7.apk).Hash.ToLower()
```

如果路由器暂时没有网络或缺少依赖，请提前准备好 `curl`、`ca-bundle`、`luci-base`。安装完成后刷新 LuCI 页面（必要时重新登录或重启 `rpcd`），在 **服务 → Host Updater** 打开应用。若后续由维护者提供签名软件源，则可直接使用 `apk add hostupdater`，无需 `--allow-untrusted`。

### 从源码构建

需要与目标系统对应的 **OpenWrt 25.12 SDK**（本项目用 25.12.7 x86-64 SDK 验证）。在 SDK 根目录执行：

```sh
mkdir -p package/hostupdater
cp -a /path/to/hostupdater-openwrt/{Makefile,files,LICENSE} package/hostupdater/
make defconfig
make package/hostupdater/compile V=s
find bin -name 'hostupdater-*.apk'
```

具体产物架构目录由 SDK 决定。把生成的 `hostupdater-1.2.0-r7.apk` 复制到路由器后下载安装；重新打包前请重新核对下文的校验值说明，因为源码变动会产生新的哈希。

## 快速上手

### 1. 添加订阅并更新

在“订阅源”区域填写名称和完整 URL，点击“添加订阅源”，再按 LuCI 的保存流程保存。**新增订阅源默认启用，但保存不会自动下载**；请点击“更新此源”或“立即更新全部”。

“立即更新全部”只会使用已启用的源；针对单个源的“更新此源”也会尝试抓取目标源（即使它当前停用），并同时更新其他已启用源。只要至少一个参与更新的源成功并产生有效记录，就按下面的优先级重新生成 hosts；如果全部失败或都没有有效记录，保留旧 hosts 并记录错误。某个源里个别格式错误的行会被忽略，其余有效行仍可参与合并。

### 2. 添加手动 hosts

填写单个 IP 与单个主机名后点击“添加 host”。手动增删会立即在本地重新合并并写入 `/etc/hosts`，不会触发订阅下载，也不需要“保存并应用”。主机名统一保存为小写；与原始 hosts 或已有手动记录重名的记录会被拒绝，IPv6 会进行规范化和严格校验。

手动记录保存在 `/etc/hostupdater/manual.hosts`。如果之后订阅源也提供了同名主机名，需要等下一次该源更新成功，手动覆盖才会生效；删除覆盖手动记录后，原有手动记录会在下次成功更新时重新出现。自动更新或源更新失败不会覆盖或清除手动记录。

### 3. 开启自动更新

在“自动更新”区域打开开关并设置间隔（1–24 小时），然后点击 **Save & Apply（保存并应用）**。原生保存按钮会把配置写入 UCI，并让启动脚本重写 crontab 中的托管任务：

```cron
0 */<interval> * * * /usr/bin/hostupdater update
```

托管任务由 `# BEGIN hostupdater managed block` 与 `# END hostupdater managed block` 包围。只点“保存”不会立即应用调度设置；未保存的表单改动也可能在刷新页面后丢失。关闭自动更新会移除托管任务，但不会删除订阅源。

### 4. 备份、还原与卸载

- **备份当前 hosts**：把当前 `/etc/hosts` 快照保存到 `/etc/hostupdater/backup/hosts.backup`。
- **还原原始 hosts**：用首次安装时保留的 `hosts.original` 恢复系统 hosts。还原不会关闭自动更新或删除订阅记录；更新快照会被清空，直到下一次成功更新。
- **卸载**：`apk del hostupdater` 会停止自启动、移除托管定时任务，清理配置、日志与备份，并再次尝试从 `hosts.original` 恢复。**如需保留任何内容，请先自行导出。**

## 合并规则与可靠性

**取值顺序**

1. 原始 hosts（首次安装前的内容，保存在 `hosts.original`）；
2. 手动 hosts（`manual.hosts`，按界面中的顺序）；
3. 已启用的订阅源，按 `sources.conf` 中的保存顺序；停用源不参与。

同一主机名不区分大小写去重，先出现的有效记录胜出；同一行中用空白分隔的多个别名从左到右保留。更新不会直接编辑原始备份。

**失败保护**

- 每个源独立下载、解析和校验，HTTP 状态、空响应与非法内容都不会被当作有效 hosts。
- 一次更新只有收集到有效的成功结果才会重建并替换 `/etc/hosts`；全部失败时保持旧文件不变。
- 写入经过临时文件和原子替换，兼容 `/etc/hosts` 指向 `/tmp/hosts` 的 OpenWrt 布局；管理命令和网页入口共享锁，避免手动与自动更新互相踩踏。
- 坏行按行忽略，同源其余有效行仍可使用；整源没有任何有效记录则不算成功。

**校验与输入限制**

- 订阅源名称：字母或数字开头，只能包含字母、数字、`.`、`_`、`-`，不能包含连续的 `..`，最长 64 字符；URL 仅接受 `http://` 或 `https://`，不允许空白或 `|`。
- 手动主机名：字母、数字、`.`、`_`、`-`，保存为小写；每个标签不超过 63 字符、总长不超过 253 字符；不能与原始 hosts 或已有手动记录重名。
- 订阅内容与手动输入都会经过解析；被拒绝的请求会在界面或日志中说明原因。日志与备份位于路由器本地，不随代码上传。

> 订阅源的内容由第三方提供。此项目校验格式与更新行为，但不对订阅源的可用性、准确性或持续维护作保证；建议只启用自己信任的源，并保留原始备份。

## 文件与目录

### 路由器上的文件

| 路径 | 用途 |
| --- | --- |
| `/etc/config/hostupdater` | UCI 配置：`main.enabled`、`main.interval`；均在 conffiles 中 |
| `/etc/hostupdater/sources.conf` | 订阅源定义，格式 `名称|URL|启用状态`；默认包含三个**已禁用**的示例源 |
| `/etc/hostupdater/manual.hosts` | 手动 hosts，`IP 主机名` 每行一条 |
| `/etc/hostupdater/backup/hosts.original` | 首次安装保留的原始 hosts |
| `/etc/hostupdater/backup/hosts.backup` | 用户备份的当前 hosts 快照 |
| `/etc/hosts`（可能链接到 `/tmp/hosts`） | 系统实际生效的 hosts |
| `/var/log/hostupdater.log` | 运行日志（最多保留最近 300 条），位于 tmpfs，重启后清空 |
| `/etc/crontabs/root` | 托管自动更新任务的唯一写入位置，带起止标记 |

默认示例源为 `tinsfox`、`tmdb_ipv4` 和 `tmdb_ipv6`，初始均为停用状态；它们只是配置示例，不会在安装时自动抓取。可在界面中启用或替换为自己的源。

### 仓库结构

```text
hostupdater-openwrt/
├── .github/workflows/ci.yml      # 静态检查与 jsdom 回归
├── dist/                         # r7 APK 与 SHA-256
├── docs/                         # 截图、版本说明、验证与发布指南
├── files/                        # 随 APK 安装到路由器的文件
│   ├── etc/config/hostupdater
│   ├── etc/hostupdater/{manual.hosts,sources.conf}
│   ├── etc/init.d/hostupdater
│   ├── usr/bin/hostupdater
│   ├── usr/share/luci/menu.d/luci-hostupdater.json
│   ├── usr/share/rpcd/acl.d/luci-app-hostupdater.json
│   └── www/luci-static/resources/view/hostupdater.js
├── tests/                        # Node.js + jsdom 回归测试
├── CHANGELOG.md
├── LICENSE
├── Makefile                      # OpenWrt 包定义（由 SDK 使用）
└── README.md / README.en.md
```

## 命令行参考

在路由器上以 `root` 执行 `hostupdater <命令>`；以下为公开命令：

| 命令 | 作用 |
| --- | --- |
| `hostupdater status` | 查看启用状态、间隔、备份、cron 等概况 |
| `hostupdater show-hosts` | 查看当前系统 hosts |
| `hostupdater show-log` | 查看运行日志 |
| `hostupdater update` | 更新全部已启用的订阅源并重建 hosts |
| `hostupdater update-source <name>` | 更新指定订阅源（已停用的目标源也会尝试抓取，同时更新其他已启用源） |
| `hostupdater source-add <name> <url>` | 添加订阅源（默认启用；不立即下载） |
| `hostupdater source-toggle <name>` | 切换订阅源启用状态 |
| `hostupdater source-remove <name>` | 删除订阅源 |
| `hostupdater host-list` | 列出手动 hosts |
| `hostupdater host-add <ip> <hostname>` | 添加手动 hosts，并立即本地重建 |
| `hostupdater host-remove <hostname>` | 删除手动 hosts 记录 |
| `hostupdater backup` | 备份当前 hosts |
| `hostupdater restore` | 还原原始 hosts |
| `hostupdater clear-log` | 清空运行日志 |
| `hostupdater help` | 显示内置帮助 |

命令行示例：

```sh
hostupdater status
hostupdater source-add my-nodes https://example.com/hosts
hostupdater update-source my-nodes
hostupdater host-add 192.168.1.10 router.lan
hostupdater show-hosts
hostupdater backup
```

> 定时更新通过 crontab 调度，不在后台常驻守护进程。因此 `hostupdater status` 显示的 cron 状态、`crontab -l` 与系统 `crond` 状态才是判断自动更新的依据；不要依赖 `/etc/init.d/hostupdater running` 的返回值。

## 已验证与已知限制

当前发布件是 **1.2.0-r7**。验证分阶段进行，完整记录与边界见 [验证记录](docs/VERIFICATION.md)：

- **构建与包内容**：r7 由 OpenWrt 25.12.7 x86-64 SDK 成功编译，APK 可被 `apk verify`、`apk extract` 处理；包内 JS 与后端文件的 SHA-256 与仓库源码一致。
- **r7 前端修复**：真实 Chromium（无头模式）通过 mock LuCI API 验证标签 `for` 关联、点击切换一次、桌面两卡等高、内容伸缩与移动端无横向溢出；`tests/test-r7.cjs` 用 jsdom 固定回归行为。**r7 没有重新安装到真实路由器，也没有重跑后端真实设备回归。**
- **历史阶段**：r1–r5 曾分别在实际 OpenWrt 25.12.7 QEMU 虚拟机上验证安装、合并、失败保护、cron 持久化、原生保存和手动 hosts 零网络请求等；r6/r7 的前端修复以 SDK 编译与 jsdom/浏览器检查为准。每轮详情与证据边界见 CHANGELOG 和验证记录。
- **未包含**：OpenWrt 24.10 及更早版本、Lua CBI、opkg 包、多语言翻译、订阅签名验证、未实测的硬件架构、已经签名并托管到官方软件源。
- **已知限制**：日志位于 tmpfs，重启会丢失；第三方默认源直连 GitHub 原始内容可能受网络环境影响；备份与配置包含本机网络信息，请在求助前自行脱敏。

## 开发与测试

仓库的 `tests/` 是独立的 Node.js + jsdom 回归测试，不依赖路由器。需要 Node.js 20+（r7 验证使用 Node.js 24.22.3）：

```sh
cd tests
npm install --no-audit --no-fund
npm test
```

测试用 `jsdom` 模拟 LuCI 原生 CBI 的重绘和 DOM，不需要浏览器或真实 rpcd。GitHub Actions 会自动运行同样的检查，见 [`.github/workflows/ci.yml`](.github/workflows/ci.yml)。这些测试验证前端逻辑、挂载和回归，不等同于真实路由器安装测试。

静态检查可直接运行：

```sh
node --check files/www/luci-static/resources/view/hostupdater.js
sh -n files/usr/bin/hostupdater
sh -n files/etc/init.d/hostupdater
```

提交问题前，请附上 OpenWrt 版本、当前 `hostupdater status`、相关日志（先脱敏）以及是否能稳定复现。欢迎提交 Issue 或 Pull Request；改动后端或安装脚本时，请同步说明在哪个 SDK/架构上编译、是否在真实路由器上重新验证，并在需要时更新版本号和校验值。

## 更新记录、发布与许可

- 当前版本变更：[CHANGELOG.md](CHANGELOG.md) · [v1.2.0-r7 发布说明](docs/releases/v1.2.0-r7.md)
- 如何建立 GitHub 仓库、发布 Release 与核对校验值：[发布指南](docs/PUBLISHING.md)
- 原始 Host Updater 1.0.0 与 Copyright (c) 2025 Gxxkx 保留在 [LICENSE](LICENSE) 中；本项目按同一 MIT 许可证分发。发布仓库时应保留该版权声明与许可证全文。

<div align="center">

**如果这个适配版帮你管好了路由器上的 hosts，欢迎在 GitHub 点一个 ⭐。**

</div>
