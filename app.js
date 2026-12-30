(() => {
  const D = window.ROUTE, G = window.GEO, P = window.PLAN;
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
    let style = null, ok = 0, bad = 0, failed = false;
    const M = { st, onrender: null, onfail: null };
    const cz = z => Math.max(Z0, Math.min(Z1, z));
    const draw = () => { if (!raf) raf = requestAnimationFrame(frame); };
    M.draw = draw;
    M.proj = (lat, lon) => { const s = Math.sin(lat * Math.PI / 180); return [(lon + 180) / 360 * T, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * T]; };
    M.screen = (x, y) => { const k = 2 ** st.z; return [(x - st.x) * k + W / 2, (y - st.y) * k + H / 2]; };
    M.size = () => [W, H];
    M.dragged = () => moved > 6;
    M.unproj = (px, py) => { const k = 2 ** st.z, x = (px - W / 2) / k + st.x, y = (py - H / 2) / k + st.y; return [Math.atan(Math.sinh(Math.PI * (1 - 2 * y / T))) * 180 / Math.PI, x / T * 360 - 180]; };
    M.setStyle = s => { style = s; ok = bad = 0; failed = false; imgs.forEach(i => i.remove()); imgs.clear(); draw(); };
    M.resize = () => { W = el.clientWidth; H = el.clientHeight; };

    function zoomAt(p, z) {
      z = cz(z);
      const a = 2 ** st.z, b = 2 ** z, dx = p[0] - W / 2, dy = p[1] - H / 2;
      st.x += dx / a - dx / b; st.y += dy / a - dy / b; st.z = z;
    }

    function tile(key, z, x, y) {
      const im = new Image(), s = style;
      im.draggable = false; im.alt = ''; im.tz = z; im.tx = x; im.ty = y;
      im.onload = () => { if (s !== style) return; im.ok = true; ok++; im.style.opacity = 1; draw(); };
      im.onerror = () => {
        if (s !== style) return;
        im.bad = true; bad++;
        if (!failed && !ok && bad > 3) { failed = true; if (M.onfail) M.onfail(); } // источник тайлов недоступен: снаружи выберут запасной
        draw();
      };
      im.src = s.url.replace('{s}', 'abcd'[(x + y) % 4]).replace('{r}', hi ? '@2x' : '').replace('{z}', z).replace('{x}', x).replace('{y}', y);
      imgs.set(key, im); layer.appendChild(im);
    }

    function tiles(load) {
      if (!style) return;
      const tz = cz(Math.round(st.z + (hi && !style.url.includes('{r}') ? 0.3 : 0))), n = 2 ** tz, k = 2 ** (st.z - tz);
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

  /* ---------- Данные: города, места, расстояния ---------- */
  const M = window.tripMap = createMap($('map'), $('tiles'));
  const lib = {};
  D.stops.forEach(s => s.places.forEach(p => { const g = G.places[p.name]; lib[p.name] = Object.assign({}, p, { at: [g[0], g[1]], q: g.slice(2), h: P.hours[p.name] || 1 }); }));
  const cities = P.cities.map((c, i) => Object.assign({}, c, { k: i + 1, places: c.places.map(p => typeof p === 'string' ? lib[p] : p) }));
  const byId = {};
  cities.forEach(c => { byId[c.id] = c; c.nm = c.places.filter(p => !p.extra).length; });
  const store = { get: k => { try { return localStorage.getItem('mbt.' + k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem('mbt.' + k, v); } catch (e) {} } };

  // Вид карты: тайлы OpenStreetMap в двух оформлениях (разница только в CSS-фильтре, тайлы те же)
  const STYLES = [{ id: 'color', name: 'Цветная' }, { id: 'light', name: 'Светлая' }];
  const SRC = ['https://tile.openstreetmap.org/{z}/{x}/{y}.png', 'https://tile.openstreetmap.de/{z}/{x}/{y}.png']; // второй адрес запасной
  let si = Math.max(0, STYLES.findIndex(x => x.id === store.get('map'))), src = 0;
  function useStyle(i, byUser) {
    si = i;
    if (byUser) store.set('map', STYLES[i].id);
    $('tiles').className = 'tiles ' + STYLES[i].id;
    $('zstyle').textContent = STYLES[i].name;
    uiDirty = true;
  }
  M.onfail = () => { if (src + 1 < SRC.length) M.setStyle({ url: SRC[++src] }); };

  /* ---------- Старт: откуда выезжаем ---------- */
  const STARTS = P.starts, DEF = STARTS[0];
  const clean = t => String(t || '').replace(/[|<>=]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
  const readStart = v => { // «tver» или «56.8587,35.9176»
    const known = STARTS.find(x => x.id === v), m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(v || '');
    if (known) return known;
    return m && Math.abs(+m[1]) < 85 && Math.abs(+m[2]) <= 180 ? { id: null, name: 'Своя точка', at: [+m[1], +m[2]] } : null;
  };
  const H0 = decodeURIComponent(location.hash.slice(1)).split('/'), hs = H0[0].includes('=') ? [H0[0].split('=')[0], H0[0].split('=').slice(1).join('=')] : [null, H0[0]];
  let S = DEF, startSig = null;
  {
    const sv = (store.get('start') || '').split('|'), kept = readStart(sv[0]);
    S = (hs[0] != null ? readStart(hs[0]) : hs[1] ? DEF : kept) || DEF; // адрес с маршрутом важнее сохранённого старта
    if (!S.id && kept && !kept.id && kept.at.join() === S.at.join() && clean(sv[1])) S = { id: null, name: clean(sv[1]), at: S.at };
  }
  const fromS = () => S.gen ? 'от ' + S.gen : 'от старта';

  // Матрица «откуда-куда»: 0 это старт, дальше города по порядку. Сначала оценка по прямой, затем дороги от OSRM.
  const pts = [S.at].concat(cities.map(c => c.at));
  const hav = (a, b) => { const r = Math.PI / 180, x = (b[1] - a[1]) * r * Math.cos((a[0] + b[0]) * r / 2), y = (b[0] - a[0]) * r; return Math.hypot(x, y) * 6371; };
  const est = k => k / (55 + 35 * Math.min(1, k / 250)) * 60;
  const KM = pts.map(a => pts.map(b => hav(a, b) * 1.14)), MIN = KM.map(r => r.map(est));
  const mats = {}, keyOf = () => 'm' + pts.map(p => p.join()).join(';').split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  let exact = false, mkey = '';
  function fill(km, min) {
    if (!Array.isArray(km) || !Array.isArray(min) || km.length !== pts.length || min.length !== pts.length) return false;
    for (let i = 0; i < pts.length; i++) for (let j = 0; j < pts.length; j++) {
      if (i !== j && km[i] && min[i] && km[i][j] > 0 && min[i][j] > 0) { KM[i][j] = km[i][j]; MIN[i][j] = min[i][j]; }
    }
    return exact = true;
  }
  // Два открытых сервера OSRM: если первый не отвечает, спрашиваем второй
  const HOSTS = ['https://router.project-osrm.org', 'https://routing.openstreetmap.de/routed-car'];
  const ask = (path, ok, i = 0) => fetch(HOSTS[i] + path).then(r => r.json()).then(j => { if (j.code !== 'Ok' || !ok(j)) throw new Error(j.code); return j; })
    .catch(e => { if (i + 1 < HOSTS.length) return ask(path, ok, i + 1); throw e; });
  function table() {
    const key = mkey;
    ask('/table/v1/driving/' + pts.map(p => p[1] + ',' + p[0]).join(';') + '?annotations=distance,duration', j => j.distances && j.durations)
      .then(j => {
        const km = j.distances.map(r => r.map(v => v == null ? 0 : Math.round(v / 100) / 10)), min = j.durations.map(r => r.map(v => v == null ? 0 : Math.round(v / 6) / 10));
        mats[key] = [km, min];
        store.set('mx', JSON.stringify([key, km, min]));
        if (key === mkey && fill(km, min)) { head(); view(true); } // ответ на прежний старт только запоминаем
      }).catch(() => {});
  }
  // Расстояния для текущего старта: из памяти, иначе оценка и запрос к серверу
  function matrix() {
    mkey = keyOf();
    if (mats[mkey] && fill(mats[mkey][0], mats[mkey][1])) return;
    exact = false;
    table();
  }
  function setStart(ns) {
    S = ns;
    pts[0] = S.at;
    for (let i = 1; i < pts.length; i++) { KM[0][i] = KM[i][0] = hav(S.at, pts[i]) * 1.14; MIN[0][i] = MIN[i][0] = est(KM[0][i]); }
    const w = M.proj(S.at[0], S.at[1]);
    start.x = w[0]; start.y = w[1]; start.el.lastChild.textContent = S.name;
    [lineCache, homeCache].forEach(c => Object.keys(c).forEach(k => { delete c[k]; }));
    store.set('start', S.id || S.at.join() + '|' + S.name);
    matrix();
    drawRoute(true); head(); view(true); focus();
  }
  // Подпись для своей точки: ближайший населённый пункт по данным OpenStreetMap
  function nameStart() {
    const at = S.at;
    fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=ru&lat=' + at[0] + '&lon=' + at[1]).then(r => r.json()).then(j => {
      const a = j.address || {}, n = clean(a.city || a.town || a.village || a.municipality || j.name);
      if (!n || S.at !== at) return;
      S = { id: null, name: n, at };
      start.el.lastChild.textContent = n;
      store.set('start', at.join() + '|' + n);
      head(); view(true);
    }).catch(() => {});
  }

  /* ---------- Состояние ---------- */
  const state = { city: null, place: null };
  const F = new Set((store.get('f') || '').split('|').filter(t => P.tags.some(x => x[0] === t)));
  let route = [], fresh = null, round = store.get('mode') !== 'one', big = store.get('big') === '1'; // round: считать ли обратную дорогу; big: город на весь экран
  const valid = a => a.filter((id, i) => byId[id] && a.indexOf(id) === i);
  const seq = (ids = route) => [0].concat(ids.map(id => byId[id].k), round ? [0] : []);
  const legs = () => { const s = seq(), out = []; for (let i = 0; i < s.length - 1; i++) out.push({ km: KM[s[i]][s[i + 1]], min: MIN[s[i]][s[i + 1]] }); return out; };
  const pass = p => !F.size || p.tags.some(t => F.has(t));
  const shown = c => c.places.filter(p => !p.extra && pass(p)); // основные места: идут в расчёт времени
  const more = c => c.places.filter(p => p.extra && pass(p)); // дополнительные: видны, когда город открыт на весь экран
  const hours = c => shown(c).reduce((a, p) => a + p.h, 0);
  // Лучшее место для вставки города в текущий порядок и цена такого заезда
  const detour = (k, s = seq()) => {
    let best = null;
    for (let i = 0; i < s.length - 1; i++) {
      const a = s[i], b = s[i + 1], d = { km: KM[a][k] + KM[k][b] - KM[a][b], min: MIN[a][k] + MIN[k][b] - MIN[a][b], i, a, b };
      if (!best || d.km < best.km) best = d;
    }
    if (!round) { // в одну сторону город можно ещё и дописать в конец
      const a = s[s.length - 1], d = { km: KM[a][k], min: MIN[a][k], i: s.length - 1, a, b: null };
      if (!best || d.km < best.km) best = d;
    }
    return best;
  };
  // Тот же набор городов в порядке без лишних петель (перебор разворотов и перестановок)
  function better(ids = route) {
    const cost = r => { let s = 0, a = 0; r.forEach(k => { s += KM[a][k]; a = k; }); return s + (round ? KM[a][0] : 0); };
    const was = ids.map(id => byId[id].k), base = cost(was);
    let r = was.slice(), c = base, go = true, guard = 0;
    while (go && guard++ < 60) {
      go = false;
      for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) {
        const t = r.slice(0, i).concat(r.slice(i, j + 1).reverse(), r.slice(j + 1)), tc = cost(t);
        if (tc < c - 0.5) { r = t; c = tc; go = true; }
      }
      for (let i = 0; i < r.length; i++) for (let j = 0; j < r.length; j++) {
        if (i === j) continue;
        const t = r.slice(), x = t.splice(i, 1)[0];
        t.splice(j, 0, x);
        const tc = cost(t);
        if (tc < c - 0.5) { r = t; c = tc; go = true; }
      }
    }
    if (round && was.indexOf(r[0]) > was.indexOf(r[r.length - 1])) r.reverse();
    return { save: base - cost(r), ids: r.map(k => cities[k - 1].id) };
  }

  // Готовый набор для текущего старта. Не из Москвы порядок подбирается заново, а остановки на подъезде
  // (Бородино, Вязьма, Смоленск) остаются, только если они почти по пути.
  const pres = {};
  function presetRoute(x) {
    if (S.id === DEF.id) return x.route.slice();
    const key = [x.id, mkey, exact, round].join();
    if (!pres[key]) {
      const ids = better(x.route.filter(id => !P.approach.includes(id))).ids, first = ids.length ? byId[ids[0]].k : 0, pre = [];
      let a = 0; // подъездные остановки встают в начало пути, от ближних к дальним, если крюк не больше 60 км
      x.route.filter(id => P.approach.includes(id)).sort((p, q) => KM[0][byId[p].k] - KM[0][byId[q].k]).forEach(id => {
        const k = byId[id].k;
        if (KM[a][k] + KM[k][first] - KM[a][first] <= 60) { pre.push(id); a = k; }
      });
      pres[key] = pre.concat(ids);
    }
    return pres[key].slice();
  }
  const setKey = a => a.slice().sort().join('.');

  /* ---------- Формат ---------- */
  const num = n => Math.round(n).toLocaleString('ru-RU');
  const dur = m => { m = Math.max(5, Math.round(m / 5) * 5); const h = Math.floor(m / 60), r = m % 60; return (h ? h + ' ч' : '') + (h && r ? ' ' : '') + (r || !h ? r + ' мин' : ''); };
  const hrs = h => h < 1 ? Math.round(h * 60) + ' мин' : String(Math.round(h * 2) / 2).replace('.', ',') + ' ч';
  const legText = l => l.km < 0.5 ? 'на месте' : (exact ? '' : '≈ ') + num(l.km) + ' км · ' + dur(l.min);
  const places = n => n + ' ' + plural(n, 'место', 'места', 'мест');

  /* ---------- Метки на карте ---------- */
  const pinsEl = $('pins'), legsEl = $('legs'), pins = [], marks = [], legEls = [];
  let ui = [], uiDirty = true;
  addEventListener('resize', () => { uiDirty = true; });
  const mk = (cls, html, lat, lon) => {
    const el = document.createElement('button'), w = M.proj(lat, lon);
    el.type = 'button'; el.className = cls; el.innerHTML = html;
    pinsEl.appendChild(el);
    return { el, x: w[0], y: w[1] };
  };
  const start = mk('start', `<i></i><span>${esc(S.name)}</span>`, S.at[0], S.at[1]);
  start.el.tabIndex = -1;
  cities.forEach(c => {
    c.places.forEach((p, i) => {
      const m = mk('pin', `<i></i><span>${esc(p.name)}</span>`, p.at[0], p.at[1]);
      m.city = c.id; m.i = i; m.p = p;
      m.el.setAttribute('aria-label', p.name);
      m.el.onclick = () => { if (!M.dragged()) go(c.id, i, true); };
      pins.push(m);
    });
    const b = mk('badge', `<b></b><span>${esc(c.name)}</span>`, c.at[0], c.at[1]);
    b.city = c.id;
    b.el.setAttribute('aria-label', c.name);
    b.el.onclick = () => { if (!M.dragged()) go(c.id, null); };
    marks.push(b);
  });

  /* ---------- Линия маршрута: сначала схема, затем дороги от OSRM ---------- */
  const lineCache = {}, homeCache = {}, FR = [0.5, 0.38, 0.62, 0.26, 0.74];
  const SPOTS = [[0, 0], [0, 1], [0, -1], [1, 0], [2, 0], [1, 1], [1, -1], [2, 1], [2, -1], [3, 0], [4, 0]]; // [номер доли из FR, сторона]
  let line = null, home = null, lineT = 0;
  const world = a => { const f = new Float64Array(a.length * 2); a.forEach((p, i) => { const w = M.proj(p[0], p[1]); f[2 * i] = w[0]; f[2 * i + 1] = w[1]; }); return f; };
  const decode = s => {
    const out = [];
    let i = 0, la = 0, lo = 0;
    const next = () => { let r = 0, sh = 0, b; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32); return r & 1 ? ~(r >> 1) : r >> 1; };
    while (i < s.length) { la += next(); lo += next(); out.push([la / 1e5, lo / 1e5]); }
    return out;
  };
  // Точки для подписи участка: середина пути между вершинами a и b и запасные места рядом
  const along = (f, a, b) => {
    const cum = [0];
    for (let i = a; i < b; i++) cum.push(cum[cum.length - 1] + Math.hypot(f[2 * i + 2] - f[2 * i], f[2 * i + 3] - f[2 * i + 1]));
    const tot = cum[cum.length - 1];
    return FR.map(t => {
      if (!tot) return [f[2 * a], f[2 * a + 1]];
      const d = t * tot;
      let i = 1;
      while (i < cum.length - 1 && cum[i] < d) i++;
      const u = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1), j = a + i - 1;
      return [f[2 * j] + (f[2 * j + 2] - f[2 * j]) * u, f[2 * j + 1] + (f[2 * j + 3] - f[2 * j + 1]) * u];
    });
  };
  const prep = L => { L.lab = []; for (let i = 0; i < L.cut.length - 1; i++) L.lab.push(along(L.f, L.cut[i], Math.max(L.cut[i], L.cut[i + 1]))); return L; };
  const mkLine = way => prep({ way, f: world(way), cut: way.map((p, i) => i), real: false, asked: false });
  // Дорога от OSRM: геометрия плюс номера вершин, в которых линия проходит через каждый город
  const osrm = w => ask('/route/v1/driving/' + w.map(p => p[1] + ',' + p[0]).join(';') + '?overview=full&geometries=polyline', j => j.routes && j.routes[0])
    .then(j => {
      const f = world(decode(j.routes[0].geometry)), n = f.length / 2, cut = [0];
      let from = 0;
      for (let i = 1; i < w.length - 1; i++) {
        const loc = ((j.waypoints || [])[i] || {}).location, p = loc ? M.proj(loc[1], loc[0]) : M.proj(w[i][0], w[i][1]);
        let best = from, bd = Infinity;
        for (let v = from; v < n; v++) {
          const d = Math.hypot(f[2 * v] - p[0], f[2 * v + 1] - p[1]);
          if (d < bd) { bd = d; best = v; if (d < 3e-5) break; }
        }
        cut.push(best); from = best;
      }
      cut.push(n - 1);
      return { f, cut };
    });
  function drawRoute(now) {
    clearTimeout(lineT);
    if (!route.length) { line = home = null; M.draw(); return; }
    const key = route.join('.'), last = route[route.length - 1];
    const L = line = lineCache[key] || (lineCache[key] = mkLine([S.at].concat(route.map(id => byId[id].at))));
    const B = home = homeCache[last] || (homeCache[last] = mkLine([byId[last].at, S.at]));
    M.draw();
    if (L.asked && (B.asked || !round)) return;
    const load = X => {
      if (X.asked) return;
      X.asked = true;
      osrm(X.way).then(r => { X.f = r.f; X.cut = r.cut; X.real = true; prep(X); M.draw(); }).catch(() => { X.asked = false; });
    };
    lineT = setTimeout(() => { load(L); if (round) load(B); }, now ? 0 : 600); // пауза, чтобы не дёргать сервер на каждое нажатие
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
    const z = M.st.z;
    pinsEl.classList.toggle('far', z < 8.6);
    pinsEl.classList.toggle('near', z >= 11.5);
    [start].concat(pins, marks).forEach(m => {
      if (m.el.hidden) return;
      const p = M.screen(m.x, m.y);
      m.el.style.transform = `translate(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px)`;
    });
    const taken = []; // на мелком масштабе соседние метки сливаются: номера маршрута в одну «5-6», прочие города прячутся
    marks.filter(b => !b.el.hidden).sort((a, b) => (a.n < 0) - (b.n < 0) || a.n - b.n).forEach(b => {
      const p = M.screen(b.x, b.y), on = b.n >= 0, hit = taken.find(q => Math.hypot(q.p[0] - p[0], q.p[1] - p[1]) < (on ? 22 : 15));
      b.el.classList.toggle('hid', !!hit);
      if (!hit) taken.push({ p, b, ns: on ? [b.n + 1] : [] });
      else if (on && hit.ns.length) hit.ns.push(b.n + 1);
    });
    taken.forEach(q => {
      const a = q.ns, t = a.length < 2 ? String(a[0] || '') : a[a.length - 1] - a[0] === a.length - 1 ? a[0] + '-' + a[a.length - 1] : a.join(',');
      if (q.b.t !== t) { q.b.t = t; q.b.el.firstChild.textContent = t; q.b.el.classList.toggle('multi', a.length > 1); }
    });
    const d = line ? path(line.f) : '';
    $('l-out').setAttribute('d', d); $('l-case').setAttribute('d', d); $('l-back').setAttribute('d', round && home ? path(home.f) : '');
    $('lines').classList.toggle('sch', !line || !line.real);

    // Подписи участков на линии: километры и время. Прячутся, если не помещаются между соседними метками.
    const [W, H] = M.size(), far = z < 8.6, boxes = (far ? taken.filter(q => q.ns.length).map(q => q.p) : []).concat([M.screen(start.x, start.y)]).map(p => [p[0] - 12, p[1] - 12, p[0] + 12, p[1] + 12]);
    if (uiDirty) { // кнопки поверх карты: подписи под них не заезжают
      const m = $('map').getBoundingClientRect();
      ui = [$('sumbar'), document.querySelector('.ctl')].map(e => { const r = e.getBoundingClientRect(); return [r.left - m.left - 4, r.top - m.top - 4, r.right - m.left + 4, r.bottom - m.top + 4]; });
      uiDirty = false;
    }
    ui.forEach(r => boxes.push(r));
    const nb = boxes.length;
    const L = line ? legs() : [], items = [];
    if (line) for (let i = 0; i < route.length; i++) items.push({ l: L[i], pts: line.lab[i], a: i ? marks[byId[route[i - 1]].k - 1] : start, b: marks[byId[route[i]].k - 1] });
    if (line && round && home) items.push({ l: L[L.length - 1], pts: home.lab[0], a: marks[byId[route[route.length - 1]].k - 1], b: start, back: true });
    items.forEach((it, i) => {
      while (legEls.length <= i) { const el = document.createElement('div'); el.className = 'lg'; el.hidden = true; legsEl.appendChild(el); legEls.push({ el, t: '' }); }
      const g = legEls[i], t = (it.back ? '<i>обратно</i>' : '') + `<b>${exact ? '' : '≈ '}${num(it.l.km)} км</b><span>${dur(it.l.min)}</span>`;
      const pa = M.screen(it.a.x, it.a.y), pb = M.screen(it.b.x, it.b.y);
      const len = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
      let at = null;
      if (it.pts && len >= 36) {
        if (g.t !== t) { g.t = t; g.el.innerHTML = t; g.el.hidden = false; g.w = g.el.offsetWidth; g.h = g.el.offsetHeight; }
        let nx = (pa[1] - pb[1]) / len, ny = (pb[0] - pa[0]) / len; // нормаль к участку, смотрит вверх
        if (ny > 0) { nx = -nx; ny = -ny; }
        const side = Math.abs(nx) * g.w / 2 + Math.abs(ny) * g.h / 2 + 12;
        for (const [fi, o] of SPOTS) { // сначала на самой линии, затем сбоку от неё
          const p = M.screen(it.pts[fi][0], it.pts[fi][1]), c = [p[0] + nx * side * o, p[1] + ny * side * o];
          const r = [c[0] - g.w / 2 - 2, c[1] - g.h / 2 - 2, c[0] + g.w / 2 + 2, c[1] + g.h / 2 + 2];
          if (r[0] < 4 || r[1] < 4 || r[2] > W - 4 || r[3] > H - 4 || boxes.some(q => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1])) continue;
          at = c; boxes.push(r); break;
        }
      }
      g.el.hidden = !at;
      if (at) g.el.style.transform = `translate(${at[0].toFixed(1)}px,${at[1].toFixed(1)}px) translate(-50%,-50%)`;
    });
    for (let i = items.length; i < legEls.length; i++) legEls[i].el.hidden = true;
    // Точки городов вне маршрута уступают место подписям
    taken.forEach(q => { if (!q.ns.length && boxes.slice(nb).some(r => q.p[0] > r[0] - 6 && q.p[0] < r[2] + 6 && q.p[1] > r[1] - 6 && q.p[1] < r[3] + 6)) q.b.el.classList.add('hid'); });
  };

  /* ---------- Фото с Wikimedia Commons ---------- */
  const API = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=12&prop=imageinfo&iiprop=url%7Csize%7Cmime%7Cextmetadata&iiextmetadatafilter=Artist%7CLicenseShortName&iiurlwidth=800&gsrsearch=';
  const plain = h => new DOMParser().parseFromString(h || '', 'text/html').body.textContent.trim().replace(/\s+/g, ' ').slice(0, 60);
  const cache = {}, wait = {};
  function shots(q, done, i = 0) {
    if (i >= q.length) return done([]);
    fetch(API + encodeURIComponent(q[i] + ' filetype:bitmap')).then(r => r.json()).then(j => {
      const out = Object.values((j.query || {}).pages || {}).sort((a, b) => a.index - b.index).map(p => (p.imageinfo || [])[0])
        .filter(x => x && x.thumburl && x.mime === 'image/jpeg' && x.width >= 900 && x.width / x.height > 0.62 && x.width / x.height < 2.3).slice(0, 6)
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
      box.innerHTML = a.map(x => `<figure style="--r:${x.r.toFixed(3)}"><a href="${esc(x.href)}" target="_blank" rel="noopener"><img src="${esc(x.src)}" alt="${esc(box.dataset.n)}" loading="lazy"></a><figcaption>${esc([x.by, x.lic].filter(Boolean).join(' · ') || 'Wikimedia Commons')}</figcaption></figure>`).join('');
    };
    const k = q[0];
    if (cache[k]) put(cache[k]);
    else if (wait[k]) wait[k].push(put); // тот же запрос уже в пути: ждём его, а не шлём второй
    else { wait[k] = [put]; shots(q, a => { cache[k] = a; wait[k].forEach(f => f(a)); delete wait[k]; }); }
  }), { rootMargin: '200px' });

  /* ---------- Шапка: итоги, готовые наборы, фильтры ---------- */
  let tot = null, totRaf = 0;
  function head() {
    const L = route.length ? legs() : [], cs = route.map(id => byId[id]), dir = round ? 'туда и обратно' : 'в одну сторону';
    const to = { km: L.reduce((a, l) => a + l.km, 0), min: L.reduce((a, l) => a + l.min, 0), h: cs.reduce((a, c) => a + hours(c), 0) };
    const from = tot || to, t0 = performance.now(), ms = calm || !tot ? 0 : 450;
    const paint = v => {
      const days = route.length ? Math.max(1, Math.round((v.min / 60 + v.h) / 11)) : 0, ap = exact ? '' : '≈ ';
      $('tot').innerHTML = `<div><b>${ap}${num(v.km)} км</b><span>${dir}</span></div><div><b>${ap}${num(v.min / 60)} ч</b><span>за рулём</span></div>` +
        `<div><b>≈ ${num(v.h)} ч</b><span>на осмотр</span></div><div><b>≈ ${days}</b><span>${plural(days, 'день', 'дня', 'дней')}</span></div>`;
      $('sumbar').innerHTML = route.length ? `<span>${route.length} ${plural(route.length, 'город', 'города', 'городов')} · </span>${ap}${num(v.km)} км ${dir} · ${ap}${num(v.min / 60)} ч<span> за рулём</span>` : 'Маршрут пуст';
    };
    cancelAnimationFrame(totRaf);
    const step = t => {
      const p = ms ? Math.min(1, (t - t0) / ms) : 1, e = 1 - (1 - p) ** 3;
      paint({ km: from.km + (to.km - from.km) * e, min: from.min + (to.min - from.min) * e, h: from.h + (to.h - from.h) * e });
      if (p < 1) totRaf = requestAnimationFrame(step);
    };
    step(t0);
    tot = to; uiDirty = true;
    $('note').textContent = exact ? '' : 'Пока это оценка по прямой: точные километры и время по дорогам подтянутся сами, когда ответит сервер маршрутов.';
    if (!route.length) $('split').textContent = '';
    else {
      const k = byId[route[route.length - 1]].k, back = { km: KM[k][0], min: MIN[k][0] }, way = `${byId[route[route.length - 1]].name} → ${S.name}`;
      $('split').textContent = round
        ? `Туда ${legText({ km: to.km - back.km, min: to.min - back.min })}, обратно (${way}) ${legText(back)}.`
        : `Обратная дорога не считается: это ещё ${legText(back)} (${way}).`;
    }
    $('mode').innerHTML = [['round', 'Туда и обратно'], ['one', 'В одну сторону']].map(m => `<button type="button" class="chip" data-mode="${m[0]}" aria-pressed="${(m[0] === 'round') === round}">${m[1]}</button>`).join('');
    const sig = (S.id || S.at.join()) + S.name;
    if (sig !== startSig) { // список пересобирается только при смене старта, чтобы не закрывался под рукой
      startSig = sig;
      $('start').innerHTML = STARTS.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('') + (S.id ? '' : `<option value="custom">${esc(S.name)}</option>`) +
        '<option value="find">Другой город…</option><option value="pick">Указать на карте…</option>';
      $('start').value = S.id || 'custom';
      $('title').textContent = S.title || (S.gen ? `Из ${S.gen} в Беларусь` : 'В Беларусь на машине');
      document.title = $('title').textContent + (S.title || !S.gen ? '' : ' на машине') + ': конструктор маршрута';
    }
    const key = setKey(route);
    $('tabs').innerHTML = P.presets.map(x => `<button type="button" class="chip" data-preset="${x.id}" aria-pressed="${setKey(presetRoute(x)) === key}">${esc(x.name)}</button>`).join('');
    $('filt').innerHTML = P.tags.map(t => `<button type="button" class="chip" data-tag="${esc(t[0])}" aria-pressed="${F.has(t[0])}">${esc(t[1])}</button>`).join('');
  }

  /* ---------- Панель ---------- */
  const meta = c => { const n = shown(c).length; return !n ? 'нет мест по фильтру' : (F.size ? `${n} из ${c.nm} мест` : places(n)) + ' · ≈ ' + hrs(hours(c)) + ' на осмотр'; };
  const nameOf = k => k ? cities[k - 1].name : S.name;
  function planView() {
    const L = legs(), opt = route.length > 2 ? better() : null;
    const row = (id, i) => {
      const c = byId[id];
      return `<li class="leg">${legText(L[i])}</li><li class="city${id === fresh ? ' new' : ''}" data-city="${id}"><button type="button" class="open"><span class="num">${i + 1}</span><span><span class="name">${esc(c.name)}</span><span class="meta">${meta(c)}</span></span></button>` +
        `<span class="acts"><button type="button" data-act="up" aria-label="Раньше по маршруту"${i ? '' : ' disabled'}>↑</button><button type="button" data-act="down" aria-label="Позже по маршруту"${i < route.length - 1 ? '' : ' disabled'}>↓</button><button type="button" data-act="rm" aria-label="Убрать из маршрута">×</button></span></li>`;
    };
    const n = route.reduce((a, id) => a + shown(byId[id]).length, 0);
    let h = `<section class="sec"><h2>Мой маршрут${route.length ? ` <small>${route.length} ${plural(route.length, 'город', 'города', 'городов')}, ${places(n)}${F.size ? ' по фильтру' : ''}</small>` : ''}</h2>` + (route.length
      ? `<ol class="way"><li class="end">${esc(S.name)}</li>${route.map(row).join('')}${round ? `<li class="leg">обратно ${legText(L[L.length - 1])}</li><li class="end">${esc(S.name)}</li>` : ''}</ol>`
      : '<p class="empty">Пока пусто. Добавь города из списка ниже или начни с готового набора.</p>') +
      (opt && opt.save >= 30 ? `<p class="hint">Если переставить города, выйдет на ${num(opt.save)} км короче. <button type="button" class="text" data-act="sort">Переставить</button></p>` : '') +
      (route.length ? '<p class="under"><button type="button" class="text" data-act="tour">Смотреть города на весь экран</button> · <button type="button" class="text" data-act="clear">Очистить маршрут</button></p>' : '') + '</section>';
    const rest = cities.filter(c => !route.includes(c.id)).map(c => ({ c, d: detour(c.k), n: shown(c).length }));
    const list = rest.filter(x => x.n).sort((a, b) => a.d.km - b.d.km), gone = rest.length - list.length;
    const add = x => {
      const c = x.c, d = x.d, how = !route.length ? `${exact ? '' : '≈ '}${num(KM[0][c.k])} км ${esc(fromS())}` : d.b == null ? `дальше <em>+${num(d.km)} км</em> · +${dur(d.min)}` : d.km < 12 ? '<em>по пути</em>' : `крюк <em>+${num(d.km)} км</em> · +${dur(d.min)}`;
      return `<li class="city" data-city="${c.id}"><button type="button" class="open"><span class="ring"></span><span><span class="name">${esc(c.name)}</span><span class="meta">${how} · ${F.size ? `${x.n} из ${c.nm} мест` : places(x.n)}</span><span class="sum">${esc(c.sum)}</span></span></button>` +
        `<span class="acts"><button type="button" data-act="add" aria-label="Добавить в маршрут: ${esc(c.name)}">+</button></span></li>`;
    };
    const group = (t, a) => a.length ? `<section class="sec"><h2>${t}</h2><ul class="more">${a.map(add).join('')}</ul></section>` : '';
    if (!route.length) h += group('С чего начать', list);
    else h += group('Почти по пути <small>крюк до 40 км</small>', list.filter(x => x.d.km <= 40)) + group('В стороне от маршрута', list.filter(x => x.d.km > 40));
    if (gone) h += `<p class="under">Городов без таких мест: ${gone}. <button type="button" class="text" data-act="nofilter">Сбросить фильтр</button></p>`;
    return h + `<details class="tips"><summary>Перед выездом</summary>${D.tips.map(t => `<p><b>${esc(t.title)}.</b> ${esc(t.text)}</p>`).join('')}</details>` +
      '<p class="fine credit">Километры и время считаются по дорогам между центральными точками городов и не учитывают остановки, пробки и заезды к местам в окрестностях. Время на осмотр и число дней грубые: это подсказка, а не расписание. Режим работы музеев, правила на границе и страховку перепроверь перед поездкой. Карта: участники OpenStreetMap. Расстояния и линия маршрута: OSRM. Фото: Wikimedia Commons.</p>';
  }
  function cityView(c) {
    const k = route.indexOf(c.id), L = legs(), vis = shown(c), ext = big ? more(c) : [], extAll = c.places.length - c.nm, hid = c.nm - vis.length + (big ? extAll - ext.length : 0);
    let ctx;
    if (k >= 0) ctx = `<div><dt>Откуда</dt><dd>${esc(k ? byId[route[k - 1]].name : S.name)} · ${legText(L[k])}</dd></div><div><dt>Дальше</dt><dd>${L[k + 1] ? `${esc(k < route.length - 1 ? byId[route[k + 1]].name : S.name)} · ${legText(L[k + 1])}` : 'конец маршрута'}</dd></div>`;
    else {
      const d = detour(c.k);
      ctx = !route.length ? `<div><dt>Заезд</dt><dd>${legText({ km: KM[0][c.k], min: MIN[0][c.k] })} ${esc(fromS())}</dd></div>`
        : d.b == null ? `<div><dt>Заезд</dt><dd>в конец маршрута: +${num(d.km)} км · +${dur(d.min)} после точки «${esc(nameOf(d.a))}»</dd></div>`
        : `<div><dt>Заезд</dt><dd>${d.km < 12 ? 'по пути' : `крюк +${num(d.km)} км · +${dur(d.min)}`}, на участке ${esc(nameOf(d.a))} → ${esc(nameOf(d.b))}</dd></div>`;
    }
    ctx += `<div><dt>Осмотр</dt><dd>${vis.length ? '≈ ' + hrs(hours(c)) + ', ' + places(vis.length) : 'нет мест по фильтру'}</dd></div>`;
    const nav = (id, t) => id ? `<button type="button" class="back" data-go="${id}">${t.replace('%', esc(byId[id].name))}</button>` : '';
    const item = p => `<li class="place" data-place="${c.places.indexOf(p)}"><h3><button type="button" class="pick">${esc(p.name)}</button></h3><p class="tags">${esc(p.tags.join(' · '))} · ≈ ${hrs(p.h)}</p>` +
      `<div class="photos" data-n="${esc(p.name)}" data-q="${esc(JSON.stringify(p.q))}"></div><p>${esc(p.text)}</p><p class="tip">${esc(p.tip)}</p>` +
      `<p class="links"><a href="https://yandex.ru/maps/?text=${encodeURIComponent(p.map)}" target="_blank" rel="noopener">Яндекс.Карты</a>${p.site ? `<a href="${esc(p.site)}" target="_blank" rel="noopener">Официальный сайт</a>` : ''}</p></li>`;
    // На весь экран: лента городов маршрута, фильтр по интересам и блок дополнительных мест
    const strip = big && route.length ? `<nav class="strip" aria-label="Города маршрута">${route.map((id, i) => `<button type="button" class="chip" data-go="${id}" aria-pressed="${id === c.id}">${i + 1}. ${esc(byId[id].name)}</button>`).join('')}</nav>` : '';
    const filt = big ? `<div class="bar"><span>Интересы</span><div class="chips">${P.tags.map(t => `<button type="button" class="chip" data-tag="${esc(t[0])}" aria-pressed="${F.has(t[0])}">${esc(t[1])}</button>`).join('')}</div></div>` : '';
    return `<div class="top"><div class="nav"><button type="button" class="back" data-go="">← К маршруту</button><button type="button" class="back" data-act="big">${big ? 'Свернуть' : 'На весь экран'}</button></div>${strip}<h2>${k >= 0 ? `<span class="num">${k + 1}</span>` : ''}${esc(c.name)}</h2><p class="sum">${esc(c.sum)}</p><dl class="ctx">${ctx}</dl>` +
      (k >= 0 ? '<button type="button" class="act rm" data-act="rm">Убрать из маршрута</button>' : '<button type="button" class="act" data-act="add">Добавить в маршрут</button>') + filt + '</div><ul class="places">' + vis.map(item).join('') + '</ul>' +
      (ext.length ? `<h2 class="also">Ещё в городе и рядом <small>${places(ext.length)} на выбор, в расчёт времени не входят</small></h2><ul class="places">${ext.map(item).join('')}</ul>` : '') +
      (!big && extAll ? `<p class="under">Ещё ${places(extAll)} в развёрнутом виде. <button type="button" class="text" data-act="big">Открыть на весь экран</button></p>` : '') +
      (hid ? `<p class="under">Скрыто фильтром: ${places(hid)}. <button type="button" class="text" data-act="nofilter">Показать все</button></p>` : '') +
      (k >= 0 ? `<nav class="next">${nav(route[k - 1], '← %')}${nav(route[k + 1], '% →')}</nav>` : '<p class="under">&nbsp;</p>');
  }
  function view(keep) {
    const c = byId[state.city], pan = $('panel'), y = pan.scrollTop;
    pan.classList.toggle('incity', !!c);
    document.querySelector('.app').classList.toggle('big', !!c && big);
    M.resize(); uiDirty = true; // ширина карты меняется вместе с режимом
    $('view').innerHTML = c ? cityView(c) : planView();
    document.querySelectorAll('.photos').forEach(b => io.observe(b));
    if (keep) pan.scrollTop = y;
    const on = document.querySelector('.strip [aria-pressed=true]'); // текущий город в ленте должен быть виден
    if (on) on.parentNode.scrollLeft += on.getBoundingClientRect().left - on.parentNode.getBoundingClientRect().left - 20;
    fresh = null;
    mark();
  }
  function mark() {
    const c = byId[state.city];
    if (c && state.place != null) { const p = c.places[state.place]; if (!shown(c).includes(p) && !(big && more(c).includes(p))) state.place = null; }
    pins.forEach(p => {
      p.el.hidden = !pass(p.p) || (!!p.p.extra && !(big && p.city === state.city));
      p.el.classList.toggle('cur', p.city === state.city);
      p.el.classList.toggle('dim', state.city ? p.city !== state.city : !route.includes(p.city));
      p.el.classList.toggle('on', p.city === state.city && p.i === state.place);
    });
    marks.forEach(b => {
      b.n = route.indexOf(b.city);
      b.t = null;
      b.el.classList.toggle('off', b.n < 0);
      b.el.classList.toggle('cur', b.city === state.city);
      b.el.hidden = b.n < 0 && !shown(byId[b.city]).length;
    });
    document.querySelectorAll('.place').forEach(e => e.classList.toggle('on', +e.dataset.place === state.place));
    history.replaceState(null, '', '#' + [(S === DEF ? '' : (S.id || S.at.join()) + '=') + (route.join('.') || '-') + (round ? '' : '~'), state.city && state.city + (big ? '+' : ''), state.place].filter(x => x != null).join('/'));
    M.draw();
  }
  function focus(now) {
    const c = byId[state.city], pad = Math.min(80, M.size()[0] / 6);
    if (!c) M.fit([S.at].concat((route.length ? route.map(id => byId[id]) : cities).map(x => x.at)), pad, 9, now);
    else if (state.place != null) { const a = c.places[state.place].at; M.fly(a[0], a[1], Math.max(M.st.z, 15), now); }
    else M.fit(c.places.filter(p => big || !p.extra).map(p => p.at).concat([c.at]), pad, 14, now);
  }
  function go(city, place, fromMap) {
    const same = city === state.city;
    state.city = city; state.place = place;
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
  // Любое изменение маршрута: сохранить, пересчитать итоги, перерисовать линию и список
  function change(next, fit, hold) {
    const top = () => { const e = hold && document.querySelector('.more'); return e ? e.getBoundingClientRect().top : null; }, y = top();
    route = valid(next);
    store.set('route', route.join('.'));
    drawRoute(); head(); view(true);
    const y2 = top();
    if (y != null && y2 != null) { if (phone.matches) scrollBy(0, y2 - y); else $('panel').scrollTop += y2 - y; } // список «что добавить» остаётся под курсором
    if (fit) focus();
  }
  function act(a, id) {
    const i = route.indexOf(id), r = route.slice();
    if (a === 'add' && i < 0) { r.splice(detour(byId[id].k).i, 0, id); fresh = id; change(r, !state.city, !state.city); }
    else if (a === 'rm' && i >= 0) { r.splice(i, 1); change(r, !state.city); }
    else if (a === 'up' && i > 0) { r.splice(i - 1, 0, r.splice(i, 1)[0]); fresh = id; change(r); }
    else if (a === 'down' && i >= 0 && i < r.length - 1) { r.splice(i + 1, 0, r.splice(i, 1)[0]); fresh = id; change(r); }
    else if (a === 'sort') change(better().ids, true);
    else if (a === 'clear') change([], true);
    else if (a === 'nofilter') { F.clear(); filter(); }
    else if (a === 'big') { setBig(!big); return; }
    else if (a === 'tour' && route.length) { big = true; store.set('big', '1'); go(route[0], null); return; }
    const el = id && document.querySelector(`[data-city="${id}"] [data-act="${a}"]`); // фокус остаётся на той же кнопке после перерисовки
    if (el && !el.disabled) el.focus({ preventScroll: true });
  }
  function filter() { store.set('f', [...F].join('|')); head(); view(true); }
  // Город на весь экран: панель во всю ширину, карта узкой колонкой, видны дополнительные места
  function setBig(v) {
    big = v; store.set('big', v ? '1' : '');
    view(); $('panel').scrollTop = 0; focus();
    const el = document.querySelector('.top [data-act=big]');
    if (el) el.focus({ preventScroll: true });
  }

  /* ---------- События и запуск ---------- */
  $('tabs').onclick = e => {
    const b = e.target.closest('[data-preset]');
    if (!b) return;
    const was = state.city;
    state.city = state.place = null;
    change(presetRoute(P.presets.find(x => x.id === b.dataset.preset)), true);
    if (was) $('panel').scrollTop = 0;
  };
  $('mode').onclick = e => {
    const b = e.target.closest('[data-mode]');
    if (!b || (b.dataset.mode === 'round') === round) return;
    round = b.dataset.mode === 'round';
    store.set('mode', round ? 'round' : 'one');
    drawRoute(true); head(); view(true);
    const el = $('mode').querySelector('[aria-pressed=true]');
    if (el) el.focus({ preventScroll: true });
  };
  // Смена старта: город из списка, поиск по названию или точка на карте
  let picking = false, found = [];
  function pick(on) {
    picking = on;
    $('map').classList.toggle('picking', on);
    $('pickbar').hidden = !on;
    if (!on && $('start').value === 'pick') $('start').value = S.id || 'custom';
  }
  $('start').onchange = e => {
    const v = e.target.value, known = STARTS.find(x => x.id === v);
    pick(v === 'pick');
    $('find').hidden = v !== 'find'; $('found').innerHTML = '';
    if (known) setStart(known);
    else if (v === 'find') $('q').focus();
    else if (v === 'custom') $('start').value = 'custom';
  };
  $('map').addEventListener('click', e => {
    if (!picking || M.dragged()) return;
    const r = $('map').getBoundingClientRect(), ll = M.unproj(e.clientX - r.left, e.clientY - r.top);
    pick(false);
    setStart({ id: null, name: 'Своя точка', at: [+ll[0].toFixed(4), +ll[1].toFixed(4)] });
    nameStart();
  });
  $('pickbar').onclick = e => { if (e.target.closest('button')) pick(false); };
  addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (picking) pick(false); else if (big && state.city) setBig(false); });
  $('find').onsubmit = e => {
    e.preventDefault();
    const q = $('q').value.trim(), box = $('found');
    if (!q) return;
    box.innerHTML = '<li class="fine">Ищу…</li>';
    fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&accept-language=ru&q=' + encodeURIComponent(q)).then(r => r.json()).then(a => {
      found = (Array.isArray(a) ? a : []).filter(x => isFinite(+x.lat) && isFinite(+x.lon) && Math.abs(+x.lat) < 85)
        .map(x => ({ name: clean(x.name || String(x.display_name || '').split(',')[0]), more: String(x.display_name || '').split(',').slice(1, 4).join(',').trim(), at: [+(+x.lat).toFixed(4), +(+x.lon).toFixed(4)] })).filter(x => x.name);
      box.innerHTML = found.length ? found.map((x, i) => `<li><button type="button" class="hit" data-hit="${i}"><b>${esc(x.name)}</b> <span>${esc(x.more)}</span></button></li>`).join('')
        : '<li class="fine">Ничего не нашлось. Попробуй другое название или укажи точку на карте.</li>';
    }).catch(() => { box.innerHTML = '<li class="fine">Поиск сейчас недоступен. Выбери «Указать на карте».</li>'; });
  };
  $('found').onclick = e => {
    const b = e.target.closest('[data-hit]'), x = b && found[+b.dataset.hit];
    if (!x) return;
    $('find').hidden = true; $('found').innerHTML = ''; $('q').value = '';
    setStart(STARTS.find(k => k.name.toLowerCase() === x.name.toLowerCase() && hav(k.at, x.at) < 25) || { id: null, name: x.name, at: x.at });
  };
  $('zstyle').onclick = () => useStyle((si + 1) % STYLES.length, true);
  $('filt').onclick = e => {
    const b = e.target.closest('[data-tag]');
    if (!b) return;
    if (F.has(b.dataset.tag)) F.delete(b.dataset.tag); else F.add(b.dataset.tag);
    filter();
  };
  $('view').onclick = e => {
    if (e.target.closest('a')) return;
    const a = e.target.closest('[data-act]'), row = e.target.closest('[data-city]'), g = e.target.closest('[data-go]'), p = e.target.closest('[data-place]'), tg = e.target.closest('[data-tag]');
    if (tg) { // фильтр внутри развёрнутого города
      const t = tg.dataset.tag;
      if (F.has(t)) F.delete(t); else F.add(t);
      filter();
      const el = [...$('view').querySelectorAll('[data-tag]')].find(x => x.dataset.tag === t);
      if (el) el.focus({ preventScroll: true });
    } else if (a) act(a.dataset.act, row ? row.dataset.city : state.city);
    else if (g) go(g.dataset.go || null, null);
    else if (row && e.target.closest('.open')) go(row.dataset.city, null);
    else if (p) go(state.city, +p.dataset.place);
  };
  const glow = e => { const r = e.type === 'mouseover' && e.target.closest('[data-city]'); marks.forEach(x => x.el.classList.toggle('hl', !!r && x.city === r.dataset.city)); };
  $('view').onmouseover = glow; $('view').onmouseleave = glow;
  $('zin').onclick = () => M.zoom(1);
  $('zout').onclick = () => M.zoom(-1);
  $('zfit').onclick = $('sumbar').onclick = () => go(null, null);

  try { const c = JSON.parse(store.get('mx')); mats[c[0]] = [c[1], c[2]]; } catch (e) {}
  try { Object.keys(localStorage).forEach(k => { if (/^mbt\.m\d+$/.test(k)) localStorage.removeItem(k); }); } catch (e) {} // кэш прошлой версии
  matrix();
  const h = H0.slice();
  h[0] = hs[1];
  if (h[0]) { round = !h[0].endsWith('~'); h[0] = h[0].replace(/~$/, ''); } // «~» в адресе: считать в одну сторону
  const pre = P.presets.find(x => x.id === h[0]), saved = store.get('route');
  if (pre) route = presetRoute(pre);
  else if (h[0] === '-') route = [];
  else if (h[0] && valid(h[0].split('.')).length) route = valid(h[0].split('.'));
  else if (saved != null) route = valid(saved.split('.'));
  else route = presetRoute(P.presets[1]);
  const hc = (h[1] || '').replace(/\+$/, ''); // «+» после города в адресе: открыть на весь экран
  if (byId[hc]) { state.city = hc; big = /\+$/.test(h[1]); if (h[2] && byId[hc].places[+h[2]]) state.place = +h[2]; }
  M.setStyle({ url: SRC[0] });
  useStyle(si);
  drawRoute(true); head(); view(); focus(true);
  if (!S.id && S.name === 'Своя точка') nameStart();
  window.trip = { state, cities, KM, MIN, get route() { return route; }, get exact() { return exact; }, get round() { return round; }, get big() { return big; }, get start() { return S; } };
})();
