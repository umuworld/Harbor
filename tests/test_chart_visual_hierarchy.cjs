'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../static/chart.js'), 'utf8');
const HOUR = 3600000;
const BASE = Date.UTC(2026, 9, 1);
const candles = Array.from({length: 300}, (_, i) => ({
  t: BASE + i * HOUR,
  open: 100 + i * 0.2,
  high: 103 + i * 0.2,
  low: 98 + i * 0.2,
  close: 101 + i * 0.2,
  volume: 1000 + i * 5,
  confirmed: true,
}));

function makeHarness(initialStorage = []) {
  function element(tag = 'div') {
    const classes = new Set();
    const children = [];
    let rawHtml = '';
    const el = {
      tagName: tag.toUpperCase(),
      id: '',
      className: '',
      get innerHTML() { return rawHtml; },
      set innerHTML(v) { rawHtml = String(v); if (!v) children.length = 0; },
      textContent: '',
      value: '',
      disabled: false,
      title: '',
      style: {},
      clientWidth: 1000,
      clientHeight: 580,
      handlers: {},
      attributes: {},
      children,
      classList: {
        add: k => classes.add(k),
        remove: k => classes.delete(k),
        contains: k => classes.has(k),
        toggle(k, on) {
          if (on === undefined) on = !classes.has(k);
          on ? classes.add(k) : classes.delete(k);
        },
      },
      addEventListener(k, fn) { this.handlers[k] = fn; },
      setAttribute(k, v) { this.attributes[k] = String(v); },
      getAttribute(k) { return this.attributes[k] ?? null; },
      append(...nodes) { children.push(...nodes); },
      focus() {},
      setPointerCapture() {},
      getBoundingClientRect() { return {left: 0, top: 0, width: this.clientWidth, height: this.clientHeight}; },
      closest() { return null; },
    };
    return el;
  }
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  const svg = get('chart');
  svg.parentElement = element();
  get('drawing-color').value = '#FFD700';
  get('drawing-width').value = '1.5';
  get('chart-period').value = '1H';
  const toolButtons = ['select', 'trend', 'ray', 'horizontal', 'vertical', 'fib', 'rect']
    .map(tool => Object.assign(element('button'), {dataset: {tool}}));
  const hideControls = [Object.assign(element('button'), {dataset: {control: 'hide'}})];
  const storage = new Map(initialStorage);
  let id = 0;
  const context = {
    module: {exports: {}},
    window: {},
    document: {
      getElementById: get,
      createElement: tag => element(tag),
      querySelector: () => get('market-panel'),
      querySelectorAll: q => {
        if (q === '[data-tool]') return toolButtons;
        if (q === '[data-control="hide"]' || q === '[data-control]') return hideControls;
        return [];
      },
    },
    localStorage: {
      getItem: k => storage.get(k) ?? null,
      setItem: (k, v) => storage.set(k, v),
    },
    ResizeObserver: class { observe() {} },
    crypto: { randomUUID: () => 'shape-' + (++id) },
  };
  vm.runInNewContext(source, context);
  const chart = context.window.HarborChart;
  chart.setData({instId: 'BTC-USDT', period: '1H', environment: 'live', candles});
  const pointer = (x, y, target = svg) => ({clientX: x, clientY: y, target, pointerId: 1});
  function findIn(node, predicate) {
    if (predicate(node)) return node;
    for (const c of node.children || []) {
      const hit = findIn(c, predicate);
      if (hit) return hit;
    }
    return null;
  }
  return {chart, get, svg, toolButtons, hideControls, storage, pointer, findIn};
}

