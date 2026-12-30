(() => {
  const D = window.ROUTE, G = window.GEO, ids = D.variants.map(v => v.id);
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const plural = (n, a, b, c) => { const x = n % 10, y = n % 100; return x === 1 && y !== 11 ? a : x >= 2 && x <= 4 && (y < 12 || y > 14) ? b : c; };
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const phone = matchMedia('(max-width: 860px)');

  /* ---------- Карта: лёгкий собственный движок на тайлах OpenStreetMap ---------- */
  function createMap(el, layer) {
    const T = 256, Z0 = 4, Z1 = 18, hi = (window.devicePixelRatio || 1) > 1.5;
    const st = { x: 150, y: 82, z: 5 }, imgs = new Map(), ptrs = new Map();
    let W = el.clientWidth, H = el.clientHeight, raf = 0, anim = null, wz = null, wpt = null, moved = 0, pinch = null, lastLoad = 0;
    let src = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', ok = 0, bad = 0, alt = false;
    const M = { st, onrender: null, onalt: null };
    const cz = z => Math.max(Z0, Math.min(Z1, z));
    const draw = () => { if (!raf) raf = requestAnimationFrame(frame); };
    M.draw = draw;
    M.proj = (lat, lon) => { const s = Math.sin(lat * Math.PI / 180); return [(lon + 180) / 360 * T, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * T]; };
    M.screen = (x, y) => { const k = 2 ** st.z; return [(x - st.x) * k + W / 2, (y - st.y) * k + H / 2]; };
    M.size = () => [W, H];
    M.dragged = () => moved > 6;

    function zoomAt(p, z) {
      z = cz(z);
      const a = 2 ** st.z, b = 2 ** z, dx = p[0] - W / 2, dy = p[1] - H / 2;
      st.x += dx / a - dx / b; st.y += dy / a - dy / b; st.z = z;
    }

    function tile(key, z, x, y) {
      const im = new Image();
      im.draggable = false; im.alt = ''; im.tz = z; im.tx = x; im.ty = y;
      im.onload = () => { im.ok = true; ok++; im.style.opacity = 1; draw(); };
      im.onerror = () => {
        im.bad = true; bad++;
        if (!alt && !ok && bad > 3) { // OpenStreetMap недоступен: запасной источник тайлов
          alt = true; src = 'https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png';
          imgs.forEach(i => i.remove()); imgs.clear();
          if (M.onalt) M.onalt();
        }
        draw();
      };
      im.src = src.replace('{z}', z).replace('{x}', x).replace('{y}', y);
      imgs.set(key, im); layer.appendChild(im);
    }

    function tiles(load) {
      const tz = cz(Math.round(st.z + (hi ? 0.3 : 0))), n = 2 ** tz, k = 2 ** (st.z - tz);
      const x0 = st.x * n - W / 2 / k, y0 = st.y * n - H / 2 / k, need = new Set();
      let wait = 0;
      for (let y = Math.floor(y0 / T); y <= Math.floor((y0 + H / k) / T); y++) {
        for (let x = Math.floor(x0 / T); x <= Math.floor((x0 + W / k) / T); x++) {
          if (x < 0 || y < 0 || x >= n || y >= n) continue;
          const key = tz + '/' + x + '/' + y;
          need.add(key);
          if (!imgs.has(key) && load) tile(key, tz, x, y);
          const im = imgs.get(key);
          if (!im || !(im.ok || im.bad)) wait++;
        }
      }
      // Тайлы прошлого масштаба остаются под новыми, пока те не загрузятся
      imgs.forEach((im, key) => {
        const m = 2 ** im.tz, s = T * 2 ** (st.z - im.tz);
        const px = (im.tx * T / m - st.x) * 2 ** st.z + W / 2, py = (im.ty * T / m - st.y) * 2 ** st.z + H / 2;
        const seen = px + s > 0 && py + s > 0 && px < W && py < H;
        if (im.tz === tz ? !need.has(key) : !wait || !seen || !im.ok || Math.abs(im.tz - tz) > 3) { im.remove(); imgs.delete(key); return; }
        const l = Math.round(px), t = Math.round(py);
        im.style.transform = `translate(${l}px,${t}px)`;
        im.style.width = Math.round(px + s) - l + 'px';
        im.style.height = Math.round(py + s) - t + 'px';
        im.style.zIndex = im.tz === tz ? 2 : 1;
      });
    }

    function frame(t) {
      raf = 0;
      if (anim) anim(t);
      else if (wz != null) {
        const d = wz - st.z;
        zoomAt(wpt, Math.abs(d) < 0.004 ? wz : st.z + d * 0.28);
        if (st.z === wz) wz = null;
      }
      st.x = Math.max(0, Math.min(T, st.x)); st.y = Math.max(0, Math.min(T, st.y));
      const busy = anim || wz != null, load = !busy || t - lastLoad > 220;
      if (load) lastLoad = t;
      tiles(load);
      if (M.onrender) M.onrender();
      if (busy) draw();
    }

    // Перелёт: по дороге карта отдаляется, чтобы обе точки были видны
    M.flyW = (x, y, z, now) => {
      z = cz(z); wz = null;
      const a = { x: st.x, y: st.y, z: st.z };
      const far = Math.hypot(x - a.x, y - a.y) * 2 ** Math.min(a.z, z) / Math.min(W, H);
      const up = Math.max(0, Math.log2(far) + 0.6);
      const ms = now || calm ? 0 : Math.min(1600, 500 + up * 200 + Math.abs(z - a.z) * 70);
      let t0 = 0;
      anim = t => {
        t0 = t0 || t;
        const p = ms ? Math.min(1, (t - t0) / ms) : 1, e = p < 0.5 ? 4 * p * p * p : 1 - (2 - 2 * p) ** 3 / 2;
        st.x = a.x + (x - a.x) * e; st.y = a.y + (y - a.y) * e;
        st.z = cz(a.z + (z - a.z) * e - up * Math.sin(Math.PI * p));
        if (p >= 1) anim = null;
      };
      draw();
    };
    M.fly = (lat, lon, z, now) => { const p = M.proj(lat, lon); M.flyW(p[0], p[1], z, now); };
    M.fit = (pts, pad, zmax, now) => {
      let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
      pts.forEach(p => { const w = M.proj(p[0], p[1]); a = Math.min(a, w[0]); b = Math.min(b, w[1]); c = Math.max(c, w[0]); d = Math.max(d, w[1]); });
      const z = Math.log2(Math.min((W - pad * 2) / Math.max(c - a, 1e-6), (H - pad * 2) / Math.max(d - b, 1e-6)));
      M.flyW((a + c) / 2, (b + d) / 2, Math.min(zmax, z), now);
    };
    M.zoom = d => { anim = null; wpt = [W / 2, H / 2]; wz = cz((wz == null ? st.z : wz) + d); draw(); };

    const at = e => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    el.addEventListener('wheel', e => {
      e.preventDefault(); anim = null; wpt = at(e);
      const d = -e.deltaY * (e.deltaMode ? 0.06 : e.ctrlKey ? 0.012 : 0.003);
      wz = cz((wz == null ? st.z : wz) + Math.max(-1, Math.min(1, d)));
      draw();
    }, { passive: false });
    el.addEventListener('dblclick', e => { anim = null; wpt = at(e); wz = cz(st.z + 1); draw(); });
    el.addEventListener('pointerdown', e => {
      if (e.button) return;
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (ptrs.size === 1) moved = 0;
      pinch = null; anim = null; wz = null;
      el.classList.add('drag');
    });
    addEventListener('pointermove', e => {
      const p = ptrs.get(e.pointerId);
      if (!p) return;
      const k = 2 ** st.z;
      if (ptrs.size === 1) {
        st.x -= (e.clientX - p[0]) / k; st.y -= (e.clientY - p[1]) / k;
        moved += Math.abs(e.clientX - p[0]) + Math.abs(e.clientY - p[1]);
      }
      p[0] = e.clientX; p[1] = e.clientY;
      if (ptrs.size === 2) { // щипок: сдвиг по середине между пальцами и масштаб по расстоянию
        const [a, b] = [...ptrs.values()], r = el.getBoundingClientRect();
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, m = [(a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top];
        if (pinch) { st.x -= (m[0] - pinch.m[0]) / k; st.y -= (m[1] - pinch.m[1]) / k; zoomAt(m, st.z + Math.log2(d / pinch.d)); }
        pinch = { d, m }; moved = 99;
      }
      draw();
    });
    const up = e => { if (ptrs.delete(e.pointerId)) { pinch = null; if (!ptrs.size) el.classList.remove('drag'); } };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    new ResizeObserver(() => { W = el.clientWidth; H = el.clientHeight; draw(); }).observe(el);
    return M;
  }

  /* ---------- Состояние и данные ---------- */
  const M = window.tripMap = createMap($('map'), $('tiles'));
  M.onalt = () => { $('attr2').textContent = ' · CARTO'; };
  const state = { v: 1, stop: null, place: null };
  const cur = () => D.variants[state.v];
  const stops = () => D.stops.filter(s => s.in.includes(cur().id));
  const at = p => G.places[p.name];
  const km = (a, b) => Math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 111 * Math.cos(a[0] * Math.PI / 180));
  // Места одной остановки, собранные в группы по расстоянию (км) до первого места группы
  const groups = (s, r) => {
    const g = [];
    s.places.forEach(p => { const c = at(p), h = g.find(x => km(x[0], c) < r); if (h) h.push(c); else g.push([c]); });
    return (G.flip[cur().id] || []).includes(s.id) ? g.reverse() : g;
  };

  /* ---------- Метки на карте ---------- */
  const pinsEl = $('pins'), pins = [];
  let badges = [];
  const mk = (cls, html, lat, lon) => {
    const el = document.createElement('button'), w = M.proj(lat, lon);
    el.type = 'button'; el.className = cls; el.innerHTML = html;
    pinsEl.appendChild(el);
    return { el, x: w[0], y: w[1] };
  };
  const start = mk('start', '<i></i><span>Москва</span>', G.start[0], G.start[1]);
  start.el.tabIndex = -1;
  D.stops.forEach(s => s.places.forEach((p, i) => {
    const c = at(p), m = mk('pin', `<i></i><span>${esc(p.name)}</span>`, c[0], c[1]);
    m.stop = s.id; m.i = i;
    m.el.setAttribute('aria-label', p.name);
    m.el.onclick = () => { if (!M.dragged()) go(s.id, i, true); };
    pins.push(m);
  }));

  /* ---------- Линия маршрута: сначала схема, затем дороги от OSRM ---------- */
  const lines = {};
  const world = a => { const f = new Float64Array(a.length * 2); a.forEach((p, i) => { const w = M.proj(p[0], p[1]); f[2 * i] = w[0]; f[2 * i + 1] = w[1]; }); return f; };
  const decode = s => {
    const out = [];
    let i = 0, la = 0, lo = 0;
    const next = () => { let r = 0, sh = 0, b; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32); return r & 1 ? ~(r >> 1) : r >> 1; };
    while (i < s.length) { la += next(); lo += next(); out.push([la / 1e5, lo / 1e5]); }
    return out;
  };
  const osrm = pts => fetch('https://router.project-osrm.org/route/v1/driving/' + pts.map(p => p[1] + ',' + p[0]).join(';') + '?overview=full&geometries=polyline')
    .then(r => r.json()).then(j => { if (j.code !== 'Ok') throw new Error(j.code); return world(decode(j.routes[0].geometry)); });
  function route() {
    const id = cur().id;
    if (lines[id]) return;
    const way = [G.start];
    stops().forEach(s => groups(s, 12).forEach(g => way.push(g[0])));
    const home = [way[way.length - 1], G.start];
    const L = lines[id] = { way, out: world(way), back: world(home), real: false };
    Promise.all([osrm(way), osrm(home)]).then(r => { L.out = r[0]; L.back = r[1]; L.real = true; M.draw(); }).catch(() => {});
  }
  function path(f) {
    const [W, H] = M.size(), k = 2 ** M.st.z, ox = W / 2 - M.st.x * k, oy = H / 2 - M.st.y * k, m = 40;
    let d = '', pen = false, lx = 0, ly = 0, ax = f[0] * k + ox, ay = f[1] * k + oy;
    for (let i = 2; i < f.length; i += 2) {
      const bx = f[i] * k + ox, by = f[i + 1] * k + oy;
      if (Math.max(ax, bx) < -m || Math.min(ax, bx) > W + m || Math.max(ay, by) < -m || Math.min(ay, by) > H + m) pen = false;
      else {
        if (!pen) { d += `M${ax.toFixed(1)},${ay.toFixed(1)}`; pen = true; lx = ax; ly = ay; }
        if (Math.abs(bx - lx) + Math.abs(by - ly) > 1.5 || i === f.length - 2) { d += `L${bx.toFixed(1)},${by.toFixed(1)}`; lx = bx; ly = by; }
      }
      ax = bx; ay = by;
    }
    return d;
  }
  M.onrender = () => {
    const z = M.st.z, L = lines[cur().id];
    pinsEl.classList.toggle('far', z < 8.6);
    pinsEl.classList.toggle('near', z >= 11.5);
    [start].concat(pins, badges).forEach(m => {
      if (m.el.hidden) return;
      const p = M.screen(m.x, m.y);
      m.el.style.transform = `translate(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px)`;
    });
    const shown = []; // на мелком масштабе прячем номера, которые наезжают друг на друга
    badges.forEach(b => {
      const p = M.screen(b.x, b.y), hid = shown.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 22);
      b.el.classList.toggle('hid', hid);
      if (!hid) shown.push(p);
    });
    if (!L) return;
    const d = path(L.out);
    $('l-out').setAttribute('d', d); $('l-case').setAttribute('d', d); $('l-back').setAttribute('d', path(L.back));
    $('lines').classList.toggle('sch', !L.real);
  };

  /* ---------- Фото с Wikimedia Commons ---------- */
  const API = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=12&prop=imageinfo&iiprop=url%7Csize%7Cmime%7Cextmetadata&iiextmetadatafilter=Artist%7CLicenseShortName&iiurlwidth=500&gsrsearch=';
  const plain = h => new DOMParser().parseFromString(h || '', 'text/html').body.textContent.trim().replace(/\s+/g, ' ').slice(0, 60);
  const cache = {};
  function shots(q, done, i = 0) {
    if (i >= q.length) return done([]);
    fetch(API + encodeURIComponent(q[i] + ' filetype:bitmap')).then(r => r.json()).then(j => {
      const out = Object.values((j.query || {}).pages || {}).sort((a, b) => a.index - b.index).map(p => (p.imageinfo || [])[0])
        .filter(x => x && x.thumburl && x.mime === 'image/jpeg' && x.width >= 900 && x.width / x.height > 0.62 && x.width / x.height < 2.3).slice(0, 4)
        .map(x => { const m = x.extmetadata || {}; return { src: x.thumburl, r: x.width / x.height, href: x.descriptionurl, by: plain((m.Artist || {}).value), lic: plain((m.LicenseShortName || {}).value) }; });
      if (out.length) done(out); else shots(q, done, i + 1);
    }).catch(() => shots(q, done, i + 1));
  }
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    io.unobserve(e.target);
    const box = e.target, q = JSON.parse(box.dataset.q);
    const put = a => {
      if (!a.length) { box.hidden = true; return; }
      box.innerHTML = a.map(x => `<figure style="width:${Math.round(170 * x.r)}px"><a href="${esc(x.href)}" target="_blank" rel="noopener"><img src="${esc(x.src)}" alt="${esc(box.dataset.n)}" loading="lazy"></a><figcaption>${esc([x.by, x.lic].filter(Boolean).join(' · ') || 'Wikimedia Commons')}</figcaption></figure>`).join('');
    };
    if (cache[q[0]]) put(cache[q[0]]); else shots(q, a => put(cache[q[0]] = a));
  }), { rootMargin: '200px' });

  /* ---------- Панель ---------- */
  function head() {
    const v = cur(), ss = stops(), n = ss.reduce((a, s) => a + s.places.length, 0);
    $('tabs').innerHTML = D.variants.map((x, i) => `<button type="button" role="tab" aria-selected="${i === state.v}" data-v="${i}"><b>${esc(x.days)}</b><span>${esc(x.name)}</span></button>`).join('');
    $('stats').textContent = `≈ ${v.km.toLocaleString('ru-RU')} км туда и обратно · ${ss.length} ${plural(ss.length, 'остановка', 'остановки', 'остановок')} · ${n} ${plural(n, 'место', 'места', 'мест')}`;
  }
  function view() {
    const v = cur(), ss = stops(), k = ss.findIndex(s => s.id === state.stop), s = ss[k];
    const leg = x => esc(x.leg[v.id] || x.leg.default);
    let h;
    if (!s) {
      h = `<p class="line">${esc(v.line)}</p><ol class="stops">` +
        ss.map((x, n) => `<li><button type="button" class="stop" data-stop="${x.id}"><span class="num">${n + 1}</span><span><span class="leg">${leg(x)}</span><span class="name">${esc(x.name)}</span><span class="sum">${esc(x.summary)}</span></span></button></li>`).join('') +
        `</ol><div class="end"><p class="leg">${esc(v.back.leg)}</p><p><b>Обратно в Москву.</b> ${esc(v.back.text)}</p></div>` +
        `<details class="tips"><summary>Перед выездом</summary>${D.tips.map(t => `<p><b>${esc(t.title)}.</b> ${esc(t.text)}</p>`).join('')}</details>` +
        '<p class="fine credit">Километраж и время в пути приблизительные; режим работы музеев, правила на границе и страховку перепроверь перед поездкой. Карта: участники OpenStreetMap. Линия маршрута: OSRM. Фото: Wikimedia Commons.</p>';
    } else {
      const nav = (x, t) => x ? `<button type="button" class="back" data-stop="${x.id}">${t.replace('%', esc(x.name))}</button>` : '';
      h = `<div class="top"><button type="button" class="back" data-stop="">← Весь маршрут</button><p class="leg">${leg(s)}</p><h2><span class="num">${k + 1}</span>${esc(s.name)}</h2><p class="sum">${esc(s.summary)}</p></div><ul class="places">` +
        s.places.map((p, i) => `<li class="place" data-place="${i}"><h3><button type="button" class="pick">${esc(p.name)}</button></h3><p class="tags">${esc(p.tags.join(' · '))}</p>` +
          `<div class="photos" data-n="${esc(p.name)}" data-q="${esc(JSON.stringify(at(p).slice(2)))}"></div><p>${esc(p.text)}</p><p class="tip">${esc(p.tip)}</p>` +
          `<p class="links"><a href="https://yandex.ru/maps/?text=${encodeURIComponent(p.map)}" target="_blank" rel="noopener">Яндекс.Карты</a>${p.site ? `<a href="${esc(p.site)}" target="_blank" rel="noopener">Официальный сайт</a>` : ''}</p></li>`).join('') +
        `</ul><nav class="next">${nav(ss[k - 1], '← %')}${nav(ss[k + 1], '% →')}</nav>`;
    }
    $('view').innerHTML = h;
    document.querySelectorAll('.photos').forEach(b => io.observe(b));
    mark();
  }
  function mark() {
    pins.forEach(p => {
      p.el.classList.toggle('cur', p.stop === state.stop);
      p.el.classList.toggle('dim', !!state.stop && p.stop !== state.stop);
      p.el.classList.toggle('on', p.stop === state.stop && p.i === state.place);
    });
    badges.forEach(b => b.el.classList.toggle('cur', b.stop === state.stop));
    document.querySelectorAll('.place').forEach(e => e.classList.toggle('on', +e.dataset.place === state.place));
    history.replaceState(null, '', '#' + [cur().id, state.stop, state.place].filter(x => x != null).join('/'));
  }
  function focus(now) {
    const s = D.stops.find(x => x.id === state.stop), pad = Math.min(80, M.size()[0] / 6);
    if (!s) M.fit(lines[cur().id].way, pad, 9, now);
    else if (state.place != null) { const c = at(s.places[state.place]); M.fly(c[0], c[1], Math.max(M.st.z, 15), now); }
    else M.fit(s.places.map(at), pad, 14, now);
  }
  function go(stop, place, fromMap) {
    const same = stop === state.stop;
    state.stop = stop; state.place = place;
    if (same) mark();
    else {
      view();
      $('panel').scrollTop = 0;
      if (phone.matches) { const y = $('view').getBoundingClientRect().top + scrollY - $('map').clientHeight; if (scrollY > y) scrollTo(0, y); }
    }
    focus();
    const on = fromMap && document.querySelector('.place.on');
    if (on) on.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
  }
  function setVariant() {
    badges.forEach(b => b.el.remove());
    badges = [];
    const act = stops();
    act.forEach((s, n) => groups(s, 35).forEach(g => {
      const b = mk('badge', n + 1, g.reduce((a, c) => a + c[0], 0) / g.length, g.reduce((a, c) => a + c[1], 0) / g.length);
      b.stop = s.id;
      b.el.setAttribute('aria-label', s.name);
      b.el.onclick = () => { if (!M.dragged()) go(s.id, null); };
      badges.push(b);
    }));
    pins.forEach(p => { p.el.hidden = !act.some(s => s.id === p.stop); });
    route(); head();
  }

  /* ---------- События и запуск ---------- */
  $('tabs').onclick = e => {
    const b = e.target.closest('[data-v]');
    if (!b || +b.dataset.v === state.v) return;
    state.v = +b.dataset.v; state.place = null;
    if (!stops().some(s => s.id === state.stop)) state.stop = null;
    setVariant(); view(); focus();
  };
  $('view').onclick = e => {
    if (e.target.closest('a')) return;
    const b = e.target.closest('[data-stop]'), p = e.target.closest('[data-place]');
    if (b) go(b.dataset.stop || null, null); else if (p) go(state.stop, +p.dataset.place);
  };
  const glow = e => { const b = e.type === 'mouseover' && e.target.closest('.stop'); badges.forEach(x => x.el.classList.toggle('hl', !!b && x.stop === b.dataset.stop)); };
  $('view').onmouseover = glow; $('view').onmouseleave = glow;
  $('zin').onclick = () => M.zoom(1);
  $('zout').onclick = () => M.zoom(-1);
  $('zfit').onclick = () => go(null, null);

  const h = decodeURIComponent(location.hash.slice(1)).split('/');
  if (ids.includes(h[0])) state.v = ids.indexOf(h[0]);
  const s0 = stops().find(s => s.id === h[1]);
  if (s0) { state.stop = s0.id; if (h[2] && s0.places[+h[2]]) state.place = +h[2]; }
  setVariant(); view(); focus(true);
})();
