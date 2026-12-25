const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');

const dom = new JSDOM('<!doctype html><html><body><div id="view" class="luci"></div></body></html>', {
    url: 'http://router/cgi-bin/luci/admin/services/hostupdater'
});
const { window } = dom;
const { document } = window;

// jsdom has no layout engine. These two browser APIs let the test exercise
// the height-sync wiring without claiming to measure real rendered pixels.
let desktop = true;
let resizeCallback = null;
let observedTarget = null;
const mediaListeners = [];
window.matchMedia = query => ({
    media: query,
    get matches() {
        return desktop;
    },
    addEventListener(type, callback) {
        if (type === 'change')
            mediaListeners.push(callback);
    }
});
window.ResizeObserver = class {
    constructor(callback) {
        resizeCallback = callback;
    }
    observe(target) {
        observedTarget = target;
    }
};

function E(tag, attrs, children) {
    if (attrs == null || typeof attrs !== 'object' || attrs instanceof window.Node || Array.isArray(attrs)) {
        children = attrs;
        attrs = {};
    }
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs || {})) {
        if (value == null || value === false)
            continue;
        if (key === 'click' || key.startsWith('on'))
            el.addEventListener(key.slice(2).toLowerCase(), value);
        else if (key === 'class')
            el.className = value;
        else if (key === 'value')
            el.value = value;
        else
            el.setAttribute(key, value === true ? '' : String(value));
    }
    (function append(child) {
        if (child == null || child === false)
            return;
        if (Array.isArray(child))
            child.forEach(append);
        else if (child instanceof window.Node)
            el.appendChild(child);
        else
            el.appendChild(document.createTextNode(String(child)));
    })(children);
    return el;
}

let lastMap = null;
let checkboxSerial = 0;

class FakeMap {
    constructor() {
        lastMap = this;
    }
    section() {
        return { option() { return {}; } };
    }
    render() {
        const view = document.getElementById('view');
        const mapNode = E('div', { class: 'cbi-map', id: 'cbi-hostupdater' });
        view.replaceChildren(mapNode);
        return this.renderContents();
    }
    renderContents() {
        const mapEl = document.getElementById('cbi-hostupdater');
        while (mapEl.firstChild)
            mapEl.removeChild(mapEl.firstChild);
        mapEl.appendChild(E('h2', { name: 'content' }, 'Host Updater'));
        mapEl.appendChild(E('p', { class: 'cbi-map-descr' }, 'Description'));

        // Mirrors LuCI 25.12 CBI.Value + ui.Checkbox: the title label's for
        // points at the widget id, while the actual input gets a generated
        // cbXXXXXXXX id and carries the widget id in data-widget-id.
        const widgetId = 'widget.cbid.hostupdater.main.enabled';
        const checkboxId = 'cb' + String(++checkboxSerial).padStart(8, '0');
        const checkbox = E('input', {
            type: 'checkbox',
            id: checkboxId,
            'data-widget-id': widgetId,
            value: '1'
        });
        const checkboxTitle = E('label', { class: 'cbi-value-title', for: widgetId }, '启用自动更新');
        checkboxTitle.addEventListener('click', ev => {
            const node = ev.currentTarget;
            const elem = node.nextElementSibling.querySelector(`#${node.getAttribute('for')}`) ??
                node.nextElementSibling.querySelector(`[data-widget-id="${node.getAttribute('for')}"]`);
            if (elem) {
                elem.click();
                elem.focus();
            }
        });
        const checkboxValue = E('div', { class: 'cbi-value', id: 'cbi-hostupdater-main-enabled' }, [
            checkboxTitle,
            E('div', { class: 'cbi-value-field' }, [
                E('div', { class: 'cbi-checkbox', id: 'cbid.hostupdater.main.enabled' }, [
                    checkbox,
                    E('label', { for: checkboxId })
                ]),
                E('div', { class: 'cbi-value-description' }, '开启后按间隔更新。')
            ])
        ]);

        // The native interval widget already uses the same id for both the
        // title label and the visible input; it must be left alone.
        const intervalId = 'widget.cbid.hostupdater.main.interval';
        const intervalInput = E('input', { type: 'text', id: intervalId, value: '3' });
        const intervalLabel = E('label', { class: 'cbi-value-title', for: intervalId }, '更新间隔（小时）');
        const intervalValue = E('div', { class: 'cbi-value', id: 'cbi-hostupdater-main-interval' }, [
            intervalLabel,
            E('div', { class: 'cbi-value-field' }, [intervalInput])
        ]);

        mapEl.appendChild(E('div', { class: 'cbi-section' }, [
            E('div', { class: 'cbi-section-node' }, [checkboxValue, intervalValue])
        ]));
        return Promise.resolve(mapEl);
    }
    save() {
        return new Promise(resolve => setTimeout(resolve, 5))
            .then(() => this.renderContents())
            .then(() => 'saved');
    }
}

