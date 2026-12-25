# 验证记录与证据边界

本文记录 Host Updater for OpenWrt 25.12 各轮实际做过的检查，避免把历史结果误当成当前版本的验证范围。当前公开版本为 **1.2.0-r7**，对应 `dist/hostupdater-1.2.0-r7.apk`。

## 当前发布件

| 项目 | 值 |
| --- | --- |
| 包名 | `hostupdater-1.2.0-r7.apk` |
| 大小 | 29,469 字节 |
| 包架构 / 版本 | `PKGARCH:=all`；`PKG_VERSION:=1.2.0`，`PKG_RELEASE:=7` |
| APK SHA-256 | `1ced7bffc473270455ec870e42a193a56a31e4dae533fb8d2f1703f8aa199f31` |
| 前端视图 SHA-256 | `01c692e04fa5d9e2a8ceb3eccda94bb68156cb1c0c293fd9c53eefff628e50ee` |
| 后端脚本 SHA-256 | `fac5ebb868328080d06701a9017323ca90c15d1d83c41339a59be1518e771d10` |
| init 脚本 SHA-256 | `7c177cbe63c346a56544f279e4ff5c43932b25484857d90b91112a9143f24cab` |

核对命令：

```sh
sha256sum dist/hostupdater-1.2.0-r7.apk
sha256sum files/www/luci-static/resources/view/hostupdater.js
sha256sum files/usr/bin/hostupdater
sha256sum files/etc/init.d/hostupdater
```

前端、后端与 init 的校验值来自本仓库当前源码；APK 校验值与发布目录的 `.apk.sha256` 一致。`files/`、`Makefile`、`LICENSE` 与 r7 归档逐文件一致。

## r7 本轮检查

### 1. 构建与包内容

- 在 OpenWrt **25.12.7 x86-64 SDK** 环境中执行 `make package/hostupdater/compile V=s`，构建成功。
- 构建产物、虚拟机传输文件和交付 APK 的大小与 SHA-256 一致。
- 在构建环境对 r7 APK 执行 `apk verify` 返回成功，`apk extract` 可正常解包。
- 解包后的前端与后端脚本哈希与仓库当前源码一致（见上表）。
- 构建环境提供的是未接入官方签名密钥的本地包，不是官方仓库签名验证。

### 2. 离线自动化回归（在发布仓库内重新运行）

环境：Node.js **v24.22.3**、jsdom **26.1.0**。项目提供的标准命令（同时也是 CI 执行的命令）：

```sh
cd tests
npm install --no-audit --no-fund
npm test
```

本轮整理在开发环境安装 `jsdom@26.1.0` 后，直接以 Node.js 运行了 `tests/test-r6-native-rerender.cjs` 与 `tests/test-r7.cjs`，两份脚本均返回 `PASS`；输出摘要如下。

`tests/test-r6-native-rerender.cjs`（原生保存重绘回归）结果摘要：

```json
{"result":"PASS","nativeRendersObserved":3,"nativeSavesObserved":2,"heroReused":true,"backupReused":true,"newAutoSectionAfterEveryNativeRender":true,"finalChildOrder":["hu-hero","hostupdater-toprow","hostupdater-page"],"cardCountsAfterSecondSave":{"hero":1,"auto":1,"backup":1,"sources":1,"hosts":1,"manual":1,"log":1}}
```

`tests/test-r7.cjs`（标签关联与等高逻辑回归）结果摘要：

```json
{"result":"PASS","labelForRepaired":true,"oneClickOneToggle":true,"labelRepairedAgainAfterSave":true,"heightChecks":["480 -> 480px","737.5 -> 737.5px","300 -> 400px floor","mobile -> natural","desktop -> 400px","grow -> 560px","after save -> 620px","shrink -> 430px"]}
```

这些是 jsdom 模拟的 DOM 与布局回调，证明相关逻辑与回归行为通过；不等同于浏览器渲染或真实设备测试。

### 3. 静态检查

- `node --check files/www/luci-static/resources/view/hostupdater.js`：通过。
- `sh -n files/usr/bin/hostupdater`：通过。
- `sh -n files/etc/init.d/hostupdater`：通过。
- 菜单描述 JSON、rpcd ACL JSON、测试 `package.json` 解析：通过。
- `dist/hostupdater-1.2.0-r7.apk` 的 SHA-256 与 `.apk.sha256` 匹配。
- `files/`、`Makefile`、`LICENSE` 与 r7 开发目录和 r7 归档一致，没有为公开仓库改动产品源码。

