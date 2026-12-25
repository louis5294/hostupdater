<div align="center">

# Host Updater for OpenWrt

**Manage multiple hosts subscriptions, manual entries, scheduled updates, backups, and logs in one native OpenWrt 25.12 LuCI page.**

[![OpenWrt 25.12](https://img.shields.io/badge/OpenWrt-25.12-00B5E2?logo=openwrt&logoColor=white)](https://openwrt.org/)
[![Version 1.2.0-r7](https://img.shields.io/badge/version-1.2.0--r7-2563EB)](CHANGELOG.md)
[![License MIT](https://img.shields.io/badge/license-MIT-16A34A)](LICENSE)

[中文](README.md) · [Features](#features) · [Install](#install) · [Usage](#usage) · [Validation](#validation-and-limitations)

<img src="docs/images/desktop-light.png" width="760" alt="Host Updater light desktop interface">

</div>

## What it is

**Host Updater** is a hosts manager for **OpenWrt 25.12**. It combines entries from enabled remote subscription sources and manual entries, validates and deduplicates them, and writes the result to `/etc/hosts`. A native LuCI JavaScript view provides one-click source updates, scheduled refresh, backup/restore, a view of the active hosts file, and recent log entries.

This is a community adaptation of **Gxxkx's Host Updater 1.0.0 (MIT)** for OpenWrt 25.12. It is **not an official OpenWrt package**. The current APK is built locally, is architecture-independent (`noarch`), and is not published in an official package feed.

## Features

- **Multiple sources** — save IPv4 or IPv6 hosts URLs, enable, disable, update, or remove them individually, or update every enabled source at once.
- **Manual entries** — add or remove a single `IP hostname` pair. Valid changes are merged and written locally **immediately**, without fetching any subscription.
- **Deterministic precedence** — on a hostname collision, the first valid record wins in this order: **original hosts → manual entries → enabled sources in saved order**.
- **Scheduled updates** — optional, every 1–24 hours via a marked, managed block in `/etc/crontabs/root`. Applied by LuCI's native **Save & Apply**.
- **Failure protection** — a failed or empty result never wipes the working hosts file. Updates use locking, temporary files, and atomic replacement.
- **Backup and restore** — preserve `hosts.original` on first install, snapshot the current hosts at any time, or restore the original backup.
- **Logs in the UI** — the latest 300 entries are shown newest-first; logs can be refreshed or cleared. Stored at `/var/log/hostupdater.log` on tmpfs.
- **Native, responsive UI** — light/dark themes, two columns on desktop and one on mobile, with LuCI's native Save & Apply / Save / Reset controls.
- **Full package lifecycle** — install enables scheduling integration; uninstall removes the managed cron block and configuration and attempts to restore `/etc/hosts` from the original backup.

Host Updater only manages the local `/etc/hosts` file. It is not a DNS proxy, ad blocker, or subscription hosting service. Third-party feeds may change or become unavailable.

## Preview

<img src="docs/images/desktop-light.png" width="880" alt="Desktop light view with automatic update, backup, subscriptions, current hosts, manual hosts, and logs">

<details>
<summary><b>Mobile views and the r7 real-browser check</b></summary>
<br>
<p>
<img src="docs/images/mobile-light.png" width="270" alt="Light mobile interface">
<img src="docs/images/mobile-dark.png" width="270" alt="Dark mobile interface">
</p>
<img src="docs/images/r7-responsive-check.png" width="880" alt="r7 real Chromium screenshot with a mock API">
</details>

> The first three images are from the **1.2.0-r4 visual baseline**. r7 keeps that design and fixes label association and equal-height cards. The last image is an r7 check in real Chromium against a mock API with fixture data, not a screenshot from a production router.

## Requirements and current release

| Item | Value |
| --- | --- |
| Version | **1.2.0-r7** (`PKG_RELEASE=7`) |
| Target | OpenWrt **25.12.x** with native LuCI (`luci-base`, JavaScript view); not for 24.10 or older Lua CBI |
| Package | `.apk`, `PKGARCH:=all` |
| Runtime dependencies | `curl`, `ca-bundle`, `luci-base` |
| Build / validation | OpenWrt 25.12.7 x86-64 SDK; historical real-VM checks on QEMU x86-64 generic/ext4 |
| License | [MIT](LICENSE) |
| Artifact | [`dist/hostupdater-1.2.0-r7.apk`](dist/hostupdater-1.2.0-r7.apk) · [`SHA-256`](dist/hostupdater-1.2.0-r7.apk.sha256) |

## Install

### From the release APK

The APK is built from this source with the OpenWrt SDK, **not signed with OpenWrt's official signing key**. Use `--allow-untrusted` only for this specific local package after verifying its checksum. Do not disable APK signature verification globally.

```sh
scp dist/hostupdater-1.2.0-r7.apk root@192.168.1.1:/tmp/
ssh root@192.168.1.1

# On the router:
sha256sum /tmp/hostupdater-1.2.0-r7.apk
# Expected: 1ced7bffc473270455ec870e42a193a56a31e4dae533fb8d2f1703f8aa199f31
apk add --allow-untrusted /tmp/hostupdater-1.2.0-r7.apk
```

On Windows, verify a downloaded APK with:

```powershell
(Get-FileHash -Algorithm SHA256 .\hostupdater-1.2.0-r7.apk).Hash.ToLower()
```

If the router is offline, pre-install `curl`, `ca-bundle`, and `luci-base`. Refresh LuCI (and sign in again or reload `rpcd` if needed), then open **Services → Host Updater**. If a signed feed is offered by the maintainers later, install it with `apk add hostupdater`.

### Build from source

Use an **OpenWrt 25.12 SDK** matching your target. This release was built with the 25.12.7 x86-64 SDK:

```sh
mkdir -p package/hostupdater
cp -a /path/to/hostupdater-openwrt/{Makefile,files,LICENSE} package/hostupdater/
make defconfig
make package/hostupdater/compile V=s
find bin -name 'hostupdater-*.apk'
```

Copy the resulting `hostupdater-1.2.0-r7.apk` to the router and install it. Rebuilding changed sources produces a different package hash.

## Usage

1. **Add and update subscriptions.** Enter a name and an `http(s)` URL, add the source, and save. A new source starts enabled, but saving does not download it. Click **Update this source** or **Update all** to fetch. A full update uses only enabled sources; updating a single named source also fetches that target when disabled, and updates the other enabled sources as well.
2. **Add manual hosts.** One IP and one hostname per entry. Valid manual changes are merged and written locally right away without any network fetch. Names are stored lowercase and cannot duplicate the original hosts or another manual entry. IPv6 input is normalized and strictly validated.
3. **Enable automatic updates.** Turn on the switch, choose an interval from 1 to 24 hours, and click **Save & Apply**. This manages a marked crontab block running `/usr/bin/hostupdater update`. Saving alone does not apply the schedule. Disabling automatic updates removes the managed task but keeps subscription records.
4. **Back up, restore, or uninstall.** Backup snapshots the current hosts. Restore writes back `hosts.original` without disabling automatic updates or removing subscriptions; the snapshot is cleared until the next successful update. `apk del hostupdater` stops and disables the service, removes managed files, and attempts to restore the original hosts. Export anything you want to keep first.

### Merge rules

The priority is **original hosts → manual hosts → enabled subscriptions in `sources.conf` order**. Hostname comparison is case-insensitive, the first valid record wins, and aliases on one line are kept from left to right. Disabled sources do not participate. A source that fails, returns an empty response, or yields no usable records does not replace the working file; when no enabled source can provide a usable update, the old hosts file is retained.

If a subscription later supplies a hostname overridden manually, the manual record wins until that source is updated successfully again. Deleting that manual override lets the original manual record return on the next successful source update. Failed automatic or manual source updates do not erase manual records.

### Validation

- Source names start with an ASCII letter or digit and contain only letters, digits, `.`, `_`, and `-` (no consecutive `..`), up to 64 characters.
- Source URLs must use `http://` or `https://` and contain no whitespace or `|`.
- Manual hostnames use letters, digits, `.`, `_`, and `-`, are stored lowercase, and have labels of at most 63 characters and total length at most 253.
- Source records and manual input are parsed and validated; rejected operations report a reason in the UI or log.

## Files

| Router path | Purpose |
| --- | --- |
| `/etc/config/hostupdater` | UCI options `main.enabled` and `main.interval`; conffile |
| `/etc/hostupdater/sources.conf` | `name|url|enabled` source records; conffile, ships with three **disabled** examples |
| `/etc/hostupdater/manual.hosts` | Manual `IP hostname` entries; conffile |
| `/etc/hostupdater/backup/hosts.original` | Original hosts preserved on first install |
| `/etc/hostupdater/backup/hosts.backup` | Snapshot of current hosts created by backup |
| `/etc/hosts` (possibly linked to `/tmp/hosts`) | Active system hosts file |
| `/var/log/hostupdater.log` | Up to the latest 300 log entries in tmpfs; cleared by reboot |
| `/etc/crontabs/root` | Contains only the marked hostupdater-managed auto-update job |

The default feeds (`tinsfox`, `tmdb_ipv4`, `tmdb_ipv6`) are examples, disabled initially, and are not downloaded during installation. Enable them only if you trust them, or replace them with your own sources.

## CLI

Run as `root` on the router:

| Command | Purpose |
| --- | --- |
| `hostupdater status` | Show enabled state, interval, backup, cron, and related status |
| `hostupdater show-hosts` / `show-log` | Show active hosts / runtime log |
| `hostupdater update` | Update all enabled sources and rebuild hosts |
| `hostupdater update-source <name>` | Update one named source (a disabled target is still fetched; other enabled sources are updated too) |
| `hostupdater source-add <name> <url>` | Add a source (no immediate fetch) |
| `hostupdater source-toggle <name>` / `source-remove <name>` | Enable/disable or remove a source |
| `hostupdater host-list` | List manual hosts |
| `hostupdater host-add <ip> <hostname>` / `host-remove <hostname>` | Add or remove a manual entry |
| `hostupdater backup` / `restore` | Snapshot current hosts / restore the original |
| `hostupdater clear-log` / `help` | Clear the log / show built-in help |

Automatic updates are scheduled with cron; there is **no resident daemon**. `hostupdater status`, `crontab -l`, and `pgrep -a crond` are the useful checks, not the init-script `running` return code.

## Validation and limitations

See [docs/VERIFICATION.md](docs/VERIFICATION.md) for scope, commands, and evidence for each stage.

- **r7 build:** compiled with the OpenWrt 25.12.7 x86-64 SDK; the APK passed `apk verify` and `apk extract`, and embedded JS/backend hashes match the repository sources.
- **r7 frontend:** real headless Chromium checked label association, single-toggle labels, desktop card height synchronization, resizing, and absence of mobile horizontal overflow against a mock API. jsdom regression tests cover the repaired behavior and native save rerenders.
- **Scope of r7:** it was **not reinstalled on a real router** and the backend was not re-exercised on a real device in that round. Earlier rounds (r1–r5) performed real OpenWrt 25.12.7 QEMU VM installation, upgrade, LuCI, update, cron, and uninstall checks; see the changelog and verification record for which round covered what.
- **Not included:** OpenWrt 24.10 or older, Lua CBI, opkg packages, translations, subscription signature verification, untested hardware architectures, or an officially signed hosted feed.
- **Known limitations:** logs are lost on reboot; default third-party GitHub endpoints vary with network conditions; configuration and backups may contain local network details, so redact them before posting support requests.

## Development and testing

The regression suite runs offline in Node.js with jsdom (Node.js 20+; r7 was checked with Node.js 24.22.3):

```sh
cd tests
npm install --no-audit --no-fund
npm test
```

Additional static checks:

```sh
node --check files/www/luci-static/resources/view/hostupdater.js
sh -n files/usr/bin/hostupdater
sh -n files/etc/init.d/hostupdater
```

CI runs the same checks on GitHub Actions; see [`.github/workflows/ci.yml`](.github/workflows/ci.yml). jsdom tests do not substitute for installing the package on a router. When reporting an issue, include the OpenWrt version, `hostupdater status`, and redacted logs. Pull requests changing backend or install scripts should state the SDK/architecture used, real-router validation performed, and update package metadata/checksums where needed.

## Changelog, publishing, and license

- [CHANGELOG.md](CHANGELOG.md) · [v1.2.0-r7 release notes](docs/releases/v1.2.0-r7.md)
- [Repository publishing guide (Chinese)](docs/PUBLISHING.md)
- MIT License, Copyright (c) 2025 Gxxkx. This adaptation is distributed under the same license; keep the copyright notice and full license text with redistributions.

<div align="center">

**If Host Updater helps you manage your router's hosts, consider leaving a ⭐ on GitHub.**

</div>