const form = { Map: FakeMap, NamedSection: function() {}, Flag: function() {}, Value: function() {} };
const fsStub = { read: () => Promise.resolve(''), stat: () => Promise.reject(new Error('none')), exec: () => Promise.resolve({ code: 0, stdout: '', stderr: '' }) };
const L = { resolveDefault: promise => promise.catch(() => null) };
const sandbox = { E, L, fs: fsStub, form, view: { extend: object => object }, window, document, console, Promise, setTimeout };
vm.createContext(sandbox);
const sourceRoot = path.join(__dirname, '..');
const viewSource = fs.readFileSync(path.join(sourceRoot, 'files', 'www', 'luci-static', 'resources', 'view', 'hostupdater.js'), 'utf8');
const view = vm.runInContext('(function() {\n' + viewSource + '\n})()', sandbox, { filename: 'hostupdater.js' });

const initial = {
    sources: [{ name: 'sample', url: 'https://example.com/a', enabled: true }],
    backup: true,
    log: 'ready',
    hosts: { text: Array.from({ length: 84 }, (_, i) => `192.168.1.${i % 250} host-${i}.lan`).join('\n'), error: null },
    manual: [
        { ip: '192.168.1.10', hostname: 'api.example.org' },
        { ip: '192.168.1.11', hostname: 'img.example.org' },
        { ip: '192.168.1.12', hostname: 'www.example.org' }
    ],
    busy: false
};

function inspectCheckbox(mapNode, name) {
    const auto = mapNode.querySelector(':scope > .hostupdater-toprow > .hu-card--auto');
    const title = auto.querySelectorAll('.cbi-value-title[for]')[0];
    const checkbox = auto.querySelector('.cbi-checkbox input[type="checkbox"]');
    const hiddenLabel = auto.querySelector('.cbi-checkbox > label');
    assert.ok(title && checkbox && hiddenLabel, name + ': native controls present');
    assert.match(checkbox.id, /^cb[0-9a-f]{8}$/, name + ': real checkbox id');
    assert.equal(title.getAttribute('for'), checkbox.id, name + ': title label points at real input');
    assert.equal(title.control, checkbox, name + ': label.control resolves');
    assert.equal(hiddenLabel.getAttribute('for'), checkbox.id, name + ': inner switch label unchanged and valid');
    assert.equal(title.__huForRepair, true, name + ': label click handled');
    const inputs = auto.querySelectorAll('.cbi-value-title[for]').length;
    const intervalTitle = auto.querySelectorAll('.cbi-value-title[for]')[1];
    const intervalInput = auto.querySelector('.cbi-value-field input[type="text"]');
    assert.equal(inputs, 2, name + ': both native titles present');
    assert.equal(intervalTitle.getAttribute('for'), intervalInput.id, name + ': native interval label untouched and valid');
    assert.equal(intervalTitle.__huForRepair, undefined, name + ': valid label not modified');
    assert.equal(checkbox.checked, false, name + ': checkbox starts unchecked');
    title.click();
    assert.equal(checkbox.checked, true, name + ': one title click checks once');
    title.click();
    assert.equal(checkbox.checked, false, name + ': second title click unchecks once');
    return checkbox;
}

