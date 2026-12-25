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

function E(tag, attrs, children) {
    if (attrs == null || typeof attrs !== 'object' || attrs instanceof window.Node || Array.isArray(attrs)) {
        children = attrs;
        attrs = {};
    }
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs || {})) {
        if (value == null || value === false)
            continue;
        if (key === 'click' || key.startsWith('on')) {
            el.addEventListener(key.slice(2).toLowerCase(), value);
        } else if (key === 'class') {
            el.className = value;
        } else if (key === 'value') {
            el.value = value;
            el.setAttribute('value', String(value));
        } else {
            el.setAttribute(key, value === true ? '' : String(value));
        }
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
class FakeMap {
    constructor(name, title, description) {
        this.name = name;
        this.title = title;
        this.description = description;
        this.nativeRenderCount = 0;
        this.nativeSaveCount = 0;
        lastMap = this;
    }

    section() {
        return {
            option() {
                return {};
            }
        };
    }

    render() {
        const view = document.getElementById('view');
        const mapNode = E('div', { class: 'cbi-map', id: 'cbi-hostupdater' });
        view.replaceChildren(mapNode);
        // The real View appends its footer only after this promise resolves.
        return this.renderContents();
    }

    // Mirrors CBIMap.renderContents in LuCI 25.12: clear the existing map
    // element, then rebuild the native title, description and form sections.
    renderContents() {
        const mapEl = document.getElementById('cbi-hostupdater');
        this.nativeRenderCount++;
        while (mapEl.firstChild)
            mapEl.removeChild(mapEl.firstChild);
        mapEl.appendChild(E('h2', { name: 'content' }, this.title));
        mapEl.appendChild(E('p', { class: 'cbi-map-descr' }, this.description));
        mapEl.appendChild(E('div', { class: 'cbi-section' }, [
            E('input', { type: 'checkbox', name: 'cbid.hostupdater.main.enabled' }),
            E('input', { type: 'text', name: 'cbid.hostupdater.main.interval', value: '3' })
        ]));
        return Promise.resolve(mapEl);
    }

    save() {
        this.nativeSaveCount++;
        // This is what the real CBIMap.save().then(this.renderContents.bind(this)) does.
        return new Promise(resolve => setTimeout(resolve, 5))
            .then(() => this.renderContents())
            .then(() => 'saved');
    }
}

const form = {
    Map: FakeMap,
    NamedSection: function NamedSection() {},
    Flag: function Flag() {},
    Value: function Value() {}
};
const fsStub = { read: () => Promise.resolve(''), stat: () => Promise.reject(new Error('none')), exec: () => Promise.resolve({ code: 0, stdout: '', stderr: '' }) };
const L = { resolveDefault: (promise, fallback) => promise.catch(() => fallback) };
const sandbox = { E, L, fs: fsStub, form, view: { extend: object => object }, window, document, console, Promise, setTimeout };
vm.createContext(sandbox);
const sourceRoot = path.join(__dirname, '..');
const viewSource = fs.readFileSync(path.join(sourceRoot, 'files', 'www', 'luci-static', 'resources', 'view', 'hostupdater.js'), 'utf8');
// LuCI loads view modules through a function wrapper, which permits the
// module's top-level `return view.extend(...)`.
const view = vm.runInContext('(function() {\n' + viewSource + '\n})()', sandbox, { filename: 'hostupdater.js' });

const initial = {
    sources: [
        { name: 'sample-a', url: 'https://example.com/a', enabled: true },
        { name: 'sample-b', url: 'https://example.com/b', enabled: false }
    ],
    backup: true,
    log: 'ready',
    hosts: { text: '127.0.0.1 localhost', error: null },
    manual: [{ ip: '192.168.1.10', hostname: 'router.lan' }],
    busy: false
};

function inspect(label, mapNode, expected) {
    const hero = mapNode.querySelector('.hu-hero');
    const topRow = mapNode.querySelector(':scope > .hostupdater-toprow');
    const auto = topRow && topRow.querySelector(':scope > .hu-card--auto');
    const backup = topRow && topRow.querySelector(':scope > .hu-card--backup');
    const sources = mapNode.querySelector(':scope > .hostupdater-page > .hu-card--sources');
    const hosts = mapNode.querySelector(':scope > .hostupdater-page > .hostupdater-row > .hu-card--hosts');
    const log = mapNode.querySelector(':scope > .hostupdater-page > .hu-card--log');
    assert.ok(hero, label + ': hero is attached');
    assert.ok(mapNode.classList.contains('hu-root'), label + ': map is decorated');
    assert.equal(mapNode.firstElementChild, hero, label + ': hero is first');
    assert.equal(hero.querySelectorAll('.hu-hero-title').length, 1, label + ': one hero title');
    assert.equal(hero.querySelector('.hu-hero-title').textContent, 'Host Updater', label + ': live title');
    assert.equal(hero.querySelector('.hu-hero-title').parentElement, hero.querySelector('.hu-hero-copy'), label + ': title lives in hero copy');
    assert.equal(hero.querySelectorAll('.hu-eyebrow').length, 1, label + ': one eyebrow');
    assert.equal(topRow.querySelectorAll(':scope > .hu-card--auto').length, 1, label + ': one auto card');
    assert.equal(auto.querySelectorAll(':scope > .hu-card-head').length, 1, label + ': one auto heading');
    assert.equal(auto.querySelectorAll('input[type="checkbox"]').length, 1, label + ': live native checkbox');
    assert.equal(auto.querySelector('input[type="checkbox"]').isConnected, true, label + ': checkbox connected');
    assert.equal(topRow.querySelectorAll(':scope > .hu-card--backup').length, 1, label + ': one backup card');
    assert.equal(backup.querySelector('.hu-card-title').textContent, '备份与还原', label + ': backup content');
    assert.equal(mapNode.querySelectorAll('.hu-card--sources').length, 1, label + ': one sources card');
    assert.equal(mapNode.querySelectorAll('.hu-card--hosts').length, 1, label + ': one hosts card');
    assert.equal(mapNode.querySelectorAll('.hu-card--manual').length, 1, label + ': one manual card');
    assert.equal(mapNode.querySelectorAll('.hu-card--log').length, 1, label + ': one log card');
    assert.ok(sources && hosts && log, label + ': page cards attached');
    assert.equal(sources.querySelectorAll('.hu-source-row').length, 2, label + ': two rendered sources');
    assert.equal(mapNode.querySelectorAll('.hu-hero').length, 1, label + ': no duplicate hero');
    assert.equal(mapNode.querySelectorAll('.hostupdater-toprow').length, 1, label + ': no duplicate top row');
    assert.equal(mapNode.querySelectorAll('.hostupdater-page').length, 1, label + ': no duplicate page');
    assert.equal(hero.querySelectorAll('.hu-stat-value')[0].textContent, '2', label + ': source stat');
    assert.equal(hero.querySelectorAll('.hu-stat-value')[1].textContent, '1', label + ': manual stat');
    assert.equal(hero.querySelectorAll('.hu-stat-value')[2].textContent, '已就绪', label + ': backup stat');
    const titles = [...hero.querySelectorAll('.hu-hero-copy > *')].map(node => node.className);
    assert.deepEqual(titles, ['hu-eyebrow', 'hu-hero-title', 'cbi-map-descr hu-hero-desc'], label + ': one copy block');
    assert.equal(mapNode.lastElementChild, mapNode.querySelector('.hostupdater-page'), label + ': page stays after native sections');
    assert.equal(mapNode.querySelectorAll('.cbi-section').length, expected.nativeSections, label + ': total section count (1 native + 5 content cards)');
    const nativeSection = mapNode.querySelector(':scope > .hostupdater-toprow > .hu-card--auto');
    assert.equal(nativeSection, auto, label + ': live native section is the auto card');
    const ids = { mapNode, hero, auto, backup, page: mapNode.querySelector('.hostupdater-page') };
    return ids;
}

(async () => {
    const mapNode = await view.render(initial);
    // Mirrors View.__init__: place the rendered map in #view, then add the
    // native footer as a sibling outside the map.
    document.getElementById('view').appendChild(E('div', { class: 'cbi-page-actions' }, [
        E('button', { class: 'cbi-button cbi-button-apply' }, 'Save & Apply')
    ]));
    const before = inspect('initial render', mapNode, { nativeSections: 6 });
    assert.equal(mapNode.parentElement.id, 'view', 'initial root mounted');
    assert.equal(document.querySelectorAll('.cbi-page-actions').length, 1, 'native footer remains separate');
    assert.equal(mapNode.contains(document.querySelector('.cbi-page-actions')), false, 'footer is not inside map');
    assert.equal(typeof mapNode, 'object');
    const firstNativeCheckbox = before.auto.querySelector('input[type="checkbox"]');
    assert.equal(firstNativeCheckbox.getAttribute('name'), 'cbid.hostupdater.main.enabled');

    // Choose new native settings before Save & Apply; no input handler should save.
    firstNativeCheckbox.checked = true;
    firstNativeCheckbox.dispatchEvent(new window.Event('change', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(before.hero.isConnected, true, 'change event alone leaves UI mounted');

    // First native save: clear + re-render map. Before r6 this left only the
    // native checkbox/form and the hero, sections and content were detached.
    assert.ok(lastMap, 'harness captured map instance');
    const firstSave = await lastMap.save();
    assert.equal(firstSave, 'saved');
    assert.equal(lastMap.nativeSaveCount, 1);
    assert.equal(lastMap.nativeRenderCount, 2, 'native re-render ran once during save');
    assert.equal(document.getElementById('cbi-hostupdater'), mapNode, 'same map element');
    const afterFirstSave = inspect('immediately after first native re-render', mapNode, { nativeSections: 6 });
    assert.equal(afterFirstSave.hero, before.hero, 'hero shell is reused');
    assert.equal(afterFirstSave.page, before.page, 'page is the same persistent node');
    assert.equal(afterFirstSave.backup, before.backup, 'backup section is reused');
    assert.notEqual(afterFirstSave.auto, before.auto, 'auto section comes from new native render');
    assert.ok(afterFirstSave.auto.isConnected, 'new native auto section is reattached');
    assert.equal(mapNode.contains(document.querySelector('.cbi-page-actions')), false, 'footer still separate after save');

    // A subsequent Save-only cycle does the same clear/re-render again.
    const secondSave = await lastMap.save();
    assert.equal(secondSave, 'saved');
    const afterSecondSave = inspect('immediately after second native re-render', mapNode, { nativeSections: 6 });
    assert.equal(afterSecondSave.hero, before.hero, 'hero shell survives another save');
    assert.notEqual(afterSecondSave.auto, afterFirstSave.auto, 'second save gets another native section');
    assert.equal(mapNode.querySelectorAll('.hu-eyebrow').length, 1, 'eyebrow count still one');
    assert.equal(mapNode.querySelectorAll('.hu-hero-title').length, 1, 'title count still one');
    console.log(JSON.stringify({
        result: 'PASS',
        nativeRendersObserved: lastMap.nativeRenderCount,
        nativeSavesObserved: lastMap.nativeSaveCount,
        heroReused: afterSecondSave.hero === before.hero,
        backupReused: afterSecondSave.backup === before.backup,
        newAutoSectionAfterEveryNativeRender: afterSecondSave.auto !== before.auto,
        finalChildOrder: [...mapNode.children].map(node => node.className),
        cardCountsAfterSecondSave: {
            hero: mapNode.querySelectorAll('.hu-hero').length,
            auto: mapNode.querySelectorAll('.hu-card--auto').length,
            backup: mapNode.querySelectorAll('.hu-card--backup').length,
            sources: mapNode.querySelectorAll('.hu-card--sources').length,
            hosts: mapNode.querySelectorAll('.hu-card--hosts').length,
            manual: mapNode.querySelectorAll('.hu-card--manual').length,
            log: mapNode.querySelectorAll('.hu-card--log').length
        }
    }));
})().catch(error => { console.error(error); process.exitCode = 1; });
