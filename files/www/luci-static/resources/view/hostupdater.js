'use strict';
'require view';
'require form';
'require fs';

var CLI = '/usr/bin/hostupdater';
var HOSTS_FILE = '/etc/hosts';
var SOURCES_FILE = '/etc/hostupdater/sources.conf';
var BACKUP_FILE = '/etc/hostupdater/backup/hosts.original';
var BACKUP_COPY_FILE = '/etc/hostupdater/backup/hosts.backup';
var LOG_FILE = '/var/log/hostupdater.log';

// Outline icons used by the Host Updater cards. Keeping the small set inline
// avoids adding an icon font or a second asset to the package.
var ICONS = {
    server: '<rect width="20" height="8" x="2" y="2" rx="2"/><rect width="20" height="8" x="2" y="14" rx="2"/><path d="M6 6h.01"/><path d="M6 18h.01"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    archive: '<rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>',
    rss: '<path d="M4 11a9 9 0 0 1 9 9"/><path d="M4 4a16 16 0 0 1 16 16"/><circle cx="5" cy="19" r="1"/>',
    'file-code': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="m10 13-2 2 2 2"/><path d="m14 17 2-2-2-2"/>',
    'list-plus': '<path d="M11 12H3"/><path d="M16 6H3"/><path d="M16 18H3"/><path d="M18 9v6"/><path d="M21 12h-6"/>',
    terminal: '<path d="m4 17 6-6-6-6"/><path d="M12 19h8"/>',
    refresh: '<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/>'
};

function iconSpan(name) {
    var span = E('span', { 'class': 'hu-icon', 'aria-hidden': 'true' });
    span.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" focusable="false">' + (ICONS[name] || '') + '</svg>';
    return span;
}

function trim(value) {
    return String(value || '').replace(/^\s+|\s+$/g, '');
}

function parseSources(raw) {
    var sources = [];

    String(raw || '').split(/\r?\n/).forEach(function(line) {
        var text = trim(line);
        if (!text || text.charAt(0) === '#')
            return;

        var fields = text.split('|');
        var name = trim(fields[0]);
        var url = trim(fields[1]);
        var enabled = trim(fields[2]);

        if (name && url && (enabled === '0' || enabled === '1'))
            sources.push({ name: name, url: url, enabled: enabled === '1' });
    });

    return sources;
}

function errorText(error) {
    if (error == null)
        return '未知错误';
    if (typeof error === 'string')
        return error;
    if (error.message)
        return String(error.message);
    return String(error);
}

function readSources() {
    return L.resolveDefault(fs.read(SOURCES_FILE), '').then(parseSources);
}

function parseManual(raw) {
    var entries = [];

    String(raw || '').split(/\r?\n/).forEach(function(line) {
        var fields = trim(line).split(/\s+/);
        if (fields.length === 2 && fields[0] && fields[1])
            entries.push({ ip: fields[0], hostname: fields[1] });
    });

    return entries;
}

function readManual() {
    return execCLI([ 'host-list' ]).then(function(result) {
        return parseManual(result.stdout);
    });
}

function hasBackup() {
    return fs.stat(BACKUP_FILE).then(function() {
        return true;
    }, function() {
        return false;
    });
}

function readLog() {
    return execCLI([ 'show-log' ]).then(function(result) {
        return String(result.stdout || '');
    }, function() {
        return '';
    });
}

function readHosts() {
    return execCLI([ 'show-hosts' ]).then(function(result) {
        return { text: String(result.stdout || ''), error: null };
    }, function(error) {
        return { text: '', error: errorText(error) };
    });
}

function execCLI(args) {
    return fs.exec(CLI, args, null).then(function(result) {
        if (!result || result.code !== 0) {
            var detail = trim(result && result.stderr).replace(/\r?\n/g, '；');
            throw new Error(detail || '操作失败（退出码 ' + (result ? result.code : '未知') + '），请查看运行日志');
        }
        return result;
    });
}

// UI-only validation errors are written to the same log as backend actions.
function logFromUi(message) {
    return fs.exec(CLI, [ 'log-message', message ], null).then(function() {
        return true;
    }, function() {
        return false;
    });
}