// 1. Z-index paint order: Grid < Fib < MA/Indicators < User Trendline < K-line Candles < Selected Handles
{
  const h = makeHarness();
  h.toolButtons.find(b => b.dataset.tool === 'fib').onclick();
  h.svg.handlers.pointerdown(h.pointer(260, 120));
  h.svg.handlers.pointerdown(h.pointer(620, 320));
  h.toolButtons.find(b => b.dataset.tool === 'trend').onclick();
  h.svg.handlers.pointerdown(h.pointer(200, 260));
  h.svg.handlers.pointerdown(h.pointer(700, 150));

  const html = h.svg.innerHTML;
  const gridIdx = html.indexOf('class="chart-grid"');
  const fibIdx = html.indexOf('class="chart-fib-layer"');
  const indIdx = html.indexOf('class="chart-indicators"');
  const drawIdx = html.indexOf('class="chart-drawings"');
  const candleIdx = html.indexOf('class="chart-candles"');
  const handleIdx = html.indexOf('class="chart-handles"');

  assert.ok(gridIdx > 0 && fibIdx > gridIdx, 'Fib layer paints above grid');
  assert.ok(indIdx > fibIdx, 'Indicators (MA) paint above Fib layer');
  assert.ok(drawIdx > indIdx, 'User hand-drawn lines paint above MA indicators');
  assert.ok(candleIdx > drawIdx, 'K-line candles paint above user drawings, MA, Fib and grid');
  assert.ok(handleIdx > candleIdx, 'Selected anchor handles stay accessible above candles');
  assert.match(html, /class="chart-candles" pointer-events="none"/, 'Candle layer lets pointer events reach drawings below');

  // 2. MA line width (1px), opacity (0.6), desaturated colors
  const indHtml = html.slice(indIdx, drawIdx);
  const maPaths = [...indHtml.matchAll(/<path [^>]*stroke="([^"]+)" stroke-width="([\d.]+)" stroke-opacity="([\d.]+)"/g)];
  assert.equal(maPaths.length, 4, 'Four default MA curves rendered');
  for (const [, stroke, sw, op] of maPaths) {
    assert.ok(Number(sw) >= 1 && Number(sw) <= 1.2, `MA stroke-width ${sw} should be 1~1.2px`);
    assert.ok(Number(op) >= 0.55 && Number(op) <= 0.65, `MA stroke-opacity ${op} should be 0.55~0.65`);
    assert.ok(['#C99A4E', '#5A9EC4', '#9A74AC', '#9AA3B0'].includes(stroke), `MA color ${stroke} should be muted`);
  }

  // 3. Fibonacci bands (0.045), 1px lines at 0.45~0.55 opacity, right-edge 11px labels with lowered opacity
  // Click blank space to deselect trendline so both fib & trendline are in unselected state
  h.svg.handlers.pointerdown(h.pointer(860, 80));
  h.svg.handlers.pointerup();
  const unselectedHtml = h.svg.innerHTML;
  const fibSection = unselectedHtml.slice(unselectedHtml.indexOf('class="chart-fib-layer"'), unselectedHtml.indexOf('class="chart-indicators"'));
  const fibRects = [...fibSection.matchAll(/fill-opacity="(\.\d+)"/g)].map(m => Number(m[1]));
  assert.ok(fibRects.filter(v => v >= 0.04 && v <= 0.06).length >= 8, 'Fib backdrop fills should be 0.04~0.06 opacity');
  const fibLineOps = [...fibSection.matchAll(/stroke-width="([\d.]+)" stroke-opacity="(\.\d+)"/g)];
  assert.equal(fibLineOps.length, 9, 'Nine Fibonacci retracement lines');
  for (const [, sw, op] of fibLineOps) {
    assert.equal(Number(sw), 1, 'Unselected Fib horizontal lines should be 1px');
    assert.ok(Number(op) >= 0.45 && Number(op) <= 0.55, `Unselected Fib line opacity ${op} should be 0.45~0.55`);
  }
  const fibLabels = [...fibSection.matchAll(/<text x="([\d.]+)" y="[\d.]+" fill="[^"]+" font-size="([\d.]+)" text-anchor="end" fill-opacity="(\.\d+)" class="fib-label">/g)];
  assert.ok(fibLabels.length >= 4, 'Fibonacci labels rendered with right-alignment');
  for (const [, lx, fs, op] of fibLabels) {
    assert.ok(Number(lx) > 580 && Number(lx) <= 620, `Fib label x=${lx} should align to right edge of Fib region (620)`);
    assert.equal(Number(fs), 11, 'Fib label font-size should be 11px');
    assert.ok(Number(op) < 0.85, `Fib label opacity ${op} should be subdued`);
  }

  // 4. Trendline: 1.5px default width, 0.85 opacity unselected, 1.0 when hovered or selected
  const drawSection = unselectedHtml.slice(unselectedHtml.indexOf('class="chart-drawings"'), unselectedHtml.indexOf('class="chart-candles"'));
  assert.match(drawSection, /class="drawing-shape drawing-line\s*" opacity="\.85"/, 'Unselected trendline uses 0.85 opacity');
  assert.match(drawSection, /stroke-width="1\.5"/, 'Default trendline stroke width is 1.5px');

  const trendId = JSON.parse(h.storage.get('harbor.drawings.v1:live:BTC-USDT:1H')).find(s => s.type === 'trend').id;
  const fakeTarget = {closest: () => ({dataset: {shape: trendId}}), getAttribute: () => null};
  h.svg.handlers.pointermove(h.pointer(400, 200, fakeTarget));
  const hoverDraw = h.svg.innerHTML.slice(h.svg.innerHTML.indexOf('class="chart-drawings"'), h.svg.innerHTML.indexOf('class="chart-candles"'));
  assert.match(hoverDraw, /opacity="1"/, 'Hovered trendline highlights to opacity 1.0');

  // 5. Background grid lines softened
  const gridSection = unselectedHtml.slice(unselectedHtml.indexOf('class="chart-grid"'), unselectedHtml.indexOf('class="chart-fib-layer"'));
  assert.match(gridSection, /stroke-opacity="\.07"/, 'Horizontal grid lines softened to 0.07 opacity');
  assert.match(gridSection, /stroke-opacity="\.055"/, 'Vertical grid lines softened to 0.055 opacity');

  // 6. Quick visibility toggles: hide/show all indicators & hide/show all drawings
  const strip = h.get('chart-study-strip');
  const toggleStudies = h.findIn(strip, n => n.id === 'toggle-all-studies');
  const toggleDrawings = h.findIn(strip, n => n.id === 'toggle-all-drawings');
  assert.ok(toggleStudies && toggleDrawings, 'Quick visibility toggle buttons present in top-left study strip');

  // Hide all indicators -> pure naked K-line (no MA paths, no VOL subpanel)
  toggleStudies.onclick();
  let afterHideInd = h.svg.innerHTML;
  let indBody = afterHideInd.slice(afterHideInd.indexOf('class="chart-indicators"'), afterHideInd.indexOf('class="chart-drawings"'));
  assert.ok(!indBody.includes('<path '), 'Hiding all indicators removes MA curves');
  assert.ok(!afterHideInd.includes('VOL ·'), 'Hiding all indicators hides sub-panels too');
  const toggleStudiesAfter = h.findIn(strip, n => n.id === 'toggle-all-studies');
  assert.equal(toggleStudiesAfter.getAttribute('aria-pressed'), 'true');
  toggleStudiesAfter.onclick();
  assert.ok(h.svg.innerHTML.includes('VOL ·'), 'Clicking again restores previously visible indicators');

  // Hide all drawings -> both fib and trendline disappear and rail control stays synced
  const toggleDrawNow = h.findIn(strip, n => n.id === 'toggle-all-drawings');
  toggleDrawNow.onclick();
  assert.ok(!h.svg.innerHTML.includes('data-shape='), 'Hiding all drawings removes Fib and trendlines');
  assert.equal(h.hideControls[0].getAttribute('aria-pressed'), 'true', 'Left rail hide control stays synced');
  h.findIn(strip, n => n.id === 'toggle-all-drawings').onclick();
  assert.ok(h.svg.innerHTML.includes('data-shape='), 'Showing drawings restores Fib and trendlines');
  assert.equal(h.hideControls[0].getAttribute('aria-pressed'), 'false');
}

// 7. Legacy untouched defaults migrate to 1px + desaturated palette, custom settings preserved
{
  const legacySaved = {
    ma: {enabled: true, hidden: false, params: [10, 60, 120, 256], colors: ['#F5A623', '#29B6F6', '#AB47BC', '#E0E0E0'], width: 1.6, lineVisible: []},
    ema: {enabled: true, hidden: false, params: [9, 21], colors: ['#112233', '#445566', '#778899', '#AABBCC'], width: 2.4, lineVisible: []},
  };
  const h = makeHarness([['harbor.chart.studies.v2', JSON.stringify(legacySaved)]]);
  const migrated = JSON.parse(h.storage.get('harbor.chart.studies.v2'));
  assert.equal(migrated.ma.width, 1, 'Untouched legacy MA width 1.6 upgrades to 1px');
  assert.deepEqual(migrated.ma.colors.slice(0, 4), ['#C99A4E', '#5A9EC4', '#9A74AC', '#9AA3B0'], 'Untouched legacy MA colors soften');
  assert.equal(migrated.ema.width, 2.4, 'Custom user EMA width preserved');
  assert.equal(migrated.ema.colors[0], '#112233', 'Custom user EMA colors preserved');
}

// 8. CN red-up / green-down toggle switches candle palette, persists in localStorage, and notifies subscribers
{
  const h = makeHarness();
  assert.equal(h.chart.cnColors(), false, 'Default palette is international green-up / red-down');
  assert.ok(h.svg.innerHTML.includes('fill="#27d3b2"'), 'Up candles render teal-green in default mode');
  const events = [];
  h.chart.onColorModeChange = v => events.push(v);
  const btn = h.findIn(h.get('chart-study-strip'), n => n.id === 'toggle-cn-colors');
  assert.ok(btn, 'CN color mode toggle button present in top-left study strip');
  btn.onclick();
  assert.equal(h.chart.cnColors(), true, 'Toggling enables CN red-up / green-down mode');
  assert.equal(h.storage.get('harbor.chart.cnColorMode'), '1', 'CN color mode persisted in localStorage');
  assert.deepEqual(events, [true], 'onColorModeChange listener notified');
  assert.ok(h.svg.innerHTML.includes('fill="#ff6477"'), 'Up candles switch to red in CN mode');
  assert.equal(h.findIn(h.get('chart-study-strip'), n => n.id === 'toggle-cn-colors').getAttribute('aria-pressed'), 'true');
}

console.log('PASS: chart Z-order, MA decluttering, Fib softening & right-edge labels, trendline opacity, grid contrast, quick toggles, legacy migration, and CN red-up/green-down palette');
