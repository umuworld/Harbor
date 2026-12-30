'use strict';
/* Harbor RAG Knowledge Base workbench + clickable citation inspector. */
const HarborRAG = (() => {
  const SOURCE_LABELS = {
    upload: '本地上传',
    briefing: '每日资讯',
    symbol_report: '专项研报',
    demo: '示范资料',
  };

  function safeHighlight(container, text, terms) {
    container.replaceChildren();
    const raw = String(text || '');
    const clean = (terms || [])
      .map(t => String(t || '').trim())
      .filter(t => t.length >= 2)
      .sort((a, b) => b.length - a.length)
      .slice(0, 12);
    if (!clean.length) {
      container.textContent = raw;
      return;
    }
    const escaped = clean.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const re = new RegExp('(' + escaped.join('|') + ')', 'gi');
    let last = 0;
    for (const m of raw.matchAll(re)) {
      if (m.index > last) container.append(document.createTextNode(raw.slice(last, m.index)));
      const mark = document.createElement('mark');
      mark.className = 'rag-hit-mark';
      mark.textContent = m[0];
      container.append(mark);
      last = m.index + m[0].length;
    }
    if (last < raw.length) container.append(document.createTextNode(raw.slice(last)));
  }

  function enhanceCitations(container, hits, onPick) {
    if (!container || !Array.isArray(hits) || !hits.length) return;
    const map = new Map(hits.map(h => [String(h.citation), h]));
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) {
      const parent = walker.currentNode.parentElement;
      if (parent && !parent.closest('a,code,pre,button')) nodes.push(walker.currentNode);
    }
    const re = /\[(\d{1,2})\]/g;
    for (const node of nodes) {
      const text = node.textContent;
      if (!re.test(text)) continue;
      re.lastIndex = 0;
      let offset = 0;
      let replaced = false;
      const frag = document.createDocumentFragment();
      for (const m of text.matchAll(re)) {
        const hit = map.get(m[1]);
        if (!hit) continue;
        replaced = true;
        if (m.index > offset) frag.append(document.createTextNode(text.slice(offset, m.index)));
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'rag-cite-badge';
        btn.textContent = '[' + m[1] + ']';
        btn.title = `${hit.title} · ${hit.page ? '第 ' + hit.page + ' 页' : (hit.section || '正文')}（点击查看原文）`;
        btn.setAttribute('aria-label', '查看引用 ' + m[1] + '：' + hit.title);
        btn.addEventListener('click', e => {
          e.preventDefault();
          e.stopPropagation();
          onPick(hit);
        });
        frag.append(btn);
        offset = m.index + m[0].length;
      }
      if (replaced) {
        if (offset < text.length) frag.append(document.createTextNode(text.slice(offset)));
        node.replaceWith(frag);
      }
    }
  }

  function create({api, page, toast, esc, onStatus}) {
    const $ = id => document.getElementById(id);
    const events = new AbortController();
    const on = (el, name, fn) => el && el.addEventListener(name, fn, {signal: events.signal});
    let status = null;
    let docs = [];
    let selectedDocId = null;
    let selectedSource = 'all';
    let highlightChunkId = null;

    function fmtDate(t) {
      return t ? new Date(t * 1000).toLocaleString('zh-CN', {timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false}) : '—';
    }

    function paintStatus(s) {
      if (!s) return;
      status = s;
      if ($('rag-stat-docs')) $('rag-stat-docs').textContent = String(s.documents ?? 0);
      if ($('rag-stat-chunks')) $('rag-stat-chunks').textContent = String(s.chunks ?? 0);
      if ($('rag-stat-vec')) {
        const pct = Math.round((s.vectorCoverage || 0) * 100);
        $('rag-stat-vec').textContent = s.chunks ? `${pct}% (${s.vectorizedChunks}/${s.chunks})` : '0%';
      }
      if ($('rag-mode-pill')) {
        const hybrid = s.retrievalMode === 'hybrid';
        $('rag-mode-pill').textContent = hybrid ? 'Hybrid · sqlite-vec + FTS5' : 'FTS5 中文 BM25 关键词检索';
        $('rag-mode-pill').className = 'pill ' + (hybrid ? 'success' : '');
      }
      if ($('rag-embed-badge')) {
        $('rag-embed-badge').textContent = s.embeddingConfigured
          ? `已配置 · ${s.embeddingProvider} / ${s.embeddingModel}`
          : '未配置（自动降级 FTS5 检索）';
        $('rag-embed-badge').className = 'pill ' + (s.embeddingConfigured ? 'success' : '');
      }
      if (s.embeddingConfigured && $('rag-embed-model') && !$('rag-embed-model').value) {
        if ($('rag-embed-provider') && s.embeddingProvider) $('rag-embed-provider').value = s.embeddingProvider;
        if (s.embeddingModel) $('rag-embed-model').value = s.embeddingModel;
      }
      if ($('rag-embed-note')) {
        $('rag-embed-note').textContent = s.vecAvailable
          ? `本机 sqlite-vec ${s.vecVersion || ''} 可用。当前已向量化 ${s.vectorizedChunks}/${s.chunks} 个分块；未配置或离线时自动回退中文 FTS5 BM25 检索，不影响演示。`
          : '当前运行环境未启用 sqlite-vec，自动使用中文 FTS5 BM25 检索。';
      }
      if (typeof onStatus === 'function') onStatus(s);
    }

    function renderDocList() {
      const box = $('rag-doc-list');
      if (!box) return;
      box.replaceChildren();
      if (!docs.length) {
        const empty = document.createElement('div');
        empty.className = 'rag-empty-card';
        empty.innerHTML = '<b>知识库暂无文档</b><p>可拖拽上传 PDF / Markdown / TXT，或点击上方「导入示范资料」「同步历史研报」快速体验。</p>';
        box.append(empty);
        return;
      }
      for (const doc of docs) {
        const card = document.createElement('div');
        card.className = 'rag-doc-card' + (doc.id === selectedDocId ? ' active' : '');
        const main = document.createElement('button');
        main.type = 'button';
        main.className = 'rag-doc-pick';
        const srcName = SOURCE_LABELS[doc.source_type] || doc.source_type;
        const vecTag = doc.vectorizedChunks > 0 ? `向量 ${doc.vectorizedChunks}/${doc.chunk_count}` : 'FTS5 索引';
        main.innerHTML =
          `<div class="rag-doc-top"><span class="rag-source-tag src-${esc(doc.source_type)}">${esc(srcName)}</span>` +
          (doc.symbol ? `<span class="rag-sym-tag">${esc(doc.symbol)}</span>` : '') +
          `<span class="rag-vec-tag">${esc(vecTag)}</span></div>` +
          `<b>${esc(doc.title)}</b>` +
          `<small>${doc.chunk_count} 个分块 · ${doc.char_count} 字` +
          (doc.page_count ? ` · ${doc.page_count} 页` : '') +
          ` · ${esc(fmtDate(doc.updated_at))}</small>`;
        main.addEventListener('click', () => openDocument(doc.id));
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'rag-doc-del';
        del.textContent = '×';
        del.title = '删除文档及索引';
        del.setAttribute('aria-label', '删除 ' + doc.title);
        del.addEventListener('click', async e => {
          e.stopPropagation();
          if (!window.confirm(`确认从知识库删除「${doc.title}」及其全部 ${doc.chunk_count} 个分块索引？`)) return;
          try {
            const res = await api('rag/documents/delete', {id: doc.id});
            paintStatus(res.status);
            if (selectedDocId === doc.id) {
              selectedDocId = null;
              renderChunkEmpty();
            }
            await refresh();
            toast('已删除知识库文档');
          } catch (err) {
            toast(err.message, true);
          }
        });
        card.append(main, del);
        box.append(card);
      }
    }

    function renderChunkEmpty() {
      const box = $('rag-chunk-list');
      if (!box) return;
      if ($('rag-inspector-title')) $('rag-inspector-title').textContent = '选择左侧文档预览分块';
      if ($('rag-inspector-meta')) $('rag-inspector-meta').textContent = '展示每个分块的章节/页码、字数与向量化状态。';
      box.innerHTML = '<div class="rag-empty-card"><b>分块解剖器 (Chunk Inspector)</b><p>点击任意文档，即可查看解析后的滑窗分块结构与原文内容。</p></div>';
    }

    async function openDocument(docId, focusChunkId = null) {
      selectedDocId = docId;
      highlightChunkId = focusChunkId;
      renderDocList();
      const box = $('rag-chunk-list');
      if (!box) return;
      box.innerHTML = '<div class="rag-empty-card"><p>正在读取文档分块…</p></div>';
      try {
        const detail = await api('rag/document?id=' + encodeURIComponent(docId));
        if ($('rag-inspector-title')) $('rag-inspector-title').textContent = detail.title;
        if ($('rag-inspector-meta')) {
          $('rag-inspector-meta').textContent = `${SOURCE_LABELS[detail.source_type] || detail.source_type} · ${detail.chunks.length} 个分块 · ${detail.char_count} 字` +
            (detail.symbol ? ` · 标的 ${detail.symbol}` : '') +
            (detail.filename ? ` · ${detail.filename}` : '');
        }
        box.replaceChildren();
        let targetEl = null;
        for (const ch of detail.chunks) {
          const card = document.createElement('article');
          card.className = 'rag-chunk-card' + (focusChunkId && ch.id === focusChunkId ? ' is-focused' : '');
          card.dataset.chunkId = String(ch.id);
          const head = document.createElement('div');
          head.className = 'rag-chunk-head';
          const loc = ch.page ? `第 ${ch.page} 页` : (ch.section || '正文');
          head.innerHTML = `<span class="rag-chunk-num">#${ch.chunkIndex + 1}</span><b>${esc(loc)}</b><span class="rag-chunk-meta">${ch.charCount} 字 · ${ch.hasVector ? 'sqlite-vec + FTS5' : 'FTS5'}</span>`;
          const body = document.createElement('p');
          body.className = 'rag-chunk-text';
          body.textContent = ch.content;
          card.append(head, body);
          box.append(card);
          if (focusChunkId && ch.id === focusChunkId) targetEl = card;
        }
        if (targetEl && typeof targetEl.scrollIntoView === 'function') {
          targetEl.scrollIntoView({behavior: 'smooth', block: 'center'});
        }
      } catch (err) {
        box.innerHTML = `<div class="rag-empty-card"><p>${esc(err.message)}</p></div>`;
      }
    }

    async function refresh() {
      const q = $('rag-doc-filter')?.value?.trim() || '';
      try {
        const res = await api(`rag/documents?source=${encodeURIComponent(selectedSource)}&q=${encodeURIComponent(q)}`);
        docs = res.items || [];
        paintStatus(res.status);
        renderDocList();
        if (selectedDocId && docs.some(d => d.id === selectedDocId)) {
          // Keep active document visible without resetting scroll unless deleted
        } else if (docs.length && !selectedDocId) {
          openDocument(docs[0].id);
        } else if (!docs.length) {
          renderChunkEmpty();
        }
      } catch (err) {
        if ($('rag-doc-list')) $('rag-doc-list').innerHTML = `<div class="rag-empty-card"><p>${esc(err.message)}</p></div>`;
      }
    }

    async function uploadFile(file) {
      if (!file) return;
      if (file.size > 10 * 1024 * 1024) {
        toast('单文件不能超过 10MB', true);
        return;
      }
      const statusEl = $('rag-upload-status');
      if (statusEl) statusEl.textContent = `正在解析并建立索引：${file.name}…`;
      try {
        const b64 = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const raw = String(reader.result || '');
            const idx = raw.indexOf(',');
            resolve(idx >= 0 ? raw.slice(idx + 1) : raw);
          };
          reader.onerror = () => reject(new Error('文件读取失败'));
          reader.readAsDataURL(file);
        });
        const res = await api('rag/documents', {
          filename: file.name,
          title: $('rag-upload-title')?.value?.trim() || '',
          symbol: $('rag-upload-symbol')?.value?.trim() || '',
          market: $('rag-upload-market')?.value || 'all',
          contentBase64: b64,
        });
        paintStatus(res.status);
        if ($('rag-upload-title')) $('rag-upload-title').value = '';
        if ($('rag-file-input')) $('rag-file-input').value = '';
        if (statusEl) {
          statusEl.textContent = res.skipped
            ? `文档「${res.document.title}」已存在相同内容，未重复入库。`
            : `已入库「${res.document.title}」（${res.document.chunk_count} 个分块）` + (res.vectorWarning ? `；${res.vectorWarning}` : '');
        }
        await refresh();
        if (res.document?.id) openDocument(res.document.id);
        toast(res.skipped ? '知识库已存在相同文档' : `已导入 ${res.document.chunk_count} 个知识分块`);
      } catch (err) {
        if (statusEl) statusEl.textContent = '上传失败：' + err.message;
        toast(err.message, true);
      }
    }

    async function runSearch(queryText) {
      const q = (queryText !== undefined ? queryText : $('rag-search-input')?.value || '').trim();
      if (!q) {
        toast('请输入检索测试问题', true);
        return;
      }
      if ($('rag-search-input') && queryText !== undefined) $('rag-search-input').value = q;
      const box = $('rag-search-results');
      const meta = $('rag-search-meta');
      if (box) box.innerHTML = '<div class="rag-empty-card"><p>正在执行混合检索…</p></div>';
      try {
        const res = await api('rag/search', {
          query: q,
          topK: Number($('rag-search-topk')?.value || 5),
          symbol: $('rag-search-symbol')?.value?.trim() || '',
        });
        if (meta) {
          const modeTxt = res.retrievalMode === 'hybrid' ? 'Hybrid（sqlite-vec 向量 + FTS5 BM25 融合）' : 'FTS5 BM25 关键词检索';
          meta.textContent = `模式：${modeTxt} · 命中 ${res.hits.length} 条` + (res.fallbackReason ? ` · ${res.fallbackReason}` : '');
        }
        if (!box) return;
        box.replaceChildren();
        if (!res.hits.length) {
          box.innerHTML = '<div class="rag-empty-card"><b>未命中相关知识片段</b><p>试试调整关键词，或先点击「导入示范资料」与「同步历史研报」。</p></div>';
          return;
        }
        for (const hit of res.hits) {
          const card = document.createElement('article');
          card.className = 'rag-hit-card';
          const loc = hit.page ? `第 ${hit.page} 页` : (hit.section || '正文');
          const pct = Math.round((hit.score || 0) * 100);
          const vecPct = hit.vectorScore != null ? Math.round(hit.vectorScore * 100) : null;
          const ftsPct = hit.ftsScore != null ? Math.round(hit.ftsScore * 100) : null;
          const head = document.createElement('div');
          head.className = 'rag-hit-head';
          head.innerHTML =
            `<span class="rag-cite-pill">[${hit.citation}]</span>` +
            `<div class="rag-hit-title"><b>${esc(hit.title)}</b><small>${esc(loc)}${hit.symbol ? ' · ' + esc(hit.symbol) : ''}</small></div>` +
            `<span class="rag-score-badge">${pct}%</span>`;
          const scores = document.createElement('div');
          scores.className = 'rag-score-bars';
          scores.innerHTML =
            `<div class="rag-bar-row"><span>综合分</span><div class="rag-bar"><i style="width:${pct}%"></i></div><b>${hit.score.toFixed(3)}</b></div>` +
            (vecPct !== null ? `<div class="rag-bar-row"><span>向量 (vec)</span><div class="rag-bar vec"><i style="width:${vecPct}%"></i></div><b>${hit.vectorScore.toFixed(3)}</b></div>` : '') +
            (ftsPct !== null ? `<div class="rag-bar-row"><span>关键词 (FTS5)</span><div class="rag-bar fts"><i style="width:${ftsPct}%"></i></div><b>${hit.ftsScore.toFixed(3)}</b></div>` : '');
          const snippet = document.createElement('p');
          snippet.className = 'rag-hit-snippet';
          safeHighlight(snippet, hit.content, hit.matchedTerms || res.matchedTerms);
          const jump = document.createElement('button');
          jump.type = 'button';
          jump.className = 'text-button';
          jump.textContent = '在分块解剖器中定位原文 →';
          jump.addEventListener('click', () => openDocument(hit.docId, hit.chunkId));
          card.append(head, scores, snippet, jump);
          box.append(card);
        }
      } catch (err) {
        if (box) box.innerHTML = `<div class="rag-empty-card"><p>${esc(err.message)}</p></div>`;
      }
    }

    function inspectCitation(hit) {
      const dlg = $('rag-citation-dialog');
      if (!dlg || !hit) return;
      $('rag-cite-title').textContent = `[${hit.citation}] ${hit.title}`;
      const loc = hit.page ? `第 ${hit.page} 页` : (hit.section || '正文');
      const parts = [SOURCE_LABELS[hit.sourceType] || hit.sourceType || '知识库', loc];
      if (hit.symbol) parts.push('标的 ' + hit.symbol);
      if (hit.score != null) parts.push('综合相关度 ' + Math.round(hit.score * 100) + '%');
      if (hit.vectorScore != null) parts.push('向量 ' + hit.vectorScore.toFixed(3));
      if (hit.ftsScore != null) parts.push('FTS5 ' + hit.ftsScore.toFixed(3));
      $('rag-cite-meta').textContent = parts.join(' · ');
      safeHighlight($('rag-cite-body'), hit.content || hit.excerpt || '', hit.matchedTerms || []);
      const openBtn = $('rag-cite-open-doc');
      if (openBtn) {
        openBtn.hidden = !hit.docId;
        openBtn.onclick = () => {
          dlg.close();
          page('knowledge');
          openDocument(hit.docId, hit.chunkId);
        };
      }
      dlg.showModal();
    }

    // Bind upload dropzone & file picker
    const drop = $('rag-dropzone');
    const fileInput = $('rag-file-input');
    on(drop, 'click', () => fileInput?.click());
    on(drop, 'dragover', e => { e.preventDefault(); drop.classList.add('dragover'); });
    on(drop, 'dragleave', () => drop.classList.remove('dragover'));
    on(drop, 'drop', e => {
      e.preventDefault();
      drop.classList.remove('dragover');
      const file = e.dataTransfer?.files?.[0];
      if (file) uploadFile(file);
    });
    on(fileInput, 'change', () => {
      const file = fileInput.files?.[0];
      if (file) uploadFile(file);
    });

    // Quick text note paste
    on($('rag-note-form'), 'submit', async e => {
      e.preventDefault();
      const title = $('rag-note-title')?.value?.trim() || '';
      const content = $('rag-note-content')?.value?.trim() || '';
      if (!content) return toast('请填写笔记正文', true);
      try {
        const res = await api('rag/documents', {
          title: title || '交易笔记',
          filename: (title || 'note') + '.md',
          symbol: $('rag-upload-symbol')?.value?.trim() || '',
          market: $('rag-upload-market')?.value || 'all',
          content,
        });
        paintStatus(res.status);
        $('rag-note-title').value = '';
        $('rag-note-content').value = '';
        await refresh();
        if (res.document?.id) openDocument(res.document.id);
        toast(`笔记已入库（${res.document.chunk_count} 个分块）`);
      } catch (err) {
        toast(err.message, true);
      }
    });

    on($('rag-sync-history'), 'click', async e => {
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        const res = await api('rag/sync-history', {});
        paintStatus(res.status);
        await refresh();
        toast(`历史同步完成：新增 ${res.added} 篇，跳过已存在 ${res.skipped} 篇`);
      } catch (err) {
        toast(err.message, true);
      } finally {
        btn.disabled = false;
      }
    });

    on($('rag-seed-demo'), 'click', async e => {
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        const res = await api('rag/seed-demo', {});
        paintStatus(res.status);
        await refresh();
        toast(res.added ? `已导入 ${res.added} 篇示范投研资料` : '示范资料已在知识库中');
      } catch (err) {
        toast(err.message, true);
      } finally {
        btn.disabled = false;
      }
    });

    document.querySelectorAll('[data-rag-source]').forEach(btn => {
      on(btn, 'click', () => {
        selectedSource = btn.dataset.ragSource;
        document.querySelectorAll('[data-rag-source]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
        refresh();
      });
    });

    let filterTimer;
    on($('rag-doc-filter'), 'input', () => {
      clearTimeout(filterTimer);
      filterTimer = setTimeout(refresh, 220);
    });

    on($('rag-search-form'), 'submit', e => {
      e.preventDefault();
      runSearch();
    });
    document.querySelectorAll('[data-rag-sample]').forEach(btn => {
      on(btn, 'click', () => runSearch(btn.dataset.ragSample));
    });

    // Embedding settings form
    on($('rag-embedding-form'), 'submit', async e => {
      e.preventDefault();
      const btn = e.submitter;
      if (btn) btn.disabled = true;
      try {
        const remember = !!$('rag-embed-remember')?.checked;
        const res = await api('rag/embedding', {
          provider: $('rag-embed-provider').value,
          model: $('rag-embed-model').value,
          endpoint: $('rag-embed-endpoint').value,
          key: $('rag-embed-key').value,
          reuseModelKey: !!$('rag-embed-reuse')?.checked,
          remember,
        });
        $('rag-embed-key').value = '';
        paintStatus(res);
        toast(remember ? 'Embedding 配置已加密保存至 Mac 钥匙串，重启自动恢复；可点击「构建向量索引」' : 'Embedding 配置已保存在内存中，点击「构建向量索引」即可为存量分块建立向量');
      } catch (err) {
        toast(err.message, true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    on($('rag-reindex'), 'click', async e => {
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        const res = await api('rag/reindex', {});
        paintStatus(res.status);
        await refresh();
        toast(res.warning ? `已构建 ${res.indexed} 个向量，提示：${res.warning}` : `向量索引构建完成（新增 ${res.indexed} 个分块）`, !!res.warning);
      } catch (err) {
        toast(err.message, true);
      } finally {
        btn.disabled = false;
      }
    });

    on($('rag-clear-embedding'), 'click', async () => {
      try {
        const res = await api('rag/embedding', {clear: true});
        paintStatus(res);
        toast('已清除 Embedding 配置，切换为本地 FTS5 检索');
      } catch (err) {
        toast(err.message, true);
      }
    });

    return {
      refresh,
      paintStatus,
      openDocument,
      inspectCitation,
      status: () => status,
      destroy() {
        clearTimeout(filterTimer);
        events.abort();
      },
    };
  }

  return {create, enhanceCitations, safeHighlight, SOURCE_LABELS};
})();
