# GitHub 发布指南

本文是维护者清单。仓库已经整理为可直接初始化的独立项目：没有 `.git`、没有远端，也没有把本机路径或构建缓存带入源码。**整理动作不等于已经发布**；下面的推送、创建 Release 与开启 Actions 需要维护者在自己的 GitHub 账号下完成。

## 1. 发布前确认

- [ ] 决定仓库名（本指南以 `hostupdater-openwrt` 为例）和可见性（首次公开前可先建私有仓库检查页面）。
- [ ] 阅读 [LICENSE](../LICENSE) 与 [README](../README.md)。MIT 许可证保留了原始版权 `Copyright (c) 2025 Gxxkx`；不得删除许可证或把改编成果声称为原作者官方发布。
- [ ] 若仓库将从个人账号长期维护，可在 README 或 `Makefile` 的 `PKG_MAINTAINER` 中补充自己的维护者信息；不要改 `files/` 源码，否则需重新构建 APK 并更新校验值。
- [ ] 浏览单独提供的《GitHub 发布文案》（不随公开仓库提交）中可复制的描述、Release 文案与公告；把 `<你的 GitHub 用户名>` 等占位符替换掉。仓库的 [Release 说明](releases/v1.2.0-r7.md) 也足以直接发布。
- [ ] 检查所有链接。仓库内文档、截图与 APK 均使用相对路径，不依赖特定 GitHub 用户名。

## 2. 创建本地 Git 仓库并提交

在仓库根目录（也就是本文件所在目录的上两级）执行。先配置一次提交身份，替换为你的名字和邮箱：

```sh
git config user.name "你的 GitHub 显示名"
git config user.email "你的 GitHub 提交邮箱"

git init -b main
git status --short
git add .
git commit -m "feat: Host Updater 1.2.0-r7 for OpenWrt 25.12"
```

`.gitignore` 已忽略测试依赖 `node_modules/`、日志、编辑器文件与本地构建目录。**不要**把 `tests/node_modules/`、`tests/pnpm-lock.yaml`（若本地试装产生）或任何私有备份加入提交。提交前 `git status --short` 中应没有缓存、凭据或无关本地文件。

建议在 GitHub 网页新建一个**空仓库**：不勾选 Add README、Add .gitignore、Choose a license，避免首次推送冲突。然后关联远端并推送：

```sh
git remote add origin https://github.com/<你的 GitHub 用户名>/hostupdater-openwrt.git
git push -u origin main
```

如果使用 GitHub CLI，也可以在已经提交的仓库根目录执行：

```sh
gh repo create hostupdater-openwrt --public --source=. --remote=origin --push
```

仓库公开前，若想先确认页面，可在网页上创建为 Private，检查后再改成 Public。

## 3. 填写仓库资料

在仓库主页点击 **About → Edit repository details**：

**Description（中文）**

```text
OpenWrt 25.12 原生 LuCI 的多源 hosts 管理应用：订阅更新、手动记录、自动更新、备份还原与运行日志。
```

**English description**

```text
Multi-source hosts manager for OpenWrt 25.12 with native LuCI, scheduled updates, manual entries, backup/restore, and logs.
```

**Topics**（按相关性选择）

```text
openwrt openwrt-25-12 luci luci-app hosts hosts-manager openwrt-package networking
```

**Website** 留空即可。若以后有独立文档站再加入。社交预览可在 **Settings → General → Social preview** 上传 `docs/images/desktop-light.png`（编辑裁剪成 1280×640）。不要使用未包含的旧深色桌面截图。

在 **Settings → Features** 建议勾选 Issues；不打算接受讨论时不必启用 Discussions。CI 权限默认只读，`.github/workflows/ci.yml` 已显式设置 `contents: read`。

## 4. 确认 CI 通过

推送到 `main` 后，打开仓库的 **Actions**，选择 `CI` 工作流，确认 `Offline frontend checks` 通过。工作流会：

1. 在 Node.js 24 上安装锁定版本的 `jsdom@26.1.0`；
2. 运行两份 jsdom 回归测试；
3. 检查 JavaScript、Shell、菜单/ACL JSON 语法；
4. 核对提交的 r7 APK 与 `.apk.sha256` 一致。

如果 Actions 页面显示工作流等待开启，请在 **Settings → Actions → General** 允许该仓库的 Actions。CI 不构建 OpenWrt APK，也不做真实路由器测试；发布说明中应保持同样的验证边界。

## 5. 创建 Release 并上传 APK

推荐使用带 `v` 的 Git 标签 `v1.2.0-r7`。先确认 CI 通过，然后：

```sh
git tag -a v1.2.0-r7 -m "Host Updater 1.2.0-r7"
git push origin v1.2.0-r7
```

在 GitHub 仓库右侧 **Releases → Draft a new release**：

- **Choose a tag**：`v1.2.0-r7`（或在此新建该标签）；
- **Release title**：`v1.2.0-r7 — Host Updater for OpenWrt 25.12`；
- **Release notes**：粘贴 [docs/releases/v1.2.0-r7.md](releases/v1.2.0-r7.md) 的内容（标题可省略），或直接复制整理资料中的发布文案；
- **Attach binaries**：上传 `dist/hostupdater-1.2.0-r7.apk` 和 `dist/hostupdater-1.2.0-r7.apk.sha256`；
- 勾选 **Set as the latest release**（若这是当前最新稳定版本），先点 **Save draft** 预览，再 **Publish release**。

发布后下载一次 Release 附件核对：

```powershell
(Get-FileHash -Algorithm SHA256 .\hostupdater-1.2.0-r7.apk).Hash.ToLower()
# 1ced7bffc473270455ec870e42a193a56a31e4dae533fb8d2f1703f8aa199f31
```

```sh
sha256sum hostupdater-1.2.0-r7.apk
# 同上
```

GitHub 可能另外显示平台提供的 digest；以文件实算值为准。仓库 `dist/` 中保留同样文件，便于离线下载；二进制重复存储会增加少量体积，可接受。

## 6. 发布后检查

- [ ] 未登录状态打开仓库，确认 README 的中英文切换、桌面/移动截图与目录能正常显示。
- [ ] 点击 **Releases**，确认 r7 附件可下载、校验值正确、安装说明含“本地未签名包”提示。
- [ ] Actions 中 `CI` 为绿色，Release 对应提交与 `main` 一致。
- [ ] 检查 About 的描述与 topics 正确；许可证在页面侧栏显示 MIT（GitHub 的 License 检测通常识别根目录 `LICENSE`）。
- [ ] 若更新到 r8 或更高版本：修改 `Makefile` 的 `PKG_RELEASE`、变更日志、README 版本/校验值、APK 与 `.sha256`、CI 校验文件名，并重新做对应轮次验证；不要只改标签不改包。

## 可选：后续软件源或自动化

当前 Workflow 只运行测试。若以后加入签名密钥、托管 APK 源或自动发布流程，请把签名私钥只放在受保护的 GitHub Actions Secrets 中，不要提交到仓库。不要把未签名的本地包描述为 OpenWrt 官方签名包。

## 本仓库的边界提醒

- 不把 API 令牌、SSH 私钥、路由器密码、真实备份、订阅源中的私人信息提交到公开仓库。当前仓库未包含这些内容。
- 修改 `files/` 后必须重新构建 APK；`dist/` 不自动随源码变化更新。
- 发布说明不要声称 r7 已在真实路由器上安装；r7 的端到端边界见 [验证记录](VERIFICATION.md)。
