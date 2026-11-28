(function () {
  var W = window.WIKI;
  var $ = function (s) { return document.querySelector(s); };
  var doc = $('#doc'), nav = $('#nav'), pager = $('#pager'), toc = $('#toc');
  var results = $('#results'), q = $('#q'), body = document.body;
  var order = [];
  var current = null;
  var htmlCache = {};

  var TOOLS = {
    generator: { title: 'Script generator', script: 'generator.js', mount: 'LuaSliceGenerator', text: 'Generate Lua scripts and templates for the LuaSlice Lua API (.lua .luag) and the Psych Lua API (.luap .luapg): sprites, camera bop, note types, chart events, sounds, shaders, menus, options.' },
    playground: { title: 'Lua playground', script: 'playground.js', mount: 'LuaSlicePlayground', text: 'Run Lua scripts in the browser against a mock LuaSlice or Psych API, check syntax, simulate beats, note hits and chart events, and share code with a link.' },
    'api-index': { title: 'API index', view: function (root) { renderApiIndex(root); }, text: 'Every LuaSlice and Psych Lua function, hook, callback and global in one searchable list.' }
  };
  Object.keys(TOOLS).forEach(function (id) { W.pages[id] = { title: TOOLS[id].title, md: '', tool: TOOLS[id] }; });
  W.groups = W.groups.filter(function (g) { return g.name !== 'Tools'; });
  W.groups.splice(1, 0, { name: 'Tools', pages: Object.keys(TOOLS) });

  var loaded = {};
  function loadScript(src) {
    if (!loaded[src]) loaded[src] = new Promise(function (ok, fail) {
      var sc = document.createElement('script');
      sc.src = src;
      sc.onload = ok;
      sc.onerror = function () { delete loaded[src]; fail(); };
      document.head.appendChild(sc);
    });
    return loaded[src];
  }

  function slug(s) {
    return s.toLowerCase().replace(/`/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'section';
  }
  function esc(s) {
    return s.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }
  function store(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (ok, fail) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var good = false;
      try { good = document.execCommand('copy'); } catch (e) {}
      ta.remove();
      good ? ok() : fail();
    });
  }

  var toast = $('#toast'), toastTimer = 0;
  function showToast(msg, action, onAction, sticky) {
    clearTimeout(toastTimer);
    toast.innerHTML = '';
    var span = document.createElement('span');
    span.textContent = msg;
    toast.appendChild(span);
    if (action) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = action;
      b.addEventListener('click', function () { toast.hidden = true; onAction(); });
      toast.appendChild(b);
    }
    toast.hidden = false;
    if (!sticky) toastTimer = setTimeout(function () { toast.hidden = true; }, 3500);
  }

  function buildNav() {
    var html = '';
    W.groups.forEach(function (g) {
      html += '<div class="grp"><p>' + esc(g.name) + '</p><ul>';
      g.pages.forEach(function (id) {
        order.push(id);
        html += '<li><a href="#' + id + '" data-id="' + id + '">' + esc(W.pages[id].title) + '</a></li>';
      });
      html += '</ul></div>';
    });
    nav.innerHTML = html;
  }

  function parseHash() {
    var h = decodeURIComponent(location.hash.replace(/^#/, ''));
    var i = h.indexOf('/');
    var id = i < 0 ? h : h.slice(0, i);
    return { id: W.pages[id] ? id : 'home', sec: i < 0 ? '' : h.slice(i + 1) };
  }

  function decorate() {
    var seen = {};
    doc.querySelectorAll('h2, h3, h4').forEach(function (h) {
      var base = slug(h.textContent), id = base, n = 2;
      while (seen[id]) id = base + '-' + n++;
      seen[id] = 1;
      h.id = id;
      var a = document.createElement('a');
      a.className = 'anchor';
      a.href = '#' + current + '/' + id;
      a.setAttribute('aria-label', 'Link to ' + h.textContent);
      a.textContent = '#';
      h.appendChild(a);
    });

    doc.querySelectorAll('a[href^="http"]').forEach(function (a) {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    });

    doc.querySelectorAll('table').forEach(function (t) {
      var w = document.createElement('div');
      w.className = 'tbl';
      t.parentNode.insertBefore(w, t);
      w.appendChild(t);
    });

    var fnSeen = {}, apiPage = !!API_PAGES[current];
    doc.querySelectorAll('ul').forEach(function (ul) {
      var items = ul.children;
      if (!items.length) return;
      var pure = Array.prototype.every.call(items, function (li) {
        var c = li.firstElementChild;
        return li.children.length === 1 && c.tagName === 'CODE' && c.textContent === li.textContent.trim();
      });
      if (!pure) return;
      ul.classList.add('chips');
      if (apiPage) Array.prototype.forEach.call(items, function (li) {
        var a = fnAnchor(li.textContent.trim(), fnSeen);
        li.id = a;
        li.firstElementChild.classList.add('def');
      });
    });

    doc.querySelectorAll('p code, li code, td code').forEach(function (c) {
      if (c.classList.contains('def') || c.closest('a, pre')) return;
      var e = apiLookup(c.textContent.replace(/\(.*$/, '').trim());
      if (!e || (e.page === current && e.kind !== 'function')) return;
      var a = document.createElement('a');
      a.className = 'api-ref';
      a.href = '#' + e.page + '/' + e.anchor;
      a.dataset.api = e.name;
      c.parentNode.insertBefore(a, c);
      a.appendChild(c);
    });

    doc.querySelectorAll('pre').forEach(function (pre) {
      var code = pre.querySelector('code');
      var m = code && code.className.match(/language-(\w+)/);
      var lang = m ? m[1] : '';
      var map = { nx: 'javascript' };
      if (code && window.hljs) {
        if (lang && !map[lang] && !hljs.getLanguage(lang)) code.className = '';
        if (map[lang]) code.className = 'language-' + map[lang];
        try { hljs.highlightElement(code); } catch (e) {}
        if (/lua/.test(code.className)) linkify(code);
      }
      var bar = document.createElement('div');
      bar.className = 'codebar';
      var label = document.createElement('span');
      label.textContent = lang || 'text';
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = 'Copy';
      btn.setAttribute('aria-label', 'Copy code');
      btn.addEventListener('click', function () {
        var text = code.textContent;
        var done = function () { btn.textContent = 'Copied'; setTimeout(function () { btn.textContent = 'Copy'; }, 1400); };
        copyText(text).then(done, function () { btn.textContent = 'Failed'; setTimeout(function () { btn.textContent = 'Copy'; }, 1400); });
      });
      bar.appendChild(label);
      if (/^lua/.test(lang) && /\bfunction\s+(on[A-Z]\w*|goodNoteHit|opponentNoteHit|noteMiss)\s*\(/.test(code.textContent)) {
        var tryBtn = document.createElement('button');
        tryBtn.type = 'button';
        tryBtn.className = 'try';
        tryBtn.textContent = 'Try ▶';
        tryBtn.setAttribute('aria-label', 'Open this code in the Lua playground');
        tryBtn.addEventListener('click', function () {
          openInPlayground(code.textContent, /^psych|psych/.test(current) || /luap/.test(lang) ? 'psych' : 'luaslice');
        });
        bar.appendChild(tryBtn);
      }
      bar.appendChild(btn);
      var wrap = document.createElement('div');
      wrap.className = 'code';
      pre.parentNode.insertBefore(wrap, pre);
      wrap.appendChild(bar);
      wrap.appendChild(pre);
    });
  }

  function buildPager() {
    var i = order.indexOf(current);
    var prev = order[i - 1], next = order[i + 1];
    pager.innerHTML =
      (prev ? '<a class="prev" href="#' + prev + '"><small>Previous</small>' + esc(W.pages[prev].title) + '</a>' : '<span></span>') +
      (next ? '<a class="next" href="#' + next + '"><small>Next</small>' + esc(W.pages[next].title) + '</a>' : '<span></span>');
  }

  var spy = null;
  function buildToc() {
    if (spy) { spy.disconnect(); spy = null; }
    var heads = doc.querySelectorAll('h2');
    if (heads.length < 2) { toc.hidden = true; toc.innerHTML = ''; return; }
    var html = '<p>On this page</p><ul>';
    heads.forEach(function (h) {
      var label = h.textContent.replace(/#$/, '');
      html += '<li><a href="#' + current + '/' + h.id + '" data-sec="' + h.id + '">' + esc(label.trim()) + '</a></li>';
    });
    toc.innerHTML = html + '</ul>';
    toc.hidden = false;
    if (!('IntersectionObserver' in window)) return;
    var links = toc.querySelectorAll('a');
    spy = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        links.forEach(function (a) { a.classList.toggle('on', a.dataset.sec === en.target.id); });
      });
    }, { rootMargin: '-15% 0px -75% 0px' });
    heads.forEach(function (h) { spy.observe(h); });
  }

  var helpers = { copy: copyText, toast: showToast, loadScript: loadScript, linkify: function (c) { linkify(c); }, playground: function (code, api) { openInPlayground(code, api); } };
  function renderTool(page) {
    var tool = page.tool;
    if (tool.view) { tool.view(doc); return; }
    doc.innerHTML = '<p class="loading">Loading ' + esc(page.title.toLowerCase()) + '…</p>';
    var id = current;
    loadScript(tool.script).then(function () {
      if (current !== id) return;
      window[tool.mount].mount(doc, helpers);
    }, function () {
      if (current === id) doc.innerHTML = '<h1>' + esc(page.title) + '</h1><p>Could not load this tool. Check your connection and try again.</p>';
    });
  }

  function render(id) {
    current = id;
    var page = W.pages[id];
    body.classList.toggle('tool', !!page.tool);
    if (page.tool) {
      renderTool(page);
      buildPager();
      toc.hidden = true;
      toc.innerHTML = '';
    } else {
      if (!htmlCache[id]) htmlCache[id] = marked.parse(page.md, { gfm: true });
      doc.innerHTML = htmlCache[id];
      decorate();
      buildPager();
      buildToc();
    }
    nav.querySelectorAll('a').forEach(function (a) {
      var on = a.dataset.id === id;
      a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.title = (id === 'home' ? '' : W.pages[id].title + ' · ') + 'LuaSlice Wiki';
    remember(id);
  }

  var RECENT_KEY = 'luaslice-wiki-recent';
  function recents() {
    try { return (JSON.parse(localStorage.getItem(RECENT_KEY) || '[]') || []).filter(function (id) { return W.pages[id]; }); } catch (e) { return []; }
  }
  function remember(id) {
    if (id === 'home') return;
    var list = recents().filter(function (x) { return x !== id; });
    list.unshift(id);
    store(RECENT_KEY, JSON.stringify(list.slice(0, 8)));
  }

  function openInPlayground(code, api) {
    store('luaslice-wiki-playground-in', JSON.stringify({ code: code, api: api }));
    if (current === 'playground') { current = null; route(); }
    else location.hash = '#playground';
  }

  function route() {
    var r = parseHash();
    if (r.id !== current) render(r.id);
    var target = r.sec && document.getElementById(r.sec);
    if (target) {
      target.scrollIntoView({ block: target.tagName === 'LI' ? 'center' : 'start' });
      target.classList.remove('flash');
      void target.offsetWidth;
      target.classList.add('flash');
    } else window.scrollTo(0, 0);
    if (r.id !== current || !r.sec) $('#content').focus({ preventScroll: true });
    closeMenu();
  }

  function openMenu() {
    body.classList.add('menu-open');
    $('#menu-btn').setAttribute('aria-expanded', 'true');
  }
  function closeMenu() {
    body.classList.remove('menu-open');
    $('#menu-btn').setAttribute('aria-expanded', 'false');
  }
  $('#menu-btn').addEventListener('click', function () { body.classList.contains('menu-open') ? closeMenu() : openMenu(); });
  $('#scrim').addEventListener('click', closeMenu);
  $('#search-btn').addEventListener('click', function () { palette.open(); });
  $('#palette-btn').addEventListener('click', function () { palette.open(); });

  var API_PAGES = { 'api-helpers': 'luaslice', 'api-raw': 'luaslice', 'api-hooks': 'luaslice', 'psych-callbacks': 'psych' };
  var apiList = [], apiMap = {};
  function apiName(sig) {
    var m = /^[A-Za-z_][\w.:]*/.exec(sig);
    return m ? m[0] : sig;
  }
  function fnAnchor(sig, seen) {
    var base = 'fn-' + slug(apiName(sig)), a = base, n = 2;
    while (seen[a]) a = base + '-' + n++;
    seen[a] = 1;
    return a;
  }
  function apiLookup(name) {
    return Object.prototype.hasOwnProperty.call(apiMap, name) ? apiMap[name] : null;
  }
  function buildApi() {
    Object.keys(API_PAGES).forEach(function (id) {
      var page = W.pages[id];
      if (!page) return;
      var flavor = API_PAGES[id], h2 = '', h3 = '', fence = false, seen = {}, heads = {};
      var headId = function (t) {
        var b = slug(t), x = b, n = 2;
        while (heads[x]) x = b + '-' + n++;
        heads[x] = 1;
        return x;
      };
      var h2id = '', h3id = '';
      var add = function (sig, kind, cat, anchor) {
        var name = apiName(sig);
        if (!name) return;
        var e = { name: name, sig: sig, kind: kind, cat: cat, page: id, pageTitle: page.title, api: flavor, anchor: anchor };
        apiList.push(e);
        if (!apiLookup(name) || (apiMap[name].kind !== 'function' && kind === 'function')) apiMap[name] = e;
      };
      var spans = function (text) {
        var out = [], re = /`([^`]+)`/g, m;
        while ((m = re.exec(text))) out.push(m[1]);
        return out;
      };
      page.md.split('\n').forEach(function (line) {
        if (/^```/.test(line)) { fence = !fence; return; }
        if (fence) return;
        var h = /^(#{2,4}) (.+)$/.exec(line);
        if (h) {
          var hid = headId(h[2]);
          if (h[1] === '##') { h2 = h[2]; h3 = ''; h2id = hid; h3id = ''; } else if (h[1] === '###') { h3 = h[2]; h3id = hid; }
          return;
        }
        var cat = h3 || h2, sec = h3id || h2id;
        var m = /^- `([^`]+)`\s*$/.exec(line);
        if (m) {
          var anchor = fnAnchor(m[1], seen);
          if (id === 'api-helpers' && !/[(.]/.test(m[1])) return;
          add(m[1], /global/i.test(h2) ? 'global' : 'function', cat, anchor);
          return;
        }
        var hm = /^- ([A-Z][\w ]*): (`.+)$/.exec(line);
        if (hm && /hook/i.test(h2)) {
          spans(hm[2]).forEach(function (sig) { add(sig, 'hook', 'Hooks: ' + hm[1], sec); });
          return;
        }
        if (flavor === 'psych') {
          if (/^Callbacks:/.test(line)) spans(line).forEach(function (sig) { if (/^(on|good|opponent|note)/.test(sig)) add(sig, 'callback', 'Callbacks', sec); });
          else if (/^Globals include/.test(line)) spans(line).forEach(function (sig) { add(sig, 'global', 'Globals', sec); });
          else if (/^`Function_/.test(line)) spans(line).forEach(function (sig) { if (/^Function_/.test(sig)) add(sig, 'constant', 'Return values', sec); });
        }
      });
    });
  }

  var KIND_LABEL = { function: 'function', hook: 'hook', callback: 'callback', global: 'global', constant: 'constant' };
  function apiFlavor(e) { return e.api === 'psych' ? 'Psych' : 'LuaSlice'; }

  function linkify(code) {
    if (!apiList.length) return;
    var walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(function (t) {
      var host = t.parentNode;
      if (host.closest && host.closest('.hljs-string, .hljs-comment, a')) return;
      var text = t.nodeValue, re = /(\.?)([A-Za-z_]\w*(?:[.:][A-Za-z_]\w*)*)/g, m, last = 0, frag = null;
      var prevEl = t.previousSibling;
      while ((m = re.exec(text))) {
        var name = m[2], start = m.index + m[1].length, lead = '';
        if (m[1] === '.') {
          if (m.index !== 0 || !prevEl || prevEl.nodeType !== 1 || !/^[A-Za-z_]\w*$/.test(prevEl.textContent)) continue;
          lead = prevEl.textContent;
          name = lead + '.' + m[2];
        } else if (m.index > 0 && /[\w.:]/.test(text.charAt(m.index - 1))) continue;
        var e = apiLookup(name);
        if (!e || e.kind === 'global' || e.kind === 'constant') continue;
        frag = frag || document.createDocumentFragment();
        frag.appendChild(document.createTextNode(text.slice(last, lead ? 0 : start)));
        var a = document.createElement('a');
        a.className = 'api-ref';
        a.href = '#' + e.page + '/' + e.anchor;
        a.dataset.api = e.name;
        if (lead) {
          a.appendChild(prevEl.cloneNode(true));
          a.appendChild(document.createTextNode('.' + m[2]));
          prevEl.parentNode.removeChild(prevEl);
        } else a.textContent = name;
        frag.appendChild(a);
        last = m.index + m[0].length;
      }
      if (!frag) return;
      frag.appendChild(document.createTextNode(text.slice(last)));
      host.replaceChild(frag, t);
    });
  }

  var tip = document.createElement('div');
  tip.className = 'api-tip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  document.body.appendChild(tip);
  var tipFor = null;
  function showTip(a) {
    var e = apiLookup(a.dataset.api);
    if (!e) return;
    tipFor = a;
    tip.innerHTML = '<code>' + esc(e.sig) + '</code><span>' + esc(apiFlavor(e) + ' ' + KIND_LABEL[e.kind] + ' · ' + e.cat) + '</span>';
    tip.hidden = false;
    var r = a.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
    var x = Math.max(8, Math.min(innerWidth - tw - 8, r.left));
    var y = r.top - th - 8 < 8 ? r.bottom + 8 : r.top - th - 8;
    tip.style.left = x + 'px';
    tip.style.top = y + 'px';
  }
  function hideTip() { tip.hidden = true; tipFor = null; }
  document.addEventListener('mouseover', function (ev) {
    var a = ev.target.closest && ev.target.closest('a.api-ref');
    if (a) { if (a !== tipFor) showTip(a); } else if (tipFor) hideTip();
  });
  document.addEventListener('focusin', function (ev) {
    var a = ev.target.closest && ev.target.closest('a.api-ref');
    if (a) showTip(a); else if (tipFor) hideTip();
  });
  window.addEventListener('scroll', function () { if (tipFor) hideTip(); }, { passive: true });

  function renderApiIndex(root) {
    var state = { q: '', api: 'all', kind: 'all' };
    root.innerHTML = '<h1>API index</h1><p class="pg-lead">Every function, hook, callback and global the docs list, in one place. Click a name to jump to it, or copy it.</p>';
    var bar = document.createElement('div');
    bar.className = 'ai-bar';
    bar.innerHTML =
      '<label class="gen-field ai-q"><span>Filter</span><input type="search" placeholder="sprite, tween, onBeatHit…" spellcheck="false" autocomplete="off"></label>' +
      '<label class="gen-field"><span>API</span><select data-k="api"><option value="all">All</option><option value="luaslice">LuaSlice</option><option value="psych">Psych</option></select></label>' +
      '<label class="gen-field"><span>Kind</span><select data-k="kind"><option value="all">All</option><option value="function">Functions</option><option value="hook">Hooks</option><option value="callback">Callbacks</option><option value="global">Globals</option><option value="constant">Constants</option></select></label>';
    root.appendChild(bar);
    var count = document.createElement('p');
    count.className = 'ai-count';
    root.appendChild(count);
    var list = document.createElement('div');
    list.className = 'ai-list';
    var html = '';
    apiList.forEach(function (e, i) {
      html += '<div class="ai-row" data-i="' + i + '"><a href="#' + e.page + '/' + e.anchor + '"><code>' + esc(e.sig) + '</code></a>' +
        '<span class="ai-meta"><b class="ai-tag ' + e.api + '">' + apiFlavor(e) + '</b> ' + esc(KIND_LABEL[e.kind]) + ' · ' + esc(e.cat) + '</span>' +
        '<button type="button" class="ai-copy" aria-label="Copy ' + esc(e.name) + '">Copy</button></div>';
    });
    list.innerHTML = html;
    root.appendChild(list);
    var rows = list.children;
    var hay = apiList.map(function (e) { return (e.sig + ' ' + e.cat).toLowerCase(); });
    function apply() {
      var words = state.q.toLowerCase().split(/\s+/).filter(Boolean), shown = 0;
      for (var i = 0; i < rows.length; i++) {
        var e = apiList[i];
        var ok = (state.api === 'all' || e.api === state.api) && (state.kind === 'all' || e.kind === state.kind) &&
          words.every(function (w) { return hay[i].indexOf(w) >= 0; });
        rows[i].hidden = !ok;
        if (ok) shown++;
      }
      count.textContent = shown + ' of ' + apiList.length + ' entries';
    }
    var input = bar.querySelector('input');
    var t = 0;
    input.addEventListener('input', function () { clearTimeout(t); t = setTimeout(function () { state.q = input.value; apply(); }, 60); });
    bar.querySelectorAll('select').forEach(function (sel) {
      sel.addEventListener('change', function () { state[sel.dataset.k] = sel.value; apply(); });
    });
    list.addEventListener('click', function (ev) {
      var b = ev.target.closest('.ai-copy');
      if (!b) return;
      var e = apiList[+b.parentNode.dataset.i];
      copyText(e.sig).then(function () { showToast('Copied ' + e.sig); }, function () { showToast('Copy failed'); });
    });
    apply();
  }

  var palette = (function () {
    var wrap = document.createElement('div');
    wrap.className = 'pal';
    wrap.hidden = true;
    wrap.innerHTML =
      '<div class="pal-box" role="dialog" aria-modal="true" aria-label="Command palette">' +
      '<input class="pal-q" type="text" placeholder="Search pages, API, or type a command…" spellcheck="false" autocomplete="off" role="combobox" aria-expanded="true" aria-controls="pal-list" aria-autocomplete="list">' +
      '<ul class="pal-list" id="pal-list" role="listbox"></ul>' +
      '<p class="pal-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></p>' +
      '</div>';
    document.body.appendChild(wrap);
    var input = wrap.querySelector('.pal-q'), list = wrap.querySelector('.pal-list');
    var items = [], sel = 0, lastFocus = null;

    function actions() {
      var dark = document.documentElement.dataset.theme === 'dark';
      var a = [
        { label: dark ? 'Switch to light mode' : 'Switch to dark mode', tag: 'Action', run: function () { themeBtn.click(); } },
        { label: 'Open script generator', tag: 'Tool', run: function () { location.hash = '#generator'; } },
        { label: 'Open Lua playground', tag: 'Tool', run: function () { location.hash = '#playground'; } },
        { label: 'Open API index', tag: 'Tool', run: function () { location.hash = '#api-index'; } },
        { label: 'Copy link to this page', tag: 'Action', run: function () { copyText(location.href).then(function () { showToast('Link copied'); }); } },
        { label: 'Back to top', tag: 'Action', run: function () { window.scrollTo({ top: 0, behavior: 'smooth' }); } }
      ];
      if (!installBtn.hidden) a.push({ label: 'Install app', tag: 'Action', run: function () { installBtn.click(); } });
      return a;
    }

    function score(text, query) {
      var t = text.toLowerCase(), qq = query.toLowerCase();
      var at = t.indexOf(qq);
      if (at >= 0) return 1000 - at * 2 - (t.length - qq.length) * 0.5 + (at === 0 || /[\s._:(-]/.test(t.charAt(at - 1)) ? 200 : 0);
      var ti = 0, s = 0, run = 0;
      for (var i = 0; i < qq.length; i++) {
        var ch = qq.charAt(i);
        if (ch === ' ') continue;
        var f = t.indexOf(ch, ti);
        if (f < 0) return -1;
        run = f === ti ? run + 1 : 0;
        s += 10 + run * 6 + (f === 0 || /[\s._:(-]/.test(t.charAt(f - 1)) ? 12 : 0) - Math.min(8, f - ti);
        ti = f + 1;
      }
      return s;
    }

    function collect(query) {
      var out = [];
      if (!query) {
        recents().forEach(function (id) { out.push({ label: W.pages[id].title, tag: 'Recent', href: '#' + id }); });
        actions().forEach(function (a) { out.push(a); });
        order.forEach(function (id) { if (recents().indexOf(id) < 0) out.push({ label: W.pages[id].title, tag: 'Page', href: '#' + id }); });
        return out.slice(0, 40);
      }
      var cands = [];
      actions().forEach(function (a) { cands.push({ item: a, text: a.label, w: 30 }); });
      order.forEach(function (id) { cands.push({ item: { label: W.pages[id].title, tag: 'Page', href: '#' + id }, text: W.pages[id].title, w: 60 }); });
      index.forEach(function (e) {
        if (e.head === e.page) return;
        cands.push({ item: { label: e.head, sub: e.page, tag: 'Section', href: '#' + e.id + '/' + slug(e.head) }, text: e.head, w: 10 });
      });
      apiList.forEach(function (e) {
        cands.push({ item: { label: e.sig, sub: apiFlavor(e) + ' ' + KIND_LABEL[e.kind] + ' · ' + e.cat, tag: 'API', code: true, href: '#' + e.page + '/' + e.anchor }, text: e.name, w: 40 });
      });
      cands.forEach(function (c) {
        var sc = score(c.text, query);
        if (sc >= 0) out.push({ s: sc + c.w, item: c.item });
      });
      out.sort(function (a, b) { return b.s - a.s; });
      return out.slice(0, 50).map(function (o) { return o.item; });
    }

    function draw() {
      items = collect(input.value.trim());
      sel = Math.min(sel, Math.max(0, items.length - 1));
      if (!items.length) { list.innerHTML = '<li class="pal-none">Nothing found</li>'; return; }
      list.innerHTML = items.map(function (it, i) {
        return '<li role="option" id="pal-' + i + '" data-i="' + i + '"' + (i === sel ? ' aria-selected="true" class="on"' : '') + '>' +
          '<span class="pal-main">' + (it.code ? '<code>' + esc(it.label) + '</code>' : esc(it.label)) + (it.sub ? '<small>' + esc(it.sub) + '</small>' : '') + '</span>' +
          '<b class="pal-tag">' + esc(it.tag) + '</b></li>';
      }).join('');
      input.setAttribute('aria-activedescendant', 'pal-' + sel);
    }
    function move(d) {
      if (!items.length) return;
      sel = (sel + d + items.length) % items.length;
      list.querySelectorAll('li').forEach(function (li, i) {
        li.classList.toggle('on', i === sel);
        if (i === sel) { li.setAttribute('aria-selected', 'true'); li.scrollIntoView({ block: 'nearest' }); } else li.removeAttribute('aria-selected');
      });
      input.setAttribute('aria-activedescendant', 'pal-' + sel);
    }
    function choose(i) {
      var it = items[i];
      if (!it) return;
      close();
      if (it.run) it.run();
      else if (location.hash === it.href) route();
      else location.hash = it.href;
    }
    function open() {
      if (!wrap.hidden) { input.select(); return; }
      lastFocus = document.activeElement;
      closeMenu();
      wrap.hidden = false;
      body.classList.add('pal-open');
      input.value = '';
      sel = 0;
      draw();
      input.focus();
    }
    function close() {
      if (wrap.hidden) return;
      wrap.hidden = true;
      body.classList.remove('pal-open');
      if (lastFocus && lastFocus.focus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
    }
    var drawTimer = 0;
    input.addEventListener('input', function () { sel = 0; clearTimeout(drawTimer); drawTimer = setTimeout(draw, 40); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
      else if (e.key === 'Enter') { e.preventDefault(); clearTimeout(drawTimer); if (drawTimer) draw(); choose(sel); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'Tab') e.preventDefault();
    });
    list.addEventListener('click', function (e) {
      var li = e.target.closest('li[data-i]');
      if (li) choose(+li.dataset.i);
    });
    list.addEventListener('mousemove', function (e) {
      var li = e.target.closest('li[data-i]');
      if (li && +li.dataset.i !== sel) move(+li.dataset.i - sel);
    });
    wrap.addEventListener('mousedown', function (e) { if (e.target === wrap) close(); });
    return { open: open, close: close };
  })();

  var index = [];
  function buildIndex() {
    order.forEach(function (id) {
      var page = W.pages[id], head = page.title, buf = [];
      if (page.tool) {
        index.push({ id: id, page: page.title, head: page.title, text: page.tool.text });
        return;
      }
      var flush = function () {
        if (buf.length) index.push({ id: id, page: page.title, head: head, text: buf.join(' ') });
        buf = [];
      };
      var fence = false;
      page.md.split('\n').forEach(function (line) {
        if (/^```/.test(line)) fence = !fence;
        var h = !fence && line.match(/^#{2,3} (.+)$/);
        if (h) { flush(); head = h[1]; } else buf.push(line);
      });
      flush();
    });
    index.forEach(function (e) {
      e.headLow = e.head.toLowerCase();
      e.textLow = e.text.toLowerCase();
      e.hay = e.headLow + ' ' + e.textLow;
    });
  }

  function mark(text, words) {
    var parts = words.filter(Boolean).map(function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); });
    if (!parts.length) return esc(text);
    return text.split(new RegExp('(' + parts.join('|') + ')', 'gi')).map(function (piece, i) {
      return i % 2 ? '<mark>' + esc(piece) + '</mark>' : esc(piece);
    }).join('');
  }

  function search(term) {
    term = term.trim().toLowerCase();
    if (!term) { results.hidden = true; nav.hidden = false; return; }
    var words = term.split(/\s+/);
    var hits = [];
    index.forEach(function (e) {
      var score = 0;
      for (var i = 0; i < words.length; i++) {
        if (e.hay.indexOf(words[i]) < 0) return;
        if (e.headLow.indexOf(words[i]) >= 0) score += 5;
      }
      hits.push({ e: e, score: score + (e.headLow === term ? 10 : 0) });
    });
    hits.sort(function (a, b) { return b.score - a.score; });
    hits = hits.slice(0, 30);
    nav.hidden = true;
    results.hidden = false;
    if (!hits.length) { results.innerHTML = '<p class="none">No matches for “' + esc(term) + '”.</p>'; return; }
    results.innerHTML = '<ul>' + hits.map(function (h) {
      var e = h.e, t = e.text, at = e.textLow.indexOf(words[0]);
      var snip = at < 0 ? '' : (at > 30 ? '…' : '') + t.slice(Math.max(0, at - 30), at + 70).replace(/[`#*|]/g, '');
      var sec = e.head === e.page ? '' : '/' + slug(e.head);
      return '<li><a href="#' + e.id + sec + '"><b>' + mark(e.head, words) + '</b><small>' + esc(e.page) + '</small><span>' + mark(snip, words) + '</span></a></li>';
    }).join('') + '</ul>';
  }

  var searchTimer = 0;
  q.addEventListener('input', function () {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () { search(q.value); }, 70);
  });
  q.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { q.value = ''; search(''); q.blur(); }
    if (e.key === 'Enter') {
      clearTimeout(searchTimer);
      search(q.value);
      var a = results.querySelector('a');
      if (a) location.hash = a.getAttribute('href');
    }
  });
  results.addEventListener('click', function () { setTimeout(function () { q.value = ''; search(''); }, 0); });
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      palette.open();
      return;
    }
    var tag = (document.activeElement || {}).tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === '/') {
      e.preventDefault();
      openMenu();
      q.focus();
    }
    if (e.key === 'Escape') closeMenu();
  });

  var themeBtn = $('#theme-btn');
  function syncTheme() {
    themeBtn.textContent = document.documentElement.dataset.theme === 'dark' ? 'Light mode' : 'Dark mode';
    var tc = document.documentElement.dataset.theme === 'dark' ? '#05050c' : '#f1f3fb';
    document.querySelectorAll('meta[name="theme-color"]').forEach(function (m) { m.setAttribute('content', tc); });
  }
  themeBtn.addEventListener('click', function () {
    var next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    store('luaslice-wiki-theme', next);
    syncTheme();
  });

  var toTop = $('#to-top'), bar = $('#progress'), ticking = false;
  function onScroll() {
    ticking = false;
    var max = document.documentElement.scrollHeight - innerHeight;
    var y = scrollY;
    bar.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, y / max) : 0) + ')';
    toTop.hidden = y < 600;
  }
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  window.addEventListener('resize', onScroll);
  toTop.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });

  var standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (standalone) document.documentElement.classList.add('standalone');

  var installBtn = $('#install-btn'), deferred = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
    installBtn.hidden = false;
  });
  installBtn.addEventListener('click', function () {
    if (!deferred) return;
    deferred.prompt();
    deferred.userChoice.finally(function () { deferred = null; installBtn.hidden = true; });
  });
  window.addEventListener('appinstalled', function () {
    installBtn.hidden = true;
    showToast('LuaSlice Wiki installed');
  });

  window.addEventListener('offline', function () { body.classList.add('offline'); showToast('You are offline. Cached pages still work.'); });
  window.addEventListener('online', function () { body.classList.remove('offline'); showToast('Back online'); });
  if (navigator.onLine === false) body.classList.add('offline');

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    var reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (reloading) return;
      reloading = true;
      location.reload();
    });
    var offerUpdate = function (worker) {
      showToast('A new version of the wiki is ready.', 'Update', function () { worker.postMessage('skipWaiting'); }, true);
    };
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').then(function (reg) {
        if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
        reg.addEventListener('updatefound', function () {
          var nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', function () {
            if (nw.state === 'installed') {
              if (navigator.serviceWorker.controller) offerUpdate(nw);
              else showToast('Ready to work offline');
            }
          });
        });
        document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') reg.update(); });
      }).catch(function () {});
    });
  }

  if (W.version) $('#ver').textContent = 'LuaSlice ' + W.version;

  buildNav();
  buildApi();
  buildIndex();
  syncTheme();
  onScroll();
  window.addEventListener('hashchange', route);
  route();
  var intro = $('#intro');
  try { sessionStorage.setItem('luaslice-wiki-intro', '1'); } catch (e) {}
  if (intro && document.documentElement.classList.contains('no-intro')) {
    intro.remove();
  } else if (intro) {
    intro.addEventListener('animationend', function (e) { if (e.animationName === 'introExit') intro.remove(); });
    var skipIntro = function () { intro.classList.add('leave'); };
    intro.addEventListener('click', skipIntro);
    document.addEventListener('keydown', skipIntro, { once: true });
  }
  document.addEventListener('pointerdown', function (e) {
    var p = document.createElement('span');
    p.className = 'pop';
    p.style.left = e.clientX + 'px';
    p.style.top = e.clientY + 'px';
    p.addEventListener('animationend', function () { p.remove(); });
    document.body.appendChild(p);
  });
  var lastX = -99, lastY = -99;
  document.addEventListener('pointermove', function (e) {
    if (e.pointerType !== 'mouse') return;
    if (Math.abs(e.clientX - lastX) + Math.abs(e.clientY - lastY) < 14) return;
    lastX = e.clientX;
    lastY = e.clientY;
    var d = document.createElement('span');
    d.className = 'trail';
    d.style.left = lastX + 'px';
    d.style.top = lastY + 'px';
    d.addEventListener('animationend', function () { d.remove(); });
    document.body.appendChild(d);
  });
})();
