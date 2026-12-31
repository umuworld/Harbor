'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Verify bundled app.js exposes HarborRAG, HarborChat, HarborSymbols, HarborReport cleanly
const ragSrc = fs.readFileSync(require.resolve('../static/rag-workspace.js'), 'utf8');
const chatSrc = fs.readFileSync(require.resolve('../static/chat-drawer.js'), 'utf8');
const styleSrc = fs.readFileSync(require.resolve('../static/style.css'), 'utf8');

// 0. Guard against relative-positioned drawer inheriting legacy fixed top:132px offset
assert.match(
  styleSrc,
  /\.market-panel\s+\.chat-drawer\{[^}]*position:relative;[^}]*top:auto;[^}]*bottom:auto;/,
  'Chart right drawer must reset legacy fixed top/bottom offsets when positioned relatively inside grid row 2'
);
// 0b. Guard wrapping chapter strip & layout/paint containment for smooth chart zooming
assert.match(
  styleSrc,
  /\.drawer-report-sections\{[^}]*flex-wrap:wrap;/,
  'Drawer chapter tabs must wrap cleanly so rightmost sections like 组合裁决 stay reachable'
);
assert.match(
  styleSrc,
  /\.drawer-report-scroll\{[^}]*contain:layout style paint/,
  'Drawer report scroll container must isolate layout/paint from chart SVG updates'
);

// 1. Test safeHighlight escapes HTML and wraps matched terms in <mark>
{
  const nodes = [];
  const doc = {
    createTextNode: t => ({type: 'text', textContent: t}),
    createElement: tag => ({tagName: tag.toUpperCase(), className: '', textContent: ''}),
  };
  const container = {
    replaceChildren() { nodes.length = 0; },
    append(...xs) { nodes.push(...xs); },
    set textContent(v) { nodes.length = 0; nodes.push({type: 'text', textContent: v}); },
  };
  const ctx = {document: doc, window: {}, console};
  vm.runInNewContext(ragSrc + '\nthis.HarborRAG = HarborRAG;', ctx);
  ctx.HarborRAG.safeHighlight(container, '<script>alert(1)</script> 跌破 0.786 回撤位', ['0.786', '回撤位']);
  assert.ok(nodes.some(n => n.tagName === 'MARK' && n.textContent === '0.786'), 'Numeric keyword highlighted');
  assert.ok(nodes.some(n => n.tagName === 'MARK' && n.textContent === '回撤位'), 'Chinese keyword highlighted');
  assert.ok(nodes.some(n => n.type === 'text' && n.textContent.includes('<script>')), 'HTML kept as safe text node');
}

// 2. Test HarborChat.readSSE parses citations + delta + done across chunk boundaries
(async () => {
  const ctx = {TextDecoder, console};
  vm.runInNewContext(chatSrc + '\nthis.HarborChat = HarborChat;', ctx);
  const enc = new TextEncoder();
  const payload =
    'event: started\ndata: {"mode":"rag","symbol":"BTC-USDT"}\n\n' +
    'event: citations\ndata: {"retrievalMode":"hybrid","hits":[{"citation":1,"title":"风控手册","score":0.91}]}\n\n' +
    'event: delta\ndata: {"name":"rag_answer","text":"参考 [1] 结论"}\n\n' +
    'event: done\ndata: {"status":"complete"}\n\n';
  const bytes = enc.encode(payload);
  const resp = new Response(
    new ReadableStream({
      start(c) {
        for (let i = 0; i < bytes.length; i += 5) c.enqueue(bytes.slice(i, i + 5));
        c.close();
      },
    }),
    {headers: {'Content-Type': 'text/event-stream'}}
  );
  const events = [];
  await ctx.HarborChat.readSSE(resp, (t, d) => events.push([t, d]));
  assert.deepEqual(events.map(e => e[0]), ['started', 'citations', 'delta', 'done']);
  assert.equal(events[1][1].hits[0].title, '风控手册');
  assert.equal(events[2][1].text, '参考 [1] 结论');
  console.log('PASS: RAG safeHighlight, citation parsing, and multi-byte SSE streaming');
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});