return view.extend({
    load: function() {
        return Promise.all([readSources(), hasBackup(), readLog(), readHosts(), readManual()]).then(function(values) {
            return { sources: values[0], backup: values[1], log: values[2], hosts: values[3], manual: values[4], busy: false };
        });
    },

    render: function(data) {
        var state = data;
        var m = new form.Map('hostupdater', 'Host Updater',
            '管理 hosts 订阅源，将多个来源合并到系统 hosts 文件。原始记录和已被前面来源使用的主机名优先保留。');

        var section = m.section(form.NamedSection, 'main', 'hostupdater');
        section.anonymous = true;

        var o = section.option(form.Flag, 'enabled', '启用自动更新',
            '开启后，由定时任务按设置的间隔更新已启用的订阅源。');
        o.rmempty = false;
        o.default = '0';

        o = section.option(form.Value, 'interval', '更新间隔（小时）',
            '取值范围 1–24 小时。修改后请保存并应用，计划任务会在服务重新加载时更新。');
        o.datatype = 'range(1,24)';
        o.default = '1';
        o.rmempty = false;

        var sourcesBox = E('div', {});
        var manualBox = E('div', {});
        var backupBox = E('div', {});
        var logBox = E('div', {});
        var hostsBox = E('div', {});

        function replaceContent(node, child) {
            while (node.firstChild)
                node.removeChild(node.firstChild);
            node.appendChild(child);
        }

        function refresh() {
            return Promise.all([readSources(), hasBackup(), readLog(), readHosts(), readManual()]).then(function(values) {
                state.sources = values[0];
                state.backup = values[1];
                state.log = values[2];
                state.hosts = values[3];
                state.manual = values[4];
                redraw();
            });
        }

        function logAndRefresh(message) {
            return logFromUi(message).then(refresh).then(function() {
                return false;
            });
        }

        function runAction(button, pendingText, action) {
            if (state.busy)
                return Promise.resolve(false);

            state.busy = true;
            if (button) {
                button.disabled = true;
                button.classList.add('is-busy');
                button.setAttribute('aria-busy', 'true');
                if (pendingText)
                    button.title = pendingText;
            }

            return Promise.resolve().then(action).then(function(successText) {
                return refresh().then(function() {
                    return true;
                });
            }).catch(function(error) {
                return logAndRefresh('操作失败：' + errorText(error));
            }).then(function(result) {
                state.busy = false;
                // The add-source form is not rebuilt by redraw(), so its button
                // must be explicitly re-enabled for the next source.
                if (button) {
                    button.disabled = false;
                    button.classList.remove('is-busy');
                    button.removeAttribute('aria-busy');
                    button.removeAttribute('title');
                }
                redraw();
                return result;
            });
        }

        function makeButton(label, className, handler, disabled, iconName) {
            var attrs = {
                'type': 'button',
                'class': 'btn cbi-button hu-btn ' + className,
                'click': handler
            };
            if (disabled)
                attrs.disabled = true;
            return E('button', attrs, iconName ? [ iconSpan(iconName), E('span', {}, label) ] : label);
        }

        function buildSources() {
            var enabledCount = state.sources.filter(function(source) {
                return source.enabled;
            }).length;

            var updateAll = makeButton('立即更新全部', 'cbi-button-positive hu-btn-primary', function(ev) {
                ev.preventDefault();
                return runAction(ev.currentTarget, '正在下载并合并已启用的订阅源，请稍候…', function() {
                    return execCLI([ 'update' ]).then(function() {
                        return '更新完成，可在下方运行日志查看详情。';
                    });
                });
            }, state.busy, 'refresh');

            // Keep the add-source form mounted here so its inputs survive
            // redraw(), and put it on the same toolbar row as “更新全部”.
            var toolbar = E('div', { 'class': 'hu-toolbar' }, [ addSourceForm, updateAll ]);

            var listContent;
            if (!state.sources.length) {
                listContent = E('p', { 'class': 'alert-message notice hu-empty' }, '尚未配置订阅源，请在上方添加。');
            } else {
                var rows = state.sources.map(function(source) {
                    var toggle = makeButton(source.enabled ? '禁用' : '启用',
                        source.enabled ? 'cbi-button-neutral' : 'cbi-button-positive hu-btn-soft', function(ev) {
                        ev.preventDefault();
                        return runAction(ev.currentTarget, '正在修改订阅源状态…', function() {
                            return execCLI([ 'source-toggle', source.name ]).then(function() {
                                return '订阅源状态已更新。';
                            });
                        });
                    }, state.busy);

                    var updateOne = makeButton('更新此源', 'cbi-button-action', function(ev) {
                        ev.preventDefault();
                        return runAction(ev.currentTarget, '正在更新订阅源“' + source.name + '”，请稍候…', function() {
                            return execCLI([ 'update-source', source.name ]).then(function() {
                                return '订阅源“' + source.name + '”更新完成。';
                            });
                        });
                    }, state.busy);

                    var remove = makeButton('删除', 'cbi-button-negative', function(ev) {
                        ev.preventDefault();
                        if (!window.confirm('确定要删除订阅源“' + source.name + '”吗？'))
                            return Promise.resolve();
                        return runAction(ev.currentTarget, '正在删除订阅源“' + source.name + '”…', function() {
                            return execCLI([ 'source-remove', source.name ]).then(function() {
                                return '订阅源已删除。';
                            });
                        });
                    }, state.busy);

                    return E('tr', { 'class': 'tr hu-source-row' + (source.enabled ? ' is-enabled' : '') }, [
                        E('td', { 'class': 'td hu-col-name' }, E('strong', { 'class': 'hu-source-name' }, source.name)),
                        E('td', { 'class': 'td hu-col-url' }, source.url),
                        E('td', { 'class': 'td hu-col-status' },
                            E('span', { 'class': 'ifacebadge hu-status ' + (source.enabled ? 'is-on' : 'is-off') },
                                source.enabled ? '已启用' : '已禁用')),
                        E('td', { 'class': 'td hu-col-actions' },
                            E('div', { 'class': 'hu-row-actions' }, [ toggle, updateOne, remove ]))
                    ]);
                });

                listContent = E('div', { 'class': 'table-wrapper hu-table-wrap' },
                    E('table', { 'class': 'table hu-source-table' }, [
                        E('thead', {}, E('tr', { 'class': 'tr table-titles' }, [
                            E('th', { 'class': 'th' }, '名称'),
                            E('th', { 'class': 'th' }, '订阅地址'),
                            E('th', { 'class': 'th' }, '状态'),
                            E('th', { 'class': 'th' }, '操作')
                        ])),
                        E('tbody', {}, rows)
                    ]));
            }

            return E('div', { 'class': 'hu-sources' }, [
                toolbar,
                listContent,
                E('div', { 'class': 'hu-list-summary' }, [
                    '已配置 ', E('strong', {}, String(state.sources.length)), ' 个订阅源，其中 ',
                    E('strong', {}, String(enabledCount)), ' 个已启用。'
                ])
            ]);
        }

        function buildManual() {
            var entries = state.manual || [];
            var ipInput = E('input', {
                'type': 'text',
                'class': 'cbi-input-text hu-input',
                'placeholder': 'IP 地址，如 192.168.1.10',
                'maxlength': '45',
                'name': 'ipdz',
                'autocomplete': 'off'
            });
            var hostInput = E('input', {
                'type': 'text',
                'class': 'cbi-input-text hu-input',
                'placeholder': '主机名，如 router.lan',
                'maxlength': '253',
                'name': 'zujiname',
                'autocomplete': 'off'
            });
            var addButton = makeButton('添加 host', 'cbi-button-positive hu-btn-soft', function(ev) {
                ev.preventDefault();
                var ip = trim(ipInput.value);
                var hostname = trim(hostInput.value);
                if (!ip || /\s/.test(ip)) {
                    return logAndRefresh('添加手动host失败：请输入不含空白字符的 IPv4 或 IPv6 地址。');
                }
                if (!hostname || hostname.length > 253 ||
                    !/^[A-Za-z0-9]([A-Za-z0-9_-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9_-]*[A-Za-z0-9])?)*$/.test(hostname)) {
                    return logAndRefresh('添加手动host失败：请输入合法的主机名（仅字母、数字、点、下划线和连字符，不能以点或连字符开头/结尾）。');
                }
                return runAction(ev.currentTarget, '正在添加手动 host 并写入当前 hosts…', function() {
                    return execCLI([ 'host-add', ip, hostname ]).then(function() {
                        ipInput.value = '';
                        hostInput.value = '';
                        return '手动 host 已添加并写入当前 hosts。';
                    });
                });
            }, state.busy, 'plus');

            var list;
            if (!entries.length) {
                list = E('p', { 'class': 'alert-message notice hu-empty' }, '尚未手动添加 host。');
            } else {
                var rows = entries.map(function(entry) {
                    var remove = makeButton('删除', 'cbi-button-negative', function(ev) {
                        ev.preventDefault();
                        if (!window.confirm('确定要删除手动 host “' + entry.hostname + '”吗？'))
                            return Promise.resolve();
                        return runAction(ev.currentTarget, '正在删除手动 host…', function() {
                            return execCLI([ 'host-remove', entry.hostname ]).then(function() {
                                return '手动 host 已删除，当前 hosts 已同步。';
                            });
                        });
                    }, state.busy);

                    return E('tr', { 'class': 'tr hu-manual-row' }, [
                        E('td', { 'class': 'td hu-ip-cell' }, entry.ip),
                        E('td', { 'class': 'td hu-host-cell' }, E('span', { 'class': 'hu-hostname' }, entry.hostname)),
                        E('td', { 'class': 'td hu-actions-cell' }, remove)
                    ]);
                });

                list = E('div', { 'class': 'table-wrapper hu-table-wrap' },
                    E('table', { 'class': 'table hu-manual-table' }, [
                        E('thead', {}, E('tr', { 'class': 'tr table-titles' }, [
                            E('th', { 'class': 'th' }, 'IP 地址'),
                            E('th', { 'class': 'th' }, '主机名'),
                            E('th', { 'class': 'th' }, '操作')
                        ])),
                        E('tbody', {}, rows)
                    ]));
            }

            return E('div', { 'class': 'hu-manual' }, [
                E('p', { 'class': 'hu-manual-summary' }, [
                    '已保存 ', E('strong', {}, String(entries.length)),
                    ' 条手动记录。原始 hosts 优先级最高，手动记录优先于订阅源；添加或删除后会立即同步到当前 hosts，不会重新下载订阅源。'
                ]),
                list,
                E('div', { 'class': 'hu-manual-add' }, [
                    E('h4', { 'class': 'hu-subtitle' }, '手动添加单个 host'),
                    E('div', { 'class': 'hu-manual-fields' },
                        [ ipInput, hostInput, addButton ]),
                    E('p', { 'class': 'cbi-value-description hu-footnote hu-manual-note' },
                        '每次添加一条“IP 地址 + 单个主机名”，主机名统一按小写保存。支持 IPv4 和 IPv6；如果主机名已存在于原始 hosts 或手动记录中会拒绝添加。手动记录保存在 /etc/hostupdater/manual.hosts；添加或删除只更新当前 hosts，不会下载订阅源，后续更新订阅源时也会保留这些记录。')
                ])
            ]);
        }

        function buildBackup() {
            var backupCurrent = makeButton('备份当前 hosts', 'cbi-button-neutral', function(ev) {
                ev.preventDefault();
                return runAction(ev.currentTarget, '正在备份当前 hosts 文件…', function() {
                    return execCLI([ 'backup' ]).then(function() {
                        return '当前 hosts 文件已备份到 /etc/hostupdater/backup/hosts.backup。';
                    });
                });
            }, state.busy, 'archive');

            var restore = makeButton('还原原始 hosts', 'cbi-button-negative', function(ev) {
                ev.preventDefault();
                if (!window.confirm('确定要还原到安装前的原始 hosts 文件吗？这不会删除订阅源配置。'))
                    return Promise.resolve();
                return runAction(ev.currentTarget, '正在还原原始 hosts 文件…', function() {
                    return execCLI([ 'restore' ]).then(function() {
                        return '已还原到安装前的原始 hosts 文件。';
                    });
                });
            }, state.busy || !state.backup);

            return E('div', { 'class': 'hu-backup' }, [
                E('div', { 'class': 'hu-path-list' }, [
                    E('div', { 'class': 'hu-path-item' }, [
                        E('div', { 'class': 'hu-path-head' }, [
                            E('span', { 'class': 'hu-path-label' }, '原始 hosts 备份'),
                            E('span', { 'class': 'hu-pill ' + (state.backup ? 'hu-pill--ok' : 'hu-pill--warn') },
                                state.backup ? '已就绪' : '尚未创建')
                        ]),
                        E('code', { 'class': 'hu-path' }, BACKUP_FILE)
                    ]),
                    E('div', { 'class': 'hu-path-item' }, [
                        E('div', { 'class': 'hu-path-head' }, [
                            E('span', { 'class': 'hu-path-label' }, '当前 hosts 备份')
                        ]),
                        E('code', { 'class': 'hu-path' }, BACKUP_COPY_FILE)
                    ])
                ]),
                E('p', { 'class': 'hu-backup-note' }, state.backup
                    ? '安装前的原始 hosts 备份已就绪。更新时会保留原始记录，并以其作为去重时的最高优先级。'
                    : '未找到安装前的原始 hosts 备份。下次更新前会自动尝试创建，也可使用“备份当前 hosts”另存一份副本。'),
                E('div', { 'class': 'hu-btn-row' }, [ backupCurrent, restore ]),
                E('p', { 'class': 'cbi-value-description hu-footnote' },
                    '还原不影响订阅源配置；卸载软件包时也会尝试还原原始 hosts。')
            ]);
        }

        function buildLog() {
            var raw = String(state.log || '').replace(/\r\n/g, '\n').replace(/\n+$/, '');
            var lines = raw ? raw.split('\n') : [];
            // show-log returns up to 300 entries; put the newest entry first so
            // action results are immediately visible in the scroll box.
            var text = lines.reverse().join('\n');

            var refreshButton = makeButton('刷新日志', 'cbi-button-neutral', function(ev) {
                ev.preventDefault();
                if (state.busy)
                    return;
                return refresh();
            }, state.busy, 'refresh');

            var clearButton = makeButton('删除日志', 'cbi-button-negative', function(ev) {
                ev.preventDefault();
                if (state.busy)
                    return;
                if (!window.confirm('确定要删除全部运行日志吗？此操作不可撤销。'))
                    return;
                return runAction(ev.currentTarget, '正在删除运行日志…', function() {
                    return execCLI([ 'clear-log' ]).then(function() {
                        return '运行日志已删除。';
                    });
                });
            }, state.busy, 'trash');

            return E('div', { 'class': 'hu-code-shell hu-log-shell' }, [
                E('div', { 'class': 'hu-panel-bar' }, [
                    E('span', { 'class': 'hu-meta' }, [
                        '日志位置：', E('code', { 'class': 'hu-inline-code' }, LOG_FILE),
                        lines.length ? '（最新记录在上）' : ''
                    ]),
                    E('div', { 'class': 'hu-mini-actions' }, [
                        clearButton,
                        refreshButton
                    ])
                ]),
                E('pre', { 'class': 'hu-code hu-log-code' + (text ? '' : ' is-empty') }, text || '暂无运行日志。')
            ]);
        }

        function buildHosts() {
            var error = state.hosts && state.hosts.error;
            var text = error ? '' : String((state.hosts && state.hosts.text) || '');
            var lineCount = text ? text.replace(/\r?\n$/, '').split(/\r?\n/).length : 0;

            var refreshButton = makeButton('刷新 hosts', 'cbi-button-neutral', function(ev) {
                ev.preventDefault();
                if (state.busy)
                    return;
                return refresh();
            }, state.busy, 'refresh');

            return E('div', { 'class': 'hu-code-shell hu-hosts-shell' }, [
                E('div', { 'class': 'hu-panel-bar' }, [
                    E('span', { 'class': 'hu-meta' }, [
                        '文件位置：', E('code', { 'class': 'hu-inline-code' }, HOSTS_FILE),
                        error ? '' : '（共 ' + lineCount + ' 行）'
                    ]),
                    refreshButton
                ]),
                E('pre', { 'class': 'hu-code hu-hosts-code' + (error ? ' is-error' : '') },
                    error ? '读取当前 hosts 失败：' + error : (text || '（当前 hosts 文件为空）'))
            ]);
        }

        function buildAddForm() {
            var nameInput = E('input', {
                'type': 'text',
                'class': 'cbi-input-text hu-input hu-name-input',
                'placeholder': '名称，如 adaway',
                'maxlength': '64',
                'name': 'urlname',
                'autocomplete': 'off'
            });
            var urlInput = E('input', {
                'type': 'url',
                'class': 'cbi-input-text hu-input hu-url-input',
                'placeholder': 'https://example.com/hosts',
                'name': 'urlhost',
                'autocomplete': 'off'
            });
            var addButton = makeButton('添加订阅源', 'cbi-button-positive hu-btn-soft', function(ev) {
                ev.preventDefault();
                var name = trim(nameInput.value);
                var url = trim(urlInput.value);
                if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(name)) {
                    return logAndRefresh('添加订阅源失败：名称只能包含字母、数字、点、下划线和连字符，且须以字母或数字开头（最长 64 个字符）。');
                }
                if (!/^https?:\/\/\S+$/.test(url)) {
                    return logAndRefresh('添加订阅源失败：请输入以 http:// 或 https:// 开头的订阅地址，地址中不能包含空白字符。');
                }
                return runAction(ev.currentTarget, '正在添加订阅源…', function() {
                    return execCLI([ 'source-add', name, url ]).then(function() {
                        nameInput.value = '';
                        urlInput.value = '';
                        return '订阅源已添加并启用。';
                    });
                });
            }, state.busy, 'plus');

            return E('div', {
                'class': 'hostupdater-add-source hu-add-source'
            }, [
                nameInput, urlInput, addButton
            ]);
        }

        function block(title, description, child, kind, iconName) {
            return E('div', { 'class': 'cbi-section hu-card hu-card--' + kind }, [
                E('div', { 'class': 'hu-card-head' }, [
                    E('div', { 'class': 'hu-card-mark hu-tone--' + kind }, iconSpan(iconName)),
                    E('div', { 'class': 'hu-card-heading' }, [
                        E('h3', { 'class': 'hu-card-title' }, title),
                        description ? E('p', { 'class': 'cbi-value-description hu-card-desc' }, description) : ''
                    ])
                ]),
                E('div', { 'class': 'hu-card-body' }, child)
            ]);
        }

        var addSourceForm = buildAddForm();

        var sourcesBlock = block('订阅源', '新添加的源默认启用，保存后不会自动下载，请点击“更新此源”。更新失败或没有有效记录的来源不会影响原有 hosts；至少一个来源成功才会原子替换 hosts。', sourcesBox, 'sources', 'rss');
        var manualBlock = block('手动 hosts', null, manualBox, 'manual', 'list-plus');
        var hostsBlock = block('当前 hosts', '显示 /etc/hosts 的当前内容，更新、还原或手动刷新后重新读取。', hostsBox, 'hosts', 'file-code');
        var backupBlock = block('备份与还原', null, backupBox, 'backup', 'archive');
        var logBlock = block('运行日志', null, logBox, 'log', 'terminal');
        var layoutStyle = E('style', {}, [
            ":root:has(#cbi-hostupdater) {",
            "    --hu-font: \"Segoe UI\", \"PingFang SC\", \"Microsoft YaHei\", \"Noto Sans SC\", system-ui, -apple-system, sans-serif;",
            "    --hu-mono: \"SFMono-Regular\", \"Cascadia Code\", Consolas, \"Liberation Mono\", Menlo, monospace;",
            "    --hu-canvas: #edf3f9;",
            "    --hu-ink: #10263b;",
            "    --hu-text: #41576c;",
            "    --hu-text-soft: #536b80;",
            "    --hu-muted: #6f8397;",
            "    --hu-faint: #8fa1b3;",
            "    --hu-teal-text: #0f766e;",
            "    --hu-surface: #ffffff;",
            "    --hu-surface-soft: #f6f9fc;",
            "    --hu-surface-tint: #edf6fb;",
            "    --hu-border: #d9e4ee;",
            "    --hu-border-soft: #e8eff5;",
            "    --hu-border-strong: #cbdbe8;",
            "    --hu-card-border-hover: #cfe0ed;",
            "    --hu-shadow: 0 1px 2px rgba(16, 42, 67, .04), 0 14px 34px -22px rgba(16, 50, 84, .22);",
            "    --hu-shadow-hover: 0 2px 4px rgba(16, 42, 67, .04), 0 20px 42px -22px rgba(16, 68, 98, .26);",
            "    --hu-hero-bg: linear-gradient(120deg, #ffffff 0%, #f3fbfb 55%, #eaf5fe 100%);",
            "    --hu-hero-border: #d9e8ee;",
            "    --hu-hero-shadow: 0 1px 2px rgba(16, 42, 67, .04), 0 18px 42px -28px rgba(16, 74, 104, .28);",
            "    --hu-hero-ink: #112b40;",
            "    --hu-stat-bg: rgba(255, 255, 255, .68);",
            "    --hu-stat-border: rgba(201, 222, 233, .78);",
            "    --hu-stat-divider: rgba(201, 222, 233, .8);",
            "    --hu-toolbar-bg: linear-gradient(135deg, #f1fbf8 0%, #eef8fe 100%);",
            "    --hu-toolbar-border: #d8ebea;",
            "    --hu-input-bg: #ffffff;",
            "    --hu-input-focus-bg: #ffffff;",
            "    --hu-input-border: #d5e1ec;",
            "    --hu-input-hover: #a9c8d5;",
            "    --hu-input-placeholder: #8fa1b3;",
            "    --hu-btn-neutral-bg: #ffffff;",
            "    --hu-btn-neutral-border: #d4e0eb;",
            "    --hu-btn-neutral-ink: #29435c;",
            "    --hu-btn-neutral-hover-bg: #f0faf8;",
            "    --hu-btn-neutral-hover-border: #5bc7ba;",
            "    --hu-btn-neutral-hover-ink: #0f766e;",
            "    --hu-btn-neg-bg: #fff5f6;",
            "    --hu-btn-neg-border: #f4c6cf;",
            "    --hu-btn-neg-ink: #b43b51;",
            "    --hu-btn-neg-hover-bg: #ffe8ec;",
            "    --hu-btn-neg-hover-border: #e991a1;",
            "    --hu-btn-neg-hover-ink: #94273c;",
            "    --hu-table-head: #f5f8fb;",
            "    --hu-row-hover: #f5fafc;",
            "    --hu-empty-bg: #f8fbfd;",
            "    --hu-empty-border: #cbdde9;",
            "    --hu-code-bg: #0b1d2f;",
            "    --hu-code-bar: #0e2238;",
            "    --hu-code-border: rgba(148, 197, 255, .15);",
            "    --hu-switch-bg: #cbd8e4;",
            "    --hu-switch-border: #c5d3e0;",
            "}",
            "",
            ":root[data-darkmode=\"true\"]:has(#cbi-hostupdater) {",
            "    --hu-canvas: #07111e;",
            "    --hu-ink: #e8f2fb;",
            "    --hu-text: #c2d4e4;",
            "    --hu-text-soft: #a9bfd3;",
            "    --hu-muted: #8fa7bd;",
            "    --hu-faint: #738ba3;",
            "    --hu-teal-text: #5eead4;",
            "    --hu-surface: #102235;",
            "    --hu-surface-soft: #142a3e;",
            "    --hu-surface-tint: #112b41;",
            "    --hu-border: #284058;",
            "    --hu-border-soft: rgba(148, 184, 216, .13);",
            "    --hu-border-strong: #36516b;",
            "    --hu-card-border-hover: #2f526b;",
            "    --hu-shadow: 0 1px 2px rgba(0, 0, 0, .24), 0 18px 40px -24px rgba(0, 0, 0, .6);",
            "    --hu-shadow-hover: 0 2px 4px rgba(0, 0, 0, .24), 0 24px 48px -24px rgba(0, 0, 0, .7);",
            "    --hu-hero-bg: linear-gradient(120deg, #0f2236 0%, #0f2732 55%, #0d253b 100%);",
            "    --hu-hero-border: rgba(94, 234, 212, .18);",
            "    --hu-hero-shadow: 0 2px 4px rgba(0, 0, 0, .24), 0 24px 52px -28px rgba(0, 0, 0, .65);",
            "    --hu-hero-ink: #eff8ff;",
            "    --hu-stat-bg: rgba(8, 20, 34, .42);",
            "    --hu-stat-border: rgba(125, 211, 252, .15);",
            "    --hu-stat-divider: rgba(125, 211, 252, .14);",
            "    --hu-toolbar-bg: linear-gradient(135deg, rgba(45, 212, 191, .07), rgba(56, 189, 248, .055));",
            "    --hu-toolbar-border: rgba(94, 234, 212, .15);",
            "    --hu-input-bg: #0b1a2b;",
            "    --hu-input-focus-bg: #0c1d2f;",
            "    --hu-input-border: #29435d;",
            "    --hu-input-hover: #3c607c;",
            "    --hu-input-placeholder: #738ba3;",
            "    --hu-btn-neutral-bg: #152b40;",
            "    --hu-btn-neutral-border: #2c4861;",
            "    --hu-btn-neutral-ink: #d6e7f5;",
            "    --hu-btn-neutral-hover-bg: rgba(45, 212, 191, .12);",
            "    --hu-btn-neutral-hover-border: #2dd4bf;",
            "    --hu-btn-neutral-hover-ink: #99f6e4;",
            "    --hu-btn-neg-bg: rgba(244, 63, 94, .10);",
            "    --hu-btn-neg-border: rgba(251, 113, 133, .28);",
            "    --hu-btn-neg-ink: #fda4af;",
            "    --hu-btn-neg-hover-bg: rgba(244, 63, 94, .19);",
            "    --hu-btn-neg-hover-border: rgba(251, 113, 133, .58);",
            "    --hu-btn-neg-hover-ink: #ffe4e6;",
            "    --hu-table-head: rgba(255, 255, 255, .035);",
            "    --hu-row-hover: rgba(56, 189, 248, .06);",
            "    --hu-empty-bg: rgba(255, 255, 255, .025);",
            "    --hu-empty-border: rgba(125, 211, 252, .2);",
            "    --hu-code-bg: #091726;",
            "    --hu-code-bar: #0b1b2d;",
            "    --hu-code-border: rgba(125, 211, 252, .16);",
            "    --hu-switch-bg: #263e55;",
            "    --hu-switch-border: #35516b;",
            "}",
            "",
            "body:has(#cbi-hostupdater) {",
            "    background: var(--hu-canvas) !important;",
            "}",
            "",
            "#maincontent:has(#cbi-hostupdater) {",
            "    box-sizing: border-box;",
            "    padding: 26px 24px 38px !important;",
            "}",
            "",
            ".hu-root {",
            "    font-family: var(--hu-font);",
            "    color: var(--hu-text);",
            "}",
            "",
            "/* ── Hero ─────────────────────────────────────────────────────────────── */",
            ".hu-hero {",
            "    position: relative;",
            "    isolation: isolate;",
            "    overflow: hidden;",
            "    display: grid;",
            "    grid-template-columns: minmax(0, 1fr) auto;",
            "    gap: 24px;",
            "    align-items: center;",
            "    padding: 25px 26px;",
            "    margin: 0;",
            "    border: 1px solid var(--hu-hero-border);",
            "    border-radius: 20px;",
            "    background: var(--hu-hero-bg);",
            "    box-shadow: var(--hu-hero-shadow);",
            "    color: var(--hu-hero-ink);",
            "    font-family: var(--hu-font);",
            "}",
            "",
            ".hu-hero::before {",
            "    content: \"\";",
            "    position: absolute;",
            "    z-index: -1;",
            "    top: -210px;",
            "    right: -110px;",
            "    width: 360px;",
            "    height: 360px;",
            "    border-radius: 50%;",
            "    background: radial-gradient(circle, rgba(45, 212, 191, .22) 0%, rgba(56, 189, 248, .12) 45%, transparent 70%);",
            "    pointer-events: none;",
            "}",
            "",
            ".hu-hero::after {",
            "    content: \"\";",
            "    position: absolute;",
            "    z-index: -1;",
            "    left: 36%;",
            "    bottom: -220px;",
            "    width: 260px;",
            "    height: 260px;",
            "    border-radius: 50%;",
            "    background: radial-gradient(circle, rgba(56, 189, 248, .16), transparent 68%);",
            "    pointer-events: none;",
            "}",
            "",
            ".hu-hero-main {",
            "    display: flex;",
            "    align-items: center;",
            "    gap: 16px;",
            "    min-width: 0;",
            "}",
            "",
            ".hu-hero-mark {",
            "    flex: 0 0 52px;",
            "    width: 52px;",
            "    height: 52px;",
            "    display: inline-flex;",
            "    align-items: center;",
            "    justify-content: center;",
            "    border-radius: 15px;",
            "    background: linear-gradient(135deg, #21c7b5 0%, #0b95b3 100%);",
            "    color: #ffffff;",
            "    box-shadow: 0 10px 22px -10px rgba(11, 149, 179, .7), inset 0 1px 0 rgba(255, 255, 255, .3);",
            "}",
            "",
            ".hu-hero-mark .hu-icon {",
            "    width: 26px;",
            "    height: 26px;",
            "}",
            "",
            ".hu-hero-copy {",
            "    min-width: 0;",
            "}",
            "",
            ".hu-eyebrow {",
            "    display: inline-flex;",
            "    align-items: center;",
            "    gap: 7px;",
            "    margin-bottom: 7px;",
            "    color: var(--hu-teal-text);",
            "    font: 700 11px/1.3 var(--hu-font);",
            "    letter-spacing: .09em;",
            "    text-transform: uppercase;",
            "}",
            "",
            ".hu-eyebrow-dot {",
            "    width: 7px;",
            "    height: 7px;",
            "    border-radius: 50%;",
            "    background: #21b8a8;",
            "    box-shadow: 0 0 0 3px rgba(33, 184, 168, .16);",
            "}",
            "",
            ".hu-root h2.hu-hero-title {",
            "    margin: 0 !important;",
            "    padding: 0 !important;",
            "    border: 0 !important;",
            "    background: none !important;",
            "    color: var(--hu-hero-ink) !important;",
            "    font: 700 28px/1.25 var(--hu-font);",
            "    letter-spacing: -.025em;",
            "    text-shadow: none;",
            "    box-shadow: none;",
            "}",
            "",
            ".hu-hero .cbi-map-descr.hu-hero-desc {",
            "    margin: 7px 0 0 !important;",
            "    max-width: 48em;",
            "    color: var(--hu-text-soft);",
            "    font: 400 13px/1.7 var(--hu-font);",
            "}",
            "",
            ".hu-hero-stats {",
            "    display: flex;",
            "    align-items: stretch;",
            "    flex-shrink: 0;",
            "    min-width: 318px;",
            "    padding: 4px 0;",
            "    border: 1px solid var(--hu-stat-border);",
            "    border-radius: 14px;",
            "    background: var(--hu-stat-bg);",
            "}",
            "",
            ".hu-hero-stat {",
            "    flex: 1 1 0;",
            "    display: flex;",
            "    flex-direction: column;",
            "    align-items: center;",
            "    padding: 7px 14px;",
            "    min-width: 0;",
            "    text-align: center;",
            "}",
            "",
            ".hu-hero-stat + .hu-hero-stat {",
            "    border-left: 1px solid var(--hu-stat-divider);",
            "}",
            "",
            ".hu-stat-label {",
            "    color: var(--hu-muted);",
            "    font: 600 10.5px/1.5 var(--hu-font);",
            "    letter-spacing: .06em;",
            "    white-space: nowrap;",
            "}",
            "",
            ".hu-stat-value {",
            "    margin-top: 1px;",
            "    max-width: 190px;",
            "    color: var(--hu-ink);",
            "    font: 700 18px/1.35 var(--hu-font);",
            "    font-variant-numeric: tabular-nums;",
            "    white-space: nowrap;",
            "}",
            "",
            ".hu-stat-note {",
            "    color: var(--hu-muted);",
            "    font: 400 10.5px/1.5 var(--hu-font);",
            "    white-space: nowrap;",
            "}",
            "",
            "/* ── Cards ────────────────────────────────────────────────────────────── */",
            ".hu-root .hu-card {",
            "    position: relative;",
            "    box-sizing: border-box;",
            "    min-width: 0;",
            "    margin: 0 !important;",
            "    padding: 0 !important;",
            "    border: 1px solid var(--hu-border-soft) !important;",
            "    border-radius: 18px !important;",
            "    background: var(--hu-surface) !important;",
            "    box-shadow: var(--hu-shadow) !important;",
            "    overflow: hidden;",
            "    color: var(--hu-text);",
            "    font-family: var(--hu-font);",
            "    transition: border-color .22s ease, box-shadow .22s ease;",
            "}",
            "",
            ".hu-root .hu-card:hover {",
            "    border-color: var(--hu-card-border-hover) !important;",
            "    box-shadow: var(--hu-shadow-hover) !important;",
            "}",
            "",
            ".hu-root .hu-card-head {",
            "    display: flex;",
            "    align-items: flex-start;",
            "    gap: 12px;",
            "    padding: 18px 22px 15px;",
            "}",
            "",
            ".hu-card-mark {",
            "    flex: 0 0 36px;",
            "    width: 36px;",
            "    height: 36px;",
            "    display: inline-flex;",
            "    align-items: center;",
            "    justify-content: center;",
            "    border-radius: 11px;",
            "    margin: 0;",
            "    line-height: 0;",
            "}",
            "",
            ".hu-card-mark .hu-icon {",
            "    width: 19px;",
            "    height: 19px;",
            "}",
            "",
            ".hu-card-mark.hu-tone--auto {",
            "    background: linear-gradient(135deg, #dff7ee, #d2f1f6);",
            "    color: #0d9488;",
            "}",
            "",
            ".hu-card-mark.hu-tone--sources {",
            "    background: linear-gradient(135deg, #d9f4ed, #c8eef2);",
            "    color: #0f8f86;",
            "}",
            "",
            ".hu-card-mark.hu-tone--hosts {",
            "    background: linear-gradient(135deg, #e2f1fe, #d3eafa);",
            "    color: #1c82c4;",
            "}",
            "",
            ".hu-card-mark.hu-tone--manual {",
            "    background: linear-gradient(135deg, #eaeefe, #dde6fb);",
            "    color: #4a6bd4;",
            "}",
            "",
            ".hu-card-mark.hu-tone--backup {",
            "    background: linear-gradient(135deg, #eeeafc, #e3e3fb);",
            "    color: #6a61c9;",
            "}",
            "",
            ".hu-card-mark.hu-tone--log {",
            "    background: linear-gradient(135deg, #edf2f7, #e0e8f1);",
            "    color: #526b84;",
            "}",
            "",
            ":root[data-darkmode=\"true\"]:has(#cbi-hostupdater) .hu-card-mark.hu-tone--auto {",
            "    background: linear-gradient(135deg, rgba(45, 212, 191, .19), rgba(56, 189, 248, .12));",
            "    color: #5eead4;",
            "}",
            "",
            ":root[data-darkmode=\"true\"]:has(#cbi-hostupdater) .hu-card-mark.hu-tone--sources {",
            "    background: linear-gradient(135deg, rgba(52, 211, 153, .18), rgba(45, 212, 191, .11));",
            "    color: #6ee7b7;",
            "}",
            "",
            ":root[data-darkmode=\"true\"]:has(#cbi-hostupdater) .hu-card-mark.hu-tone--hosts {",
            "    background: linear-gradient(135deg, rgba(56, 189, 248, .19), rgba(59, 130, 246, .12));",
            "    color: #7dd3fc;",
            "}",
            "",
            ":root[data-darkmode=\"true\"]:has(#cbi-hostupdater) .hu-card-mark.hu-tone--manual {",
            "    background: linear-gradient(135deg, rgba(99, 102, 241, .21), rgba(59, 130, 246, .12));",
            "    color: #a5b4fc;",
            "}",
            "",
            ":root[data-darkmode=\"true\"]:has(#cbi-hostupdater) .hu-card-mark.hu-tone--backup {",
            "    background: linear-gradient(135deg, rgba(139, 92, 246, .21), rgba(99, 102, 241, .12));",
            "    color: #c4b5fd;",
            "}",
            "",
            ":root[data-darkmode=\"true\"]:has(#cbi-hostupdater) .hu-card-mark.hu-tone--log {",
            "    background: linear-gradient(135deg, rgba(148, 163, 184, .18), rgba(100, 116, 139, .12));",
            "    color: #cbd5e1;",
            "}",
            "",
            ".hu-card-heading {",
            "    flex: 1 1 auto;",
            "    min-width: 0;",
            "}",
            "",
            ".hu-root h3.hu-card-title {",
            "    margin: 0 !important;",
            "    padding: 0 !important;",
            "    border: 0 !important;",
            "    background: none !important;",
            "    color: var(--hu-ink) !important;",
            "    font: 700 16px/1.4 var(--hu-font) !important;",
            "    letter-spacing: -.01em;",
            "}",
            "",
            ".hu-card-desc {",
            "    margin: 3px 0 0 !important;",
            "    padding: 0 !important;",
            "    max-width: 74em;",
            "    color: var(--hu-muted) !important;",
            "    font: 400 12.5px/1.65 var(--hu-font) !important;",
            "    text-wrap: pretty;",
            "}",
            "",
            ".hu-root .hu-card-desc.cbi-value-description::before {",
            "    display: none !important;",
            "    content: none !important;",
            "}",
            "",
            ".hu-card-body {",
            "    padding: 0 22px 22px;",
            "}",
            "",
            ".hostupdater-toprow,",
            ".hostupdater-row {",
            "    box-sizing: border-box;",
            "    display: grid;",
            "    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);",
            "    gap: 20px;",
            "    align-items: start;",
            "}",
            "",
            ".hostupdater-toprow {",
            "    margin-top: 20px;",
            "}",
            "",
            ".hostupdater-row {",
            "    margin-top: 20px;",
            "    align-items: stretch;",
            "}",
            "",
            ".hu-card--auto {",
            "    align-self: stretch;",
            "    display: flex !important;",
            "    flex-direction: column;",
            "    padding-bottom: 2px;",
            "}",
            "",
            ".hu-root .hu-card--auto > .cbi-section-node {",
            "    flex: 1 1 auto;",
            "    display: flex !important;",
            "    flex-direction: column;",
            "    justify-content: center;",
            "    box-sizing: border-box;",
            "    padding: 0 23px;",
            "}",
            "",
            ".hu-root .hu-card--hosts {",
            "    display: flex !important;",
            "    flex-direction: column;",
            "}",
            "",
            ".hu-root .hu-card--hosts > .hu-card-body {",
            "    flex: 1 1 auto;",
            "    display: flex;",
            "    flex-direction: column;",
            "    min-height: 0;",
            "}",
            "",
            ".hu-root .hu-card--hosts > .hu-card-body > div {",
            "    flex: 1 1 auto;",
            "    display: flex;",
            "    flex-direction: column;",
            "    min-height: 0;",
            "}",
            "",
            ".hu-root .hu-card--hosts .hu-hosts-shell {",
            "    flex: 1 1 auto;",
            "    display: flex;",
            "    flex-direction: column;",
            "    min-height: 0;",
            "}",
            "",
            ".hu-root .hu-card--hosts pre.hu-hosts-code {",
            "    flex: 1 1 auto;",
            "}",
            "",
            ".hostupdater-page > .hu-card {",
            "    margin-top: 20px !important;",
            "}",
            "",
            ".hostupdater-toprow > .hu-card,",
            ".hostupdater-row > .hu-card {",
            "    margin-top: 0 !important;",
            "}",
            "",
            "/* ── Native auto-update form ─────────────────────────────────────────── */",
            ".hu-root .hu-card--auto .cbi-value {",
            "    display: grid !important;",
            "    grid-template-columns: 132px minmax(0, 1fr);",
            "    align-items: center !important;",
            "    column-gap: 12px;",
            "    row-gap: 6px;",
            "    margin: 0 !important;",
            "    padding: 11px 0 !important;",
            "    border: 0 !important;",
            "    background: none !important;",
            "    box-shadow: none !important;",
            "}",
            "",
            ".hu-root .hu-card--auto .cbi-value + .cbi-value {",
            "    border-top: 1px solid var(--hu-border-soft) !important;",
            "}",
            "",
            ".hu-root .hu-card--auto .cbi-value-title {",
            "    float: none !important;",
            "    width: auto !important;",
            "    margin: 0 !important;",
            "    padding: 0 !important;",
            "    color: var(--hu-text-soft) !important;",
            "    font: 600 13px/1.5 var(--hu-font) !important;",
            "    text-align: left !important;",
            "}",
            "",
            ".hu-root .hu-card--auto .cbi-value-field {",
            "    display: contents !important;",
            "    width: auto !important;",
            "    margin: 0 !important;",
            "    padding: 0 !important;",
            "}",
            "",
            ".hu-root .hu-card--auto .cbi-value-field > div:not(.cbi-checkbox) {",
            "    grid-column: 2;",
            "    justify-self: start;",
            "}",
            "",
            ".hu-root .hu-card--auto .cbi-value-field > .cbi-checkbox {",
            "    grid-column: 2;",
            "    grid-row: 1;",
            "    justify-self: start;",
            "    display: inline-flex !important;",
            "    align-items: center;",
            "    margin: 0 !important;",
            "    padding: 0 !important;",
            "}",
            "",
            ".hu-root .hu-card--auto .cbi-value-field > .cbi-value-description {",
            "    grid-column: 2;",
            "    margin: 0 !important;",
            "    max-width: 44em;",
            "}",
            "",
            ".hu-root .hu-card--auto .cbi-checkbox input[type=\"checkbox\"] {",
            "    -webkit-appearance: none !important;",
            "    appearance: none !important;",
            "    position: relative !important;",
            "    display: inline-block !important;",
            "    width: 44px !important;",
            "    height: 24px !important;",
            "    min-width: 44px !important;",
            "    margin: 0 !important;",
            "    padding: 0 !important;",
            "    border: 1px solid var(--hu-switch-border) !important;",
            "    border-radius: 999px !important;",
            "    background: var(--hu-switch-bg) !important;",
            "    box-shadow: none !important;",
            "    outline: none !important;",
            "    vertical-align: middle !important;",
            "    cursor: pointer !important;",
            "    transition: background-color .2s ease, border-color .2s ease, box-shadow .2s ease !important;",
            "}",
            "",
            ".hu-root .hu-card--auto .cbi-checkbox input[type=\"checkbox\"]::before {",
            "    content: \"\" !important;",
            "    display: block !important;",
            "    position: absolute !important;",
            "    top: 50% !important;",
            "    left: 3px !important;",
            "    width: 16px !important;",
            "    height: 16px !important;",
            "    margin: 0 !important;",
            "    padding: 0 !important;",
            "    border: 0 !important;",
            "    border-radius: 50% !important;",
            "    background: #ffffff !important;",
            "    box-shadow: 0 1px 3px rgba(15, 40, 64, .28) !important;",
            "    transform: translateY(-50%) !important;",
            "    transition: left .2s cubic-bezier(.2, .8, .2, 1) !important;",
            "}",
            "",
            ".hu-root .hu-card--auto .cbi-checkbox input[type=\"checkbox\"]::after {",
            "    display: none !important;",
            "    content: none !important;",
            "}",
            "",
            ".hu-root .hu-card--auto .cbi-checkbox input[type=\"checkbox\"]:hover {",
            "    border-color: #2bb5a5 !important;",
            "}",
            "",
            ".hu-root .hu-card--auto .cbi-checkbox input[type=\"checkbox\"]:checked {",
            "    background: linear-gradient(135deg, #2dd4bf, #0ea5b7) !important;",
            "    border-color: transparent !important;",
            "    box-shadow: 0 4px 10px -4px rgba(13, 148, 136, .6) !important;",
            "}",
            "",
            ".hu-root .hu-card--auto .cbi-checkbox input[type=\"checkbox\"]:checked::before {",
            "    left: 23px !important;",
            "}",
            "",
            ".hu-root .hu-card--auto .cbi-checkbox input[type=\"checkbox\"]:focus-visible {",
            "    outline: 2px solid #2bb5a5 !important;",
            "    outline-offset: 2px !important;",
            "    box-shadow: 0 0 0 4px rgba(45, 212, 191, .16) !important;",
            "}",
            "",
            ".hu-root .hu-card--auto .cbi-checkbox label {",
            "    display: none !important;",
            "}",
            "",
            "/* ── Inputs ──────────────────────────────────────────────────────────── */",
            ".hu-root .hu-input {",
            "    -webkit-appearance: none !important;",
            "    appearance: none !important;",
            "    box-sizing: border-box !important;",
            "    height: 38px !important;",
            "    min-height: 38px !important;",
            "    margin: 0 !important;",
            "    padding: 0 12px !important;",
            "    border: 1px solid var(--hu-input-border) !important;",
            "    border-radius: 9px !important;",
            "    background: var(--hu-input-bg) !important;",
            "    color: var(--hu-ink) !important;",
            "    font: 400 13px/1.4 var(--hu-font) !important;",
            "    box-shadow: none !important;",
            "    outline: none !important;",
            "    transition: border-color .18s ease, box-shadow .18s ease, background-color .18s ease;",
            "}",
            "",
            ".hu-root .hu-input::placeholder,",
            ".hu-root input.hu-input::placeholder {",
            "    color: var(--hu-input-placeholder) !important;",
            "    opacity: 1 !important;",
            "}",
            "",
            ".hu-root .hu-input:hover {",
            "    border-color: var(--hu-input-hover) !important;",
            "}",
            "",
            ".hu-root .hu-input:focus {",
            "    border-color: #2bb5a5 !important;",
            "    background: var(--hu-input-focus-bg) !important;",
            "    box-shadow: 0 0 0 3px rgba(45, 212, 191, .16) !important;",
            "}",
            "",
            ".hu-root .hu-input[disabled] {",
            "    opacity: .55 !important;",
            "    cursor: not-allowed !important;",
            "}",
            "",
            ".hu-root .hu-card--auto input[type=\"text\"].cbi-input-text {",
            "    -webkit-appearance: none !important;",
            "    appearance: none !important;",
            "    box-sizing: border-box !important;",
            "    width: 106px !important;",
            "    height: 36px !important;",
            "    min-height: 36px !important;",
            "    margin: 0 !important;",
            "    padding: 0 10px !important;",
            "    border: 1px solid var(--hu-input-border) !important;",
            "    border-radius: 9px !important;",
            "    background: var(--hu-input-bg) !important;",
            "    color: var(--hu-ink) !important;",
            "    font: 600 13px/1.4 var(--hu-font) !important;",
            "    font-variant-numeric: tabular-nums;",
            "    text-align: center !important;",
            "    box-shadow: none !important;",
            "    outline: none !important;",
            "    transition: border-color .18s ease, box-shadow .18s ease !important;",
            "}",
            "",
            ".hu-root .hu-card--auto input[type=\"text\"].cbi-input-text:hover {",
            "    border-color: var(--hu-input-hover) !important;",
            "}",
            "",
            ".hu-root .hu-card--auto input[type=\"text\"].cbi-input-text:focus {",
            "    border-color: #2bb5a5 !important;",
            "    box-shadow: 0 0 0 3px rgba(45, 212, 191, .16) !important;",
            "}",
            "",
            "/* ── Buttons ─────────────────────────────────────────────────────────── */",
            ".hu-root .btn.hu-btn {",
            "    box-sizing: border-box !important;",
            "    display: inline-flex !important;",
            "    align-items: center !important;",
            "    justify-content: center !important;",
            "    gap: 6px !important;",
            "    width: auto !important;",
            "    height: 34px !important;",
            "    min-height: 34px !important;",
            "    margin: 0 !important;",
            "    padding: 0 13px !important;",
            "    border-width: 1px !important;",
            "    border-style: solid !important;",
            "    border-color: transparent;",
            "    border-radius: 9px !important;",
            "    font: 600 12.5px/1.2 var(--hu-font) !important;",
            "    letter-spacing: .01em;",
            "    white-space: nowrap !important;",
            "    text-decoration: none !important;",
            "    cursor: pointer !important;",
            "    box-shadow: none !important;",
            "    outline: none !important;",
            "    transition: background-color .18s ease, border-color .18s ease, color .18s ease, box-shadow .18s ease, transform .18s ease !important;",
            "    -webkit-tap-highlight-color: transparent;",
            "}",
            "",
            ".hu-icon {",
            "    display: inline-flex;",
            "    align-items: center;",
            "    justify-content: center;",
            "    flex: 0 0 auto;",
            "    width: 15px;",
            "    height: 15px;",
            "    line-height: 0;",
            "}",
            "",
            ".hu-icon svg {",
            "    display: block;",
            "    width: 100%;",
            "    height: 100%;",
            "}",
            "",
            ".hu-root .btn.hu-btn.cbi-button-neutral {",
            "    color: var(--hu-btn-neutral-ink) !important;",
            "    background: var(--hu-btn-neutral-bg) !important;",
            "    border-color: var(--hu-btn-neutral-border) !important;",
            "}",
            "",
            ".hu-root .btn.hu-btn.cbi-button-neutral:hover,",
            ".hu-root .btn.hu-btn.cbi-button-neutral:focus-visible {",
            "    color: var(--hu-btn-neutral-hover-ink) !important;",
            "    background: var(--hu-btn-neutral-hover-bg) !important;",
            "    border-color: var(--hu-btn-neutral-hover-border) !important;",
            "    box-shadow: 0 0 0 3px rgba(45, 212, 191, .13) !important;",
            "    transform: translateY(-1px);",
            "}",
            "",
            ".hu-root .btn.hu-btn.cbi-button-positive.hu-btn-primary {",
            "    color: #ffffff !important;",
            "    background: linear-gradient(135deg, #18b5a4 0%, #0c94a6 100%) !important;",
            "    border-color: transparent !important;",
            "    box-shadow: 0 6px 14px -6px rgba(12, 148, 163, .68), inset 0 1px 0 rgba(255, 255, 255, .24) !important;",
            "}",
            "",
            ".hu-root .btn.hu-btn.cbi-button-positive.hu-btn-primary:hover,",
            ".hu-root .btn.hu-btn.cbi-button-positive.hu-btn-primary:focus-visible {",
            "    color: #ffffff !important;",
            "    background: linear-gradient(135deg, #14a897 0%, #0a8799 100%) !important;",
            "    border-color: transparent !important;",
            "    box-shadow: 0 8px 18px -6px rgba(12, 148, 163, .75), 0 0 0 3px rgba(45, 212, 191, .16) !important;",
            "    transform: translateY(-1px);",
            "}",
            "",
            ".hu-root .btn.hu-btn.cbi-button-positive.hu-btn-soft {",
            "    color: #0f766e !important;",
            "    background: rgba(20, 184, 166, .10) !important;",
            "    border-color: rgba(13, 148, 136, .28) !important;",
            "}",
            "",
            ".hu-root .btn.hu-btn.cbi-button-positive.hu-btn-soft:hover,",
            ".hu-root .btn.hu-btn.cbi-button-positive.hu-btn-soft:focus-visible {",
            "    color: #0b6e68 !important;",
            "    background: rgba(20, 184, 166, .17) !important;",
            "    border-color: #2bb5a5 !important;",
            "    box-shadow: 0 0 0 3px rgba(45, 212, 191, .13) !important;",
            "    transform: translateY(-1px);",
            "}",
            "",
            ":root[data-darkmode=\"true\"]:has(#cbi-hostupdater) .hu-root .btn.hu-btn.cbi-button-positive.hu-btn-soft {",
            "    color: #5eead4 !important;",
            "    background: rgba(45, 212, 191, .11) !important;",
            "    border-color: rgba(94, 234, 212, .28) !important;",
            "}",
            "",
            ":root[data-darkmode=\"true\"]:has(#cbi-hostupdater) .hu-root .btn.hu-btn.cbi-button-positive.hu-btn-soft:hover {",
            "    color: #99f6e4 !important;",
            "    background: rgba(45, 212, 191, .19) !important;",
            "    border-color: #2dd4bf !important;",
            "    box-shadow: 0 0 0 3px rgba(45, 212, 191, .12) !important;",
            "}",
            "",
            ".hu-root .btn.hu-btn.cbi-button-action {",
            "    color: #0f76b5 !important;",
            "    background: #eff8ff !important;",
            "    border-color: #b5dbf5 !important;",
            "}",
            "",
            ".hu-root .btn.hu-btn.cbi-button-action:hover,",
            ".hu-root .btn.hu-btn.cbi-button-action:focus-visible {",
            "    color: #0a6199 !important;",
            "    background: #e2f3ff !important;",
            "    border-color: #62b5e8 !important;",
            "    box-shadow: 0 0 0 3px rgba(56, 189, 248, .14) !important;",
            "    transform: translateY(-1px);",
            "}",
            "",
            ":root[data-darkmode=\"true\"]:has(#cbi-hostupdater) .hu-root .btn.hu-btn.cbi-button-action {",
            "    color: #7dd3fc !important;",
            "    background: rgba(56, 189, 248, .10) !important;",
            "    border-color: rgba(125, 211, 252, .26) !important;",
            "}",
            "",
            ":root[data-darkmode=\"true\"]:has(#cbi-hostupdater) .hu-root .btn.hu-btn.cbi-button-action:hover {",
            "    color: #bae6fd !important;",
            "    background: rgba(56, 189, 248, .18) !important;",
            "    border-color: #38bdf8 !important;",
            "    box-shadow: 0 0 0 3px rgba(56, 189, 248, .13) !important;",
            "}",
            "",
            ".hu-root .btn.hu-btn.cbi-button-negative {",
            "    color: var(--hu-btn-neg-ink) !important;",
            "    background: var(--hu-btn-neg-bg) !important;",
            "    border-color: var(--hu-btn-neg-border) !important;",
            "}",
            "",
            ".hu-root .btn.hu-btn.cbi-button-negative:hover,",
            ".hu-root .btn.hu-btn.cbi-button-negative:focus-visible {",
            "    color: var(--hu-btn-neg-hover-ink) !important;",
            "    background: var(--hu-btn-neg-hover-bg) !important;",
            "    border-color: var(--hu-btn-neg-hover-border) !important;",
            "    box-shadow: 0 0 0 3px rgba(244, 63, 94, .11) !important;",
            "    transform: translateY(-1px);",
            "}",
            "",
            ".hu-root .btn.hu-btn:active {",
            "    transform: translateY(0) !important;",
            "    box-shadow: none !important;",
            "}",
            "",
            ".hu-root .btn.hu-btn:focus-visible {",
            "    outline: 2px solid #2bb5a5 !important;",
            "    outline-offset: 2px;",
            "}",
            "",
            ".hu-root .btn.hu-btn[disabled],",
            ".hu-root .btn.hu-btn[disabled]:hover {",
            "    opacity: .48 !important;",
            "    cursor: not-allowed !important;",
            "    transform: none !important;",
            "    box-shadow: none !important;",
            "}",
            "",
            ".hu-root .btn.hu-btn.is-busy::before {",
            "    content: \"\";",
            "    flex: 0 0 auto;",
            "    width: 12px;",
            "    height: 12px;",
            "    box-sizing: border-box;",
            "    border: 2px solid currentColor;",
            "    border-right-color: transparent;",
            "    border-radius: 50%;",
            "    animation: hu-button-spin .7s linear infinite;",
            "}",
            "",
            ".hu-root .btn.hu-btn.is-busy[disabled] {",
            "    opacity: .82 !important;",
            "    cursor: progress !important;",
            "}",
            "",
            "@keyframes hu-button-spin {",
            "    to { transform: rotate(360deg); }",
            "}",
            "",
            "@media (prefers-reduced-motion: reduce) {",
            "    .hu-root .btn.hu-btn.is-busy::before {",
            "        animation-duration: 1.6s;",
            "    }",
            "}",
            "",
            "/* ── Add-source toolbar ──────────────────────────────────────────────── */",
            ".hu-toolbar {",
            "    display: flex;",
            "    flex-wrap: wrap;",
            "    align-items: center;",
            "    justify-content: space-between;",
            "    gap: 10px 12px;",
            "    margin: 0 0 15px;",
            "    padding: 12px 14px;",
            "    border: 1px solid var(--hu-toolbar-border);",
            "    border-radius: 14px;",
            "    background: var(--hu-toolbar-bg);",
            "}",
            "",
            ".hostupdater-add-source.hu-add-source {",
            "    display: flex;",
            "    flex: 1 1 300px;",
            "    flex-wrap: wrap;",
            "    align-items: center;",
            "    gap: 9px;",
            "    min-width: 0;",
            "}",
            "",
            ".hu-add-source .hu-name-input {",
            "    flex: 0 1 150px;",
            "    width: 150px;",
            "    min-width: 7.5em;",
            "}",
            "",
            ".hu-add-source .hu-url-input {",
            "    flex: 1 1 220px;",
            "    width: auto;",
            "    min-width: 12em;",
            "}",
            "",
            "/* ── Source table ────────────────────────────────────────────────────── */",
            ".hu-table-wrap {",
            "    -webkit-overflow-scrolling: touch;",
            "}",
            "",
            ".hu-sources .hu-table-wrap {",
            "    margin: 0;",
            "    border: 1px solid var(--hu-border-soft);",
            "    border-radius: 13px;",
            "    background: var(--hu-surface);",
            "    overflow-x: auto;",
            "}",
            "",
            ".hu-root .hu-source-table {",
            "    width: 100%;",
            "    min-width: 650px;",
            "    margin: 0;",
            "    border: 0;",
            "    border-collapse: separate;",
            "    border-spacing: 0;",
            "    background: transparent;",
            "    font-family: var(--hu-font);",
            "}",
            "",
            ".hu-root .hu-source-table thead th {",
            "    margin: 0;",
            "    padding: 10px 14px !important;",
            "    border: 0 !important;",
            "    border-bottom: 1px solid var(--hu-border-soft) !important;",
            "    background: var(--hu-table-head) !important;",
            "    color: var(--hu-muted) !important;",
            "    font: 700 11px/1.4 var(--hu-font) !important;",
            "    letter-spacing: .06em;",
            "    text-align: left;",
            "    white-space: nowrap;",
            "}",
            "",
            ".hu-root .hu-source-table tbody tr {",
            "    background: transparent !important;",
            "    transition: background-color .16s ease;",
            "}",
            "",
            ".hu-root .hu-source-table tbody tr:hover {",
            "    background: var(--hu-row-hover) !important;",
            "}",
            "",
            ".hu-root .hu-source-table tbody td {",
            "    margin: 0;",
            "    padding: 12px 14px !important;",
            "    border: 0 !important;",
            "    border-bottom: 1px solid var(--hu-border-soft) !important;",
            "    background: transparent !important;",
            "    color: var(--hu-text) !important;",
            "    font: 400 12.5px/1.5 var(--hu-font) !important;",
            "    vertical-align: middle !important;",
            "}",
            "",
            ".hu-root .hu-source-table tbody tr:last-child td {",
            "    border-bottom: 0 !important;",
            "}",
            "",
            ".hu-source-table .hu-col-name {",
            "    width: 17%;",
            "    white-space: nowrap;",
            "}",
            "",
            ".hu-source-table .hu-col-status {",
            "    width: 102px;",
            "    white-space: nowrap;",
            "}",
            "",
            ".hu-source-table .hu-col-actions {",
            "    width: 1%;",
            "    white-space: nowrap;",
            "}",
            "",
            ".hu-source-name {",
            "    color: var(--hu-ink);",
            "    font-size: 13px;",
            "    font-weight: 700;",
            "    letter-spacing: -.005em;",
            "}",
            "",
            ".hu-col-url {",
            "    color: var(--hu-text) !important;",
            "    font: 400 12px/1.6 var(--hu-mono) !important;",
            "    overflow-wrap: anywhere;",
            "    word-break: break-word;",
            "}",
            "",
            ".hu-root .ifacebadge.hu-status {",
            "    display: inline-flex !important;",
            "    align-items: center !important;",
            "    gap: 6px;",
            "    height: 23px;",
            "    padding: 0 9px !important;",
            "    border: 1px solid transparent !important;",
            "    border-radius: 999px !important;",
            "    background: none !important;",
            "    box-shadow: none !important;",
            "    font: 600 11px/1 var(--hu-font) !important;",
            "    letter-spacing: .02em;",
            "    white-space: nowrap;",
            "    vertical-align: middle;",
            "    text-shadow: none !important;",
            "}",
            "",
            ".hu-root .ifacebadge.hu-status::before {",
            "    content: \"\";",
            "    flex: 0 0 auto;",
            "    width: 6px;",
            "    height: 6px;",
            "    border-radius: 50%;",
            "    background: currentColor;",
            "}",
            "",
            ".hu-root .ifacebadge.hu-status.is-on {",
            "    color: #0e8870 !important;",
            "    background: rgba(16, 185, 129, .11) !important;",
            "    border-color: rgba(16, 185, 129, .20) !important;",
            "}",
            "",
            ".hu-root .ifacebadge.hu-status.is-on::before {",
            "    box-shadow: 0 0 0 2px rgba(16, 185, 129, .16);",
            "}",
            "",
            ".hu-root .ifacebadge.hu-status.is-off {",
            "    color: #74879a !important;",
            "    background: rgba(100, 116, 139, .09) !important;",
            "    border-color: rgba(100, 116, 139, .15) !important;",
            "}",
            "",
            ".hu-root .ifacebadge.hu-status.is-off::before {",
            "    box-shadow: 0 0 0 2px rgba(100, 116, 139, .12);",
            "}",
            "",
            ":root[data-darkmode=\"true\"]:has(#cbi-hostupdater) .hu-root .ifacebadge.hu-status.is-on {",
            "    color: #5eead4 !important;",
            "    background: rgba(45, 212, 191, .10) !important;",
            "    border-color: rgba(94, 234, 212, .22) !important;",
            "}",
            "",
            ":root[data-darkmode=\"true\"]:has(#cbi-hostupdater) .hu-root .ifacebadge.hu-status.is-off {",
            "    color: #8ba0b6 !important;",
            "    background: rgba(148, 163, 184, .12) !important;",
            "    border-color: rgba(148, 163, 184, .18) !important;",
            "}",
            "",
            ".hu-row-actions {",
            "    display: flex;",
            "    flex-wrap: nowrap;",
            "    align-items: center;",
            "    justify-content: flex-end;",
            "    gap: 6px;",
            "}",
            "",
            ".hu-source-table .hu-row-actions .hu-btn,",
            ".hu-manual-table .hu-actions-cell .hu-btn {",
            "    height: 30px !important;",
            "    min-height: 30px !important;",
            "    padding: 0 10px !important;",
            "    border-radius: 8px !important;",
            "    font-size: 12px !important;",
            "}",
            "",
            ".hu-list-summary {",
            "    margin-top: 10px;",
            "    color: var(--hu-muted);",
            "    font-size: 12px;",
            "    line-height: 1.6;",
            "    text-align: right;",
            "}",
            "",
            ".hu-list-summary strong,",
            ".hu-manual-summary strong {",
            "    color: var(--hu-teal-text);",
            "    font-weight: 700;",
            "    padding: 0 2px;",
            "}",
            "",
            ".hu-empty.alert-message.notice {",
            "    margin: 0 !important;",
            "    padding: 18px 16px !important;",
            "    border: 1px dashed var(--hu-empty-border) !important;",
            "    border-radius: 12px !important;",
            "    background: var(--hu-empty-bg) !important;",
            "    color: var(--hu-muted) !important;",
            "    font: 400 12.5px/1.6 var(--hu-font) !important;",
            "    text-align: center;",
            "    box-shadow: none !important;",
            "}",
            "",
            ".hu-empty.alert-message.notice::before {",
            "    display: none !important;",
            "    content: none !important;",
            "}",
            "",
            "/* ── Manual hosts ────────────────────────────────────────────────────── */",
            ".hu-manual-summary {",
            "    margin: 0 0 10px;",
            "    color: var(--hu-muted);",
            "    font-size: 12px;",
            "    line-height: 1.7;",
            "}",
            "",
            ".hu-manual .hu-table-wrap {",
            "    margin: 0;",
            "    border: 1px solid var(--hu-border-soft);",
            "    border-radius: 13px;",
            "    background: var(--hu-surface);",
            "    overflow-x: auto;",
            "}",
            "",
            ".hu-root .hu-manual-table {",
            "    width: 100%;",
            "    margin: 0;",
            "    border: 0;",
            "    border-collapse: separate;",
            "    border-spacing: 0;",
            "    background: transparent;",
            "    font-family: var(--hu-font);",
            "}",
            "",
            ".hu-root .hu-manual-table tbody tr {",
            "    transition: background-color .16s ease;",
            "}",
            "",
            ".hu-root .hu-manual-table tbody tr:hover {",
            "    background: var(--hu-row-hover) !important;",
            "}",
            "",
            ".hu-root .hu-manual-table tbody td {",
            "    margin: 0;",
            "    padding: 9px 11px !important;",
            "    border: 0 !important;",
            "    border-bottom: 1px solid var(--hu-border-soft) !important;",
            "    background: transparent !important;",
            "    color: var(--hu-text) !important;",
            "    font: 400 12.5px/1.6 var(--hu-font) !important;",
            "    vertical-align: middle !important;",
            "}",
            "",
            ".hu-root .hu-manual-table tbody tr:last-child td {",
            "    border-bottom: 0 !important;",
            "}",
            "",
            ".hu-root .hu-manual-table .hu-ip-cell {",
            "    color: var(--hu-text-soft) !important;",
            "    font: 400 12px/1.6 var(--hu-mono) !important;",
            "    white-space: nowrap;",
            "}",
            "",
            ".hu-hostname {",
            "    color: var(--hu-ink);",
            "    font-weight: 600;",
            "    overflow-wrap: anywhere;",
            "}",
            "",
            ".hu-manual-table .hu-actions-cell {",
            "    width: 1%;",
            "    text-align: right !important;",
            "    white-space: nowrap;",
            "}",
            "",
            ".hu-manual-add {",
            "    margin-top: 14px;",
            "    padding: 14px 15px 13px;",
            "    border: 1px solid var(--hu-border-soft);",
            "    border-radius: 14px;",
            "    background: linear-gradient(145deg, var(--hu-surface-soft), var(--hu-surface-tint));",
            "}",
            "",
            ".hu-root h4.hu-subtitle {",
            "    margin: 0 0 10px !important;",
            "    padding: 0 !important;",
            "    border: 0 !important;",
            "    background: none !important;",
            "    color: var(--hu-ink) !important;",
            "    font: 700 12.5px/1.5 var(--hu-font) !important;",
            "    letter-spacing: .01em;",
            "}",
            "",
            ".hu-manual-fields {",
            "    display: grid;",
            "    grid-template-columns: minmax(0, 1.08fr) minmax(0, 1fr) auto;",
            "    gap: 8px;",
            "    align-items: center;",
            "}",
            "",
            ".hu-manual-fields .hu-input {",
            "    width: 100%;",
            "    min-width: 0 !important;",
            "}",
            "",
            ".hu-manual-fields .hu-btn {",
            "    height: 38px !important;",
            "    min-height: 38px !important;",
            "    padding: 0 14px !important;",
            "}",
            "",
            ".hu-root .cbi-value-description.hu-footnote,",
            ".hu-root .cbi-value-description.hu-manual-note {",
            "    margin: 10px 0 0 !important;",
            "    padding: 0 !important;",
            "    color: var(--hu-muted) !important;",
            "    font: 400 11.5px/1.7 var(--hu-font) !important;",
            "    text-wrap: pretty;",
            "}",
            "",
            ".hu-root .cbi-value-description.hu-footnote::before,",
            ".hu-root .cbi-value-description.hu-manual-note::before {",
            "    display: none !important;",
            "    content: none !important;",
            "}",
            "",
            "/* ── Backup paths ────────────────────────────────────────────────────── */",
            ".hu-path-list {",
            "    display: flex;",
            "    flex-direction: column;",
            "    gap: 9px;",
            "    margin-bottom: 13px;",
            "}",
            "",
            ".hu-path-item {",
            "    padding: 10px 12px;",
            "    border: 1px solid var(--hu-border-soft);",
            "    border-radius: 11px;",
            "    background: var(--hu-surface-soft);",
            "}",
            "",
            ".hu-path-head {",
            "    display: flex;",
            "    align-items: center;",
            "    justify-content: space-between;",
            "    gap: 8px;",
            "    margin-bottom: 5px;",
            "}",
            "",
            ".hu-path-label {",
            "    color: var(--hu-muted);",
            "    font-size: 11.5px;",
            "    font-weight: 600;",
            "    line-height: 1.4;",
            "    letter-spacing: .02em;",
            "}",
            "",
            ".hu-pill {",
            "    display: inline-flex;",
            "    align-items: center;",
            "    height: 20px;",
            "    padding: 0 8px;",
            "    border: 1px solid transparent;",
            "    border-radius: 999px;",
            "    font: 600 10.5px/1 var(--hu-font);",
            "    white-space: nowrap;",
            "}",
            "",
            ".hu-pill.hu-pill--ok {",
            "    color: #0d8a74;",
            "    background: rgba(16, 185, 129, .11);",
            "    border-color: rgba(16, 185, 129, .18);",
            "}",
            "",
            ".hu-pill.hu-pill--warn {",
            "    color: #9a6114;",
            "    background: rgba(245, 158, 11, .12);",
            "    border-color: rgba(245, 158, 11, .22);",
            "}",
            "",
            ":root[data-darkmode=\"true\"]:has(#cbi-hostupdater) .hu-pill.hu-pill--ok {",
            "    color: #5eead4;",
            "    background: rgba(45, 212, 191, .12);",
            "    border-color: rgba(94, 234, 212, .22);",
            "}",
            "",
            ":root[data-darkmode=\"true\"]:has(#cbi-hostupdater) .hu-pill.hu-pill--warn {",
            "    color: #fbbf24;",
            "    background: rgba(245, 158, 11, .12);",
            "    border-color: rgba(251, 191, 36, .25);",
            "}",
            "",
            ".hu-root code.hu-path {",
            "    display: block;",
            "    margin: 0 !important;",
            "    padding: 0 !important;",
            "    border: 0 !important;",
            "    border-radius: 0 !important;",
            "    background: transparent !important;",
            "    box-shadow: none !important;",
            "    color: var(--hu-ink) !important;",
            "    font: 500 11.5px/1.6 var(--hu-mono) !important;",
            "    letter-spacing: -.01em;",
            "    overflow-wrap: anywhere;",
            "    word-break: break-all;",
            "    text-wrap: initial;",
            "}",
            "",
            ".hu-backup-note {",
            "    margin: 0 0 12px;",
            "    color: var(--hu-text);",
            "    font-size: 12.5px;",
            "    line-height: 1.7;",
            "    text-wrap: balance;",
            "}",
            "",
            ".hu-btn-row {",
            "    display: flex;",
            "    flex-wrap: wrap;",
            "    align-items: center;",
            "    gap: 8px;",
            "    margin: 0 0 10px;",
            "}",
            "",
            "/* ── Dark code panels (hosts + log) ──────────────────────────────────── */",
            ".hu-code-shell {",
            "    border: 1px solid var(--hu-code-border);",
            "    border-radius: 13px;",
            "    background: var(--hu-code-bg);",
            "    overflow: hidden;",
            "    box-shadow: inset 0 1px 0 rgba(255, 255, 255, .04);",
            "}",
            "",
            ".hu-panel-bar {",
            "    display: flex;",
            "    flex-wrap: wrap;",
            "    align-items: center;",
            "    justify-content: space-between;",
            "    gap: 8px;",
            "    padding: 9px 10px 9px 13px;",
            "    border-bottom: 1px solid var(--hu-code-border);",
            "    background: var(--hu-code-bar);",
            "}",
            "",
            ".hu-meta {",
            "    min-width: 0;",
            "    color: #a8bfd5;",
            "    font-size: 11.5px;",
            "    line-height: 1.6;",
            "    overflow-wrap: anywhere;",
            "}",
            "",
            ".hu-root code.hu-inline-code {",
            "    margin: 0 2px !important;",
            "    padding: 2px 6px !important;",
            "    border: 1px solid rgba(148, 197, 255, .16) !important;",
            "    border-radius: 5px !important;",
            "    background: rgba(148, 197, 255, .09) !important;",
            "    color: #c8e0f7 !important;",
            "    font: 500 11px/1.5 var(--hu-mono) !important;",
            "    word-break: break-all;",
            "}",
            "",
            ".hu-mini-actions {",
            "    display: flex;",
            "    flex-wrap: wrap;",
            "    align-items: center;",
            "    gap: 6px;",
            "    margin-left: auto;",
            "}",
            "",
            ".hu-mini-actions .hu-btn {",
            "    height: 29px !important;",
            "    min-height: 29px !important;",
            "    padding: 0 9px !important;",
            "    border-radius: 8px !important;",
            "    font-size: 11.5px !important;",
            "}",
            "",
            ".hu-code-shell .hu-btn.cbi-button-neutral {",
            "    color: #d7e9fa !important;",
            "    background: rgba(148, 197, 255, .09) !important;",
            "    border-color: rgba(148, 197, 255, .18) !important;",
            "}",
            "",
            ".hu-code-shell .hu-btn.cbi-button-neutral:hover {",
            "    color: #ffffff !important;",
            "    background: rgba(148, 197, 255, .17) !important;",
            "    border-color: rgba(148, 197, 255, .38) !important;",
            "    box-shadow: 0 0 0 3px rgba(148, 197, 255, .10) !important;",
            "}",
            "",
            ".hu-code-shell .hu-btn.cbi-button-negative {",
            "    color: #ffb3bd !important;",
            "    background: rgba(244, 63, 94, .11) !important;",
            "    border-color: rgba(251, 113, 133, .22) !important;",
            "}",
            "",
            ".hu-code-shell .hu-btn.cbi-button-negative:hover {",
            "    color: #ffe4e6 !important;",
            "    background: rgba(244, 63, 94, .20) !important;",
            "    border-color: rgba(251, 113, 133, .50) !important;",
            "    box-shadow: 0 0 0 3px rgba(244, 63, 94, .11) !important;",
            "}",
            "",
            ".hu-root pre.hu-code {",
            "    box-sizing: border-box;",
            "    width: 100%;",
            "    min-height: 72px;",
            "    max-height: 290px;",
            "    margin: 0 !important;",
            "    padding: 13px 14px !important;",
            "    border: 0 !important;",
            "    border-radius: 0 !important;",
            "    background: transparent !important;",
            "    color: #cfe2f4 !important;",
            "    font: 400 11.5px/1.75 var(--hu-mono) !important;",
            "    white-space: pre-wrap !important;",
            "    overflow-wrap: anywhere;",
            "    word-break: break-word !important;",
            "    overflow: auto;",
            "    box-shadow: none !important;",
            "    text-shadow: none !important;",
            "}",
            "",
            ".hu-root pre.hu-code.is-error {",
            "    color: #ffb3bd !important;",
            "}",
            "",
            ".hu-root pre.hu-code.is-empty {",
            "    color: #7f9ab5 !important;",
            "}",
            "",
            ".hu-code::-webkit-scrollbar,",
            ".hu-table-wrap::-webkit-scrollbar {",
            "    width: 8px;",
            "    height: 8px;",
            "}",
            "",
            ".hu-code::-webkit-scrollbar-thumb {",
            "    border-radius: 999px;",
            "    background: rgba(148, 163, 184, .35);",
            "}",
            "",
            ".hu-table-wrap::-webkit-scrollbar-thumb {",
            "    border-radius: 999px;",
            "    background: rgba(100, 116, 139, .25);",
            "}",
            "",
            ".hu-code::-webkit-scrollbar-track {",
            "    background: transparent;",
            "}",
            "",
            "/* ── Responsive ──────────────────────────────────────────────────────── */",
            "/* Desktop only: keep the host output panel in step with the height of",
            "   the manual-host card. The resize observer sets the explicit height",
            "   and .hu-synced; stacked mobile cards keep their natural heights. */",
            "@media (min-width: 1101px) {",
            "    .hu-root .hostupdater-row > .hu-card--manual {",
            "        align-self: start;",
            "        min-height: 400px;",
            "    }",
            "",
            "    .hu-root .hu-card--hosts.hu-synced pre.hu-hosts-code {",
            "        max-height: none;",
            "    }",
            "}",
            "",
            "@media (max-width: 1100px) {",
            "    .hostupdater-toprow,",
            "    .hostupdater-row {",
            "        grid-template-columns: minmax(0, 1fr);",
            "    }",
            "}",
            "",
            "@media (max-width: 1180px) {",
            "    .hu-manual-fields {",
            "        grid-template-columns: minmax(0, 1fr);",
            "    }",
            "",
            "    .hu-manual-fields .hu-btn {",
            "        justify-self: end;",
            "    }",
            "}",
            "",
            "@media (max-width: 900px) {",
            "    .hu-hero {",
            "        grid-template-columns: minmax(0, 1fr);",
            "        gap: 16px;",
            "        padding: 22px;",
            "    }",
            "",
            "    .hu-hero-stats {",
            "        width: 100%;",
            "        min-width: 0;",
            "    }",
            "}",
            "",
            "@media (max-width: 600px) {",
            "    #maincontent:has(#cbi-hostupdater) {",
            "        padding: 18px 14px 30px !important;",
            "    }",
            "",
            "    .hu-hero {",
            "        padding: 19px 18px;",
            "        border-radius: 17px;",
            "    }",
            "",
            "    .hu-hero-mark {",
            "        flex-basis: 46px;",
            "        width: 46px;",
            "        height: 46px;",
            "        border-radius: 13px;",
            "    }",
            "",
            "    .hu-hero-mark .hu-icon {",
            "        width: 23px;",
            "        height: 23px;",
            "    }",
            "",
            "    .hu-root h2.hu-hero-title {",
            "        font-size: 24px !important;",
            "    }",
            "",
            "    .hu-hero .cbi-map-descr.hu-hero-desc {",
            "        font-size: 12.5px !important;",
            "    }",
            "",
            "    .hu-hero-stats {",
            "        padding: 3px 0;",
            "    }",
            "",
            "    .hu-hero-stat {",
            "        padding: 6px 6px;",
            "    }",
            "",
            "    .hu-stat-label,",
            "    .hu-stat-note {",
            "        font-size: 10px;",
            "    }",
            "",
            "    .hu-stat-value {",
            "        font-size: 16px;",
            "    }",
            "",
            "    .hu-root .hu-card {",
            "        border-radius: 16px !important;",
            "    }",
            "",
            "    .hu-root .hu-card-head {",
            "        gap: 10px;",
            "        padding: 16px 16px 13px;",
            "    }",
            "",
            "    .hu-root .hu-card-body {",
            "        padding: 0 16px 17px;",
            "    }",
            "",
            "    .hu-card-mark {",
            "        flex-basis: 34px;",
            "        width: 34px;",
            "        height: 34px;",
            "        border-radius: 10px;",
            "    }",
            "",
            "    .hu-toolbar {",
            "        gap: 10px;",
            "        padding: 11px;",
            "    }",
            "",
            "    .hostupdater-add-source.hu-add-source {",
            "        flex-basis: 100%;",
            "    }",
            "",
            "    .hu-add-source .hu-name-input,",
            "    .hu-add-source .hu-url-input {",
            "        flex: 1 1 100%;",
            "        width: 100%;",
            "        min-width: 0;",
            "    }",
            "",
            "    .hu-add-source .hu-btn,",
            "    .hu-toolbar > .hu-btn {",
            "        width: 100% !important;",
            "    }",
            "",
            "    .hu-manual-fields .hu-btn {",
            "        justify-self: stretch;",
            "        width: 100% !important;",
            "    }",
            "",
            "    .hu-root .hu-card--auto > .cbi-section-node {",
            "        padding: 0 16px;",
            "    }",
            "",
            "    .hu-root .hu-card--auto .cbi-value {",
            "        grid-template-columns: 112px minmax(0, 1fr);",
            "        column-gap: 8px;",
            "    }",
            "",
            "    /* On phones each subscription becomes a compact two-line card. */",
            "    .hu-sources .hu-table-wrap {",
            "        border: 0;",
            "        background: transparent;",
            "        overflow-x: visible;",
            "    }",
            "",
            "    .hu-root .hu-source-table {",
            "        display: block;",
            "        width: 100%;",
            "        min-width: 0;",
            "    }",
            "",
            "    .hu-root .hu-source-table thead {",
            "        display: none;",
            "    }",
            "",
            "    .hu-root .hu-source-table tbody {",
            "        display: flex;",
            "        flex-direction: column;",
            "        gap: 9px;",
            "    }",
            "",
            "    .hu-root .hu-source-table tbody tr.hu-source-row {",
            "        display: grid;",
            "        grid-template-columns: minmax(0, 1fr) auto;",
            "        grid-template-areas:",
            "            \"name status\"",
            "            \"url url\"",
            "            \"actions actions\";",
            "        align-items: center;",
            "        gap: 6px 10px;",
            "        padding: 11px 12px 10px;",
            "        border: 1px solid var(--hu-border-soft);",
            "        border-radius: 12px;",
            "        background: var(--hu-surface-soft) !important;",
            "    }",
            "",
            "    .hu-root .hu-source-table tbody tr.hu-source-row:hover {",
            "        background: var(--hu-row-hover) !important;",
            "    }",
            "",
            "    .hu-root .hu-source-table tbody td {",
            "        display: block;",
            "        width: auto !important;",
            "        padding: 0 !important;",
            "        border: 0 !important;",
            "        white-space: normal !important;",
            "    }",
            "",
            "    .hu-source-table .hu-col-name {",
            "        grid-area: name;",
            "        min-width: 0;",
            "        overflow-wrap: anywhere;",
            "    }",
            "",
            "    .hu-source-table .hu-col-status {",
            "        grid-area: status;",
            "        justify-self: end;",
            "    }",
            "",
            "    .hu-source-table .hu-col-url {",
            "        grid-area: url;",
            "        color: var(--hu-muted) !important;",
            "        font-size: 11.5px !important;",
            "        line-height: 1.55 !important;",
            "        overflow-wrap: anywhere;",
            "    }",
            "",
            "    .hu-source-table .hu-col-actions {",
            "        grid-area: actions;",
            "        width: auto !important;",
            "    }",
            "",
            "    .hu-source-table .hu-row-actions {",
            "        flex-wrap: wrap;",
            "        justify-content: flex-start;",
            "        gap: 6px;",
            "        padding-top: 2px;",
            "    }",
            "",
            "    .hu-source-table .hu-row-actions .hu-btn {",
            "        height: 31px !important;",
            "        min-height: 31px !important;",
            "    }",
            "",
            "    .hu-root .hu-manual-table {",
            "        display: block;",
            "        width: 100%;",
            "    }",
            "",
            "    .hu-manual .hu-table-wrap {",
            "        border: 0;",
            "        background: transparent;",
            "        overflow-x: visible;",
            "    }",
            "",
            "    .hu-root .hu-manual-table thead {",
            "        display: none;",
            "    }",
            "",
            "    .hu-root .hu-manual-table tbody {",
            "        display: flex;",
            "        flex-direction: column;",
            "        gap: 8px;",
            "    }",
            "",
            "    .hu-root .hu-manual-table tbody tr {",
            "        display: grid;",
            "        grid-template-columns: minmax(0, 1fr) auto;",
            "        align-items: center;",
            "        gap: 2px 10px;",
            "        padding: 10px 11px;",
            "        border: 1px solid var(--hu-border-soft);",
            "        border-radius: 11px;",
            "        background: var(--hu-surface-soft) !important;",
            "    }",
            "",
            "    .hu-root .hu-manual-table tbody td {",
            "        display: block;",
            "        width: auto !important;",
            "        padding: 0 !important;",
            "        border: 0 !important;",
            "        white-space: normal !important;",
            "        background: transparent !important;",
            "    }",
            "",
            "    .hu-manual-table .hu-host-cell {",
            "        grid-column: 1;",
            "        grid-row: 1;",
            "        min-width: 0;",
            "    }",
            "",
            "    .hu-manual-table .hu-ip-cell {",
            "        grid-column: 1;",
            "        grid-row: 2;",
            "        min-width: 0;",
            "        white-space: normal !important;",
            "        overflow-wrap: anywhere;",
            "    }",
            "",
            "    .hu-manual-table .hu-actions-cell {",
            "        grid-column: 2;",
            "        grid-row: 1 / span 2;",
            "        align-self: center;",
            "    }",
            "",
            "}",
        ].join('\n'));
        var page = E('div', { 'class': 'hostupdater-page' }, [
            layoutStyle,
            sourcesBlock,
            E('div', { 'class': 'hostupdater-row' }, [ hostsBlock, manualBlock ]),
            logBlock
        ]);

        var hero = null;
        var heroCopy = null;
        var heroRefs = null;
        function updateHeroStats() {
            if (!heroRefs)
                return;
            var enabledCount = state.sources.filter(function(source) {
                return source.enabled;
            }).length;
            heroRefs.sourcesValue.textContent = String(state.sources.length);
            heroRefs.sourcesNote.textContent = '已启用 ' + enabledCount + ' 个';
            heroRefs.manualValue.textContent = String((state.manual || []).length);
            heroRefs.backupValue.textContent = state.backup ? '已就绪' : '待创建';
            heroRefs.backupNote.textContent = state.backup ? '可随时还原' : '更新前自动创建';
        }

        function redraw() {
            replaceContent(sourcesBox, buildSources());
            replaceContent(manualBox, buildManual());
            replaceContent(hostsBox, buildHosts());
            replaceContent(backupBox, buildBackup());
            replaceContent(logBox, buildLog());
            updateHeroStats();
            syncHostsCardHeight();
        }

        // LuCI builds a checkbox's id as cbXXXXXXXX, but gives its title
        // label the widget id instead. That leaves the label's for attribute
        // pointing at nothing (and produces a browser console error). Point
        // it at the real input; the label's built-in click handler still
        // clicks that input explicitly, so cancel the browser's duplicate
        // default activation to keep one click equal to one toggle.
        function repairNativeLabels(scope) {
            if (!scope)
                return;
            var labels = scope.querySelectorAll('.cbi-value-title[for]');
            for (var i = 0; i < labels.length; i++) {
                var label = labels[i];
                var field = label.nextElementSibling;
                if (!field)
                    continue;
                var target = field.querySelector('input:not([type="hidden"]), select, textarea');
                var oldFor = label.getAttribute('for');
                if (!target || !target.id || target.id === oldFor)
                    continue;
                if (target.getAttribute('data-widget-id') !== oldFor)
                    continue;
                label.setAttribute('for', target.id);
                if (!label.__huForRepair) {
                    label.__huForRepair = true;
                    label.addEventListener('click', function(ev) {
                        ev.preventDefault();
                    });
                }
            }
        }

        // Keep the current-hosts card as tall as the manual-host card on
        // desktop. The manual card opts out of the grid's stretch alignment
        // (and has a 400px minimum), so its measured height is its natural
        // content height and cannot feed back into this adjustment.
        var hostsHeightObserver = null;

        function syncHostsCardHeight() {
            if (!hostsBlock || !manualBlock)
                return;
            var desktop = typeof window.matchMedia === 'function' &&
                window.matchMedia('(min-width: 1101px)').matches;
            var rightHeight = desktop && typeof manualBlock.getBoundingClientRect === 'function'
                ? manualBlock.getBoundingClientRect().height
                : 0;
            if (!(rightHeight > 0)) {
                hostsBlock.classList.remove('hu-synced');
                hostsBlock.style.removeProperty('height');
                return;
            }
            hostsBlock.style.height = Math.max(400, rightHeight) + 'px';
            hostsBlock.classList.add('hu-synced');
        }

        if (typeof window.matchMedia === 'function') {
            var hostsLayoutQuery = window.matchMedia('(min-width: 1101px)');
            if (typeof hostsLayoutQuery.addEventListener === 'function')
                hostsLayoutQuery.addEventListener('change', syncHostsCardHeight);
            else if (typeof hostsLayoutQuery.addListener === 'function')
                hostsLayoutQuery.addListener(syncHostsCardHeight);
        }
        if (typeof window.ResizeObserver === 'function')
            hostsHeightObserver = new window.ResizeObserver(syncHostsCardHeight);
        if (hostsHeightObserver)
            hostsHeightObserver.observe(manualBlock);

        redraw();

        // LuCI re-renders a form map after saving or resetting it. That clears
        // the map element, so the custom page must be re-attached every time
        // the native renderer finishes; otherwise it disappears during
        // "Save & Apply" until the page reloads.
        function decorateMap(mapNode) {
            mapNode.classList.add('hu-root');

            // Place “备份与还原” to the right of the built-in auto-update
            // options. Moving the live section keeps LuCI's form bindings.
            var autoSection = mapNode.querySelector('.cbi-section');
            var topRow = E('div', { 'class': 'hostupdater-toprow' });
            if (autoSection) {
                autoSection.classList.add('hu-card', 'hu-card--auto');
                repairNativeLabels(autoSection);
                autoSection.insertBefore(E('div', { 'class': 'hu-card-head' }, [
                    E('div', { 'class': 'hu-card-mark hu-tone--auto' }, iconSpan('clock')),
                    E('div', { 'class': 'hu-card-heading' }, [
                        E('h3', { 'class': 'hu-card-title' }, '自动更新'),
                        E('p', { 'class': 'cbi-value-description hu-card-desc' }, '按设定的间隔，由定时任务刷新已启用的订阅源。')
                    ])
                ]), autoSection.firstChild);
                topRow.appendChild(autoSection);
            }
            topRow.appendChild(backupBlock);
            mapNode.appendChild(topRow);

            // Turn LuCI's plain title and description into a compact overview
            // banner. The hero shell is reused, while the native title and
            // description nodes are taken from the most recent render.
            if (!hero) {
                heroCopy = E('div', { 'class': 'hu-hero-copy' });

                function makeStat(label) {
                    var value = E('span', { 'class': 'hu-stat-value' }, '—');
                    var note = E('span', { 'class': 'hu-stat-note' }, '');
                    return {
                        value: value,
                        note: note,
                        node: E('div', { 'class': 'hu-hero-stat' }, [
                            E('span', { 'class': 'hu-stat-label' }, label),
                            value,
                            note
                        ])
                    };
                }
                var statSources = makeStat('订阅源');
                var statManual = makeStat('手动记录');
                var statBackup = makeStat('原始备份');
                heroRefs = {
                    sourcesValue: statSources.value,
                    sourcesNote: statSources.note,
                    manualValue: statManual.value,
                    backupValue: statBackup.value,
                    backupNote: statBackup.note
                };
                hero = E('div', { 'class': 'hu-hero' }, [
                    E('div', { 'class': 'hu-hero-main' }, [
                        E('div', { 'class': 'hu-hero-mark' }, iconSpan('server')),
                        heroCopy
                    ]),
                    E('div', { 'class': 'hu-hero-stats' }, [
                        statSources.node, statManual.node, statBackup.node
                    ])
                ]);
            }

            while (heroCopy.firstChild)
                heroCopy.removeChild(heroCopy.firstChild);
            heroCopy.appendChild(E('div', { 'class': 'hu-eyebrow' }, [
                E('span', { 'class': 'hu-eyebrow-dot' }),
                'OPENWRT · HOSTS 管理'
            ]));
            var nativeTitle = mapNode.querySelector('h2[name="content"]');
            var nativeDescription = mapNode.querySelector('.cbi-map-descr');
            if (nativeTitle) {
                nativeTitle.classList.add('hu-hero-title');
                heroCopy.appendChild(nativeTitle);
            }
            if (nativeDescription) {
                nativeDescription.classList.add('hu-hero-desc');
                heroCopy.appendChild(nativeDescription);
            }

            updateHeroStats();
            mapNode.insertBefore(hero, mapNode.firstChild);

            // The auto-update controls remain native LuCI form widgets. Their
            // changes are committed only by the native Save / Save & Apply
            // actions; do not save or reload the service on input changes.
            mapNode.appendChild(page);
            syncHostsCardHeight();
            return mapNode;
        }

        return m.render().then(function(mapNode) {
            var nativeRenderContents = m.renderContents;
            m.renderContents = function() {
                return nativeRenderContents.apply(this, arguments).then(function(rendered) {
                    return decorateMap(rendered);
                });
            };
            return decorateMap(mapNode);
        });
    }
});