### 4. 真实浏览器检查（r7 开发阶段）

在真实无头 Chromium（Edge 内核 `Edg/159.0.0.0`，视口 1440×1000）中，用 mock API 提供 LuCI 页面和测试数据，验证：

- 初始渲染后标签 `for` 关联到真实 checkbox；连续点击标签两次，开关只切换两次（`false → true → false`）。
- 两次原生 `renderContents` 重绘后关联仍被修复。
- 36 条手动记录时桌面左右两卡底部差小于 1 px，左卡内容可滚动；继续增加记录仍等高，减少后恢复；窄屏无横向溢出或裁切。
- 原生保存按钮保持原生外观。

测试数据是 `example.com` 等夹具，不是生产数据；mock API 不代替真实 rpcd。仓库的 `docs/images/r7-responsive-check.png` 是该轮浏览器抓图。

**r7 未执行真实路由器安装、真实 rpcd 后端调用、卸载或真实整点自动更新测试。**

## 历史阶段（r1–r6）

下面记录的是相应轮次当时实际做过的验证，不能直接视为 r7 的验证。

| 轮次 | 变更重点 | 当时实际执行的验证 |
| --- | --- | --- |
| r1 | 初版 OpenWrt 25.12 适配：原生 LuCI JavaScript、APK 打包、多源、手动 hosts、备份还原、自动更新 | 在真实 OpenWrt 25.12.7 x86-64 generic/ext4 **QEMU 虚拟机**中安装：默认状态、CLI、合并优先级、失败保留、空结果不抹除现有 hosts、托管 cron 任务生成与 `crond` 启动、真实已认证 rpcd 读写、卸载恢复。未等待真实整点触发。 |
| r2 | 虚拟机验证期间的内部修复迭代 | 作为 r2→r3 升级基线；逐项内部记录未单独保留。 |
| r3 | 自动更新持久化修复、前端布局与日志按钮 | 真实 QEMU 虚拟机由 r2 升级到 r3；以真实已登录的无头 Edge 操作实际 LuCI，检查保存持久化、间隔、非法输入、日志刷新与删除、桌面/移动布局。 |
| r4 | 卡片化视觉、概览、深浅色、移动端与底栏美化 | SDK 编译；真实 QEMU 虚拟机由 r3 升级到 r4，配置、备份、hosts、crontab 保持不变；仅前端资源改动。 |
| r5 | 手动 hosts 增删立即本地生效；恢复自动更新原生保存；撤掉自定义底栏样式 | 真实 QEMU 虚拟机由 r4 升级到 r5；通过 HTTP 服务访问记录确认手动增删阶段无订阅源请求。 |
| r6 | 每次原生重绘后重新挂载卡片，保留原生保存与重置 | SDK 编译通过；以 jsdom 模拟原生保存重绘，确认页头、各卡片与日志区域重绘后各保留一份。该轮未重新在真实路由器安装。 |

历史阶段验证的是当时的构建件，不应据此声称 r7 已经过同等的真实设备端到端测试。当前 r7 的完整支持组合以 OpenWrt 25.12.7 x86-64 SDK 构建、jsdom 与真实 Chromium mock 检查为准。

## 已知边界与未覆盖项

- 没有在真实的物理路由器或其他硬件架构上安装 r7；其他架构请使用对应 SDK 自行构建并验证。
- 没有覆盖 OpenWrt 24.10 及更早版本；它们是 opkg/Lua CBI 时代，不在本包支持范围。
- 没有等待真实整点触发自动更新；已验证的是托管 cron 任务和启动脚本的生成，以及手动触发 `hostupdater update` 的更新链路。
- `/etc/init.d/hostupdater running` 不是可靠的状态查询：本项目按需执行而非常驻守护进程。请使用 `hostupdater status`、`crontab -l` 与 `crond` 进程状态。
- 没有订阅源内容签名校验；只依赖 HTTPS 传输安全与格式校验。第三方源的内容和可用性由源提供方决定。
- 截图 `desktop-light.png`、`mobile-light.png`、`mobile-dark.png` 取自 r4 视觉基线；r7 的浏览器检查截图是夹具数据。
- 发布仓库不含开发工作区的 `.work/` 构建缓存、浏览器配置、测试夹具状态或虚拟机磁盘。