// 3. Verify chart.js wheel/pointermove rAF coalescing and zero layout thrashing
{
  const chartSrc = fs.readFileSync(require.resolve('../static/chart.js'), 'utf8');
  let rafQueue = [], rafId = 0, minHeightWrites = 0, innerHTMLWrites = 0;
  function el() {
    const classes = new Set();
    let _mh, _ih = '';
    const style = {};
    Object.defineProperty(style, 'minHeight', {
      get() { return _mh; },
      set(v) { minHeightWrites++; _mh = v; },
      enumerable: true,
    });
    const obj = {
      textContent: '', value: '', style, clientWidth: 1000, clientHeight: 580,
      handlers: {}, attributes: {}, disabled: false,
      classList: {
        add: k => classes.add(k), remove: k => classes.delete(k), contains: k => classes.has(k),
        toggle(k, on) { if (on === undefined) on = !classes.has(k); on ? classes.add(k) : classes.delete(k); },
      },
      addEventListener(k, fn) { this.handlers[k] = fn; },
      setAttribute(k, v) { this.attributes[k] = v; },
      getAttribute(k) { return this.attributes[k] ?? null; },
      append() {}, focus() {}, setPointerCapture() {},
      getBoundingClientRect() { return {left: 0, top: 0, width: this.clientWidth, height: this.clientHeight}; },
      closest() { return null; },
    };
    Object.defineProperty(obj, 'innerHTML', {
      get() { return _ih; },
      set(v) { innerHTMLWrites++; _ih = v; },
      enumerable: true,
    });
    return obj;
  }
  const map = new Map(), get = id => { if (!map.has(id)) map.set(id, el()); return map.get(id); };
  const svg = get('chart'); svg.parentElement = el();
  get('drawing-color').value = '#ffcf66'; get('drawing-width').value = '1.5'; get('chart-period').value = '1H';
  const ctx = {
    Date,
    module: {exports: {}}, window: {},
    requestAnimationFrame: fn => { const id = ++rafId; rafQueue.push({id, fn}); return id; },
    cancelAnimationFrame: id => { rafQueue = rafQueue.filter(x => x.id !== id); },
    document: {getElementById: get, createElement: el, querySelector: () => get('market-panel'), querySelectorAll: () => []},
    localStorage: {getItem: () => null, setItem: () => {}},
    ResizeObserver: class { observe() {} },
    crypto: {randomUUID: () => 'id-1'},
  };
  vm.runInNewContext(chartSrc, ctx);
  const candles = Array.from({length: 200}, (_, i) => ({t: Date.UTC(2026, 9, 1) + i * 3600000, open: 100 + i * 0.1, high: 102 + i * 0.1, low: 98 + i * 0.1, close: 101 + i * 0.1, volume: 1000, confirmed: true}));
  ctx.window.HarborChart.setData({instId: 'XAUT-USDT', period: '1H', environment: 'live', candles});
  minHeightWrites = 0; innerHTMLWrites = 0;
  // Simulate a burst of 12 rapid trackpad wheel events within one display frame
  for (let i = 0; i < 12; i++) svg.handlers.wheel({deltaX: 0, deltaY: 12, preventDefault() {}});
  assert.equal(innerHTMLWrites, 0, 'Wheel burst waits for next animation frame instead of thrashing synchronously');
  const q = rafQueue.splice(0); q.forEach(x => x.fn());
  assert.equal(innerHTMLWrites, 1, '12 rapid wheel events coalesce into exactly 1 SVG render per frame');
  assert.equal(minHeightWrites, 0, 'Zooming does not rewrite unchanged svg.style.minHeight (zero forced reflow)');
  // Simulate 10 rapid pointermove events within one frame
  innerHTMLWrites = 0;
  for (let i = 0; i < 10; i++) svg.handlers.pointermove({clientX: 200 + i * 5, clientY: 150, target: svg});
  assert.equal(innerHTMLWrites, 0, 'Pointermove burst coalesces into rAF');
  rafQueue.splice(0).forEach(x => x.fn());
  assert.equal(innerHTMLWrites, 1, '10 rapid pointermove events trigger exactly 1 SVG render per frame');
  console.log('PASS: chart wheel/pointermove rAF coalescing and zero minHeight reflow thrashing');
}
