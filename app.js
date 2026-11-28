(function () {
  var W = window.WIKI;
  var $ = function (s) { return document.querySelector(s); };
  var doc = $('#doc'), nav = $('#nav'), pager = $('#pager'), toc = $('#toc');
  var results = $('#results'), q = $('#q'), body = document.body;
  var order = [];
  var current = null;
  var htmlCache = {};

  W.pages.generator = { title: 'Script generator', md: '', tool: 'generator.js' };
  if (!W.groups.some(function (g) { return g.pages.indexOf('generator') >= 0; })) {
    W.groups.splice(1, 0, { name: 'Tools', pages: ['generator'] });
  }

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

    doc.querySelectorAll('ul').forEach(function (ul) {
      var items = ul.children;
      if (!items.length) return;
      var pure = Array.prototype.every.call(items, function (li) {
        var c = li.firstElementChild;
        return li.children.length === 1 && c.tagName === 'CODE' && c.textContent === li.textContent.trim();
      });
      if (pure) ul.classList.add('chips');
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

  function renderTool(page) {
    doc.innerHTML = '<p class="loading">Loading ' + esc(page.title.toLowerCase()) + '…</p>';
    var id = current;
    loadScript(page.tool).then(function () {
      if (current !== id) return;
      window.LuaSliceGenerator.mount(doc, { copy: copyText, toast: showToast });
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
  }

  function route() {
    var r = parseHash();
    if (r.id !== current) render(r.id);
    var target = r.sec && document.getElementById(r.sec);
    if (target) target.scrollIntoView(); else window.scrollTo(0, 0);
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
  $('#search-btn').addEventListener('click', function () { openMenu(); q.focus(); });

  var index = [];
  function buildIndex() {
    order.forEach(function (id) {
      var page = W.pages[id], head = page.title, buf = [];
      if (page.tool) {
        index.push({ id: id, page: page.title, head: page.title, text: 'Generate Lua scripts and templates for the LuaSlice Lua API (.lua .luag) and the Psych Lua API (.luap .luapg): sprites, camera bop, note types, chart events, sounds, shaders, menus, options.' });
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
    var tag = (document.activeElement || {}).tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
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
