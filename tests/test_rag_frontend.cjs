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