(async () => {
    const mapNode = await view.render(initial);
    const firstCheckbox = inspectCheckbox(mapNode, 'initial');
    assert.equal(firstCheckbox.id, 'cb00000001', 'first generated input id is fixed in fixture');

    // CSS contract for the two-column auto-height layout.
    const css = [...mapNode.querySelectorAll('style')].map(style => style.textContent).join('\n');
    assert.match(css, /@media \(min-width: 1101px\) \{[\s\S]*?\.hu-root \.hostupdater-row > \.hu-card--manual \{[\s\S]*?align-self: start;[\s\S]*?min-height: 400px;[\s\S]*?\}/,
        'desktop manual card is independent with a 400px floor');
    assert.match(css, /\.hu-root \.hu-card--hosts\.hu-synced pre\.hu-hosts-code \{\s*max-height: none;\s*\}/,
        'synced hosts output removes the 290px cap');
    assert.match(css, /\.hu-root \.hu-card--hosts > \.hu-card-body \{[\s\S]*?min-height: 0;[\s\S]*?\}/,
        'hosts card body can shrink inside the explicit height');
    assert.match(css, /\.hu-root \.hu-card--hosts \.hu-hosts-shell \{[\s\S]*?min-height: 0;[\s\S]*?\}/,
        'hosts shell can shrink inside the explicit height');

    // Height-sync wiring. Physical heights come from a controlled stub; a
    // real Chromium layout check is kept separate from this logic test.
    const row = mapNode.querySelector('.hostupdater-row');
    const hosts = row.querySelector(':scope > .hu-card--hosts');
    const manual = row.querySelector(':scope > .hu-card--manual');
    const hostsPre = hosts.querySelector('pre.hu-hosts-code');
    assert.equal(observedTarget, manual, 'observer watches the manual-host card');
    assert.equal(mediaListeners.length, 1, 'desktop breakpoint listener registered');
    assert.equal(hosts.classList.contains('hu-synced'), false, 'detached zero-size render is not marked synced');
    assert.equal(hosts.style.height, '', 'detached render has no explicit height');

    let rightHeight = 480;
    manual.getBoundingClientRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 600, bottom: rightHeight, width: 600, height: rightHeight });
    resizeCallback();
    assert.equal(hosts.style.height, '480px', 'hosts card follows manual card at 480px');
    assert.equal(hosts.classList.contains('hu-synced'), true, 'hosts pre cap released after sync');
    assert.ok(hosts.querySelector('pre.hu-hosts-code') === hostsPre, 'terminal node reused');

    rightHeight = 737.5;
    resizeCallback();
    assert.equal(hosts.style.height, '737.5px', 'hosts card follows fractional growth');

    rightHeight = 300;
    resizeCallback();
    assert.equal(hosts.style.height, '400px', 'minimum 400px floor is preserved');

    desktop = false;
    mediaListeners.forEach(callback => callback({ matches: false }));
    assert.equal(hosts.classList.contains('hu-synced'), false, 'mobile removes the sync class');
    assert.equal(hosts.style.height, '', 'mobile removes the inline height');

    desktop = true;
    mediaListeners.forEach(callback => callback({ matches: true }));
    assert.equal(hosts.style.height, '400px', 'returning to desktop re-reads manual height');
    rightHeight = 560;
    resizeCallback();
    assert.equal(hosts.style.height, '560px', 'growth after returning to desktop follows');

    // A native Save rebuilds the auto section itself. The fresh title label
    // must be repaired again, and the observer/listener wiring must survive.
    rightHeight = 620;
    resizeCallback();
    await lastMap.save();
    const secondCheckbox = inspectCheckbox(mapNode, 'after native save');
    assert.equal(secondCheckbox.id, 'cb00000002', 'native save generated a new checkbox input');
    assert.equal(mediaListeners.length, 1, 'save does not register duplicate breakpoint listeners');
    assert.equal(observedTarget, manual, 'observer still targets the persistent manual card');
    assert.equal(hosts.style.height, '620px', 'save re-sync preserves the latest height');

    rightHeight = 430;
    resizeCallback();
    assert.equal(hosts.style.height, '430px', 'shrink from the right updates the left after save');

    console.log(JSON.stringify({
        result: 'PASS',
        labelForRepaired: true,
        oneClickOneToggle: true,
        labelRepairedAgainAfterSave: true,
        heightChecks: ['480 -> 480px', '737.5 -> 737.5px', '300 -> 400px floor', 'mobile -> natural', 'desktop -> 400px', 'grow -> 560px', 'after save -> 620px', 'shrink -> 430px']
    }));
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
