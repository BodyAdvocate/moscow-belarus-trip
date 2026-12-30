(function () {
  var D = window.ROUTE;
  var ids = D.variants.map(function (v) { return v.id; });
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
  };
  var plural = function (n, one, few, many) {
    var a = n % 10, b = n % 100;
    if (a === 1 && b !== 11) return one;
    if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return few;
    return many;
  };
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var current = ids.indexOf(location.hash.slice(1));
  if (current < 0) current = 1;
  var shownKm = D.variants[current].km;
  var closed = {};

  // Плавная линия через точки (сплайн Катмулла-Рома)
  function path(names) {
    var p = names.map(function (n) { return D.points[n]; });
    var r = function (n) { return Math.round(n * 10) / 10; };
    var d = "M" + p[0][0] + "," + p[0][1];
    for (var i = 0; i < p.length - 1; i++) {
      var a = p[i - 1] || p[i], b = p[i], c = p[i + 1], e = p[i + 2] || c;
      d += "C" + r(b[0] + (c[0] - a[0]) / 6) + "," + r(b[1] + (c[1] - a[1]) / 6) + " " +
        r(c[0] - (e[0] - b[0]) / 6) + "," + r(c[1] - (e[1] - b[1]) / 6) + " " + c[0] + "," + c[1];
    }
    return d;
  }

  var slots = [];
  ids.forEach(function (id) {
    [D.routes[id].main].concat(D.routes[id].spurs).forEach(function (seg) {
      var d = path(seg);
      if (slots.indexOf(d) < 0) slots.push(d);
    });
  });
  var land = "M" + D.border.map(function (b) { return b.join(","); }).join("L") + "Z";

  function drawMap(v, active) {
    var route = D.routes[v.id];
    var main = path(route.main);
    var segs = [main].concat(route.spurs.map(path));
    var h = '<path class="land" d="' + land + '"/>' +
      '<text class="country" x="430" y="392">БЕЛАРУСЬ</text><text class="country" x="690" y="232">РОССИЯ</text>' +
      '<g class="roads">';
    slots.forEach(function (d) { h += '<path class="slot-hi" d="' + d + '" transform="translate(0 1.4)"/>'; });
    slots.forEach(function (d) { h += '<path class="slot" d="' + d + '"/>'; });
    route.back.forEach(function (seg) { h += '<path class="back" d="' + path(seg) + '"/>'; });
    ["route-glow", "route"].forEach(function (cls) {
      segs.forEach(function (d, i) {
        h += '<path class="' + cls + " draw" + (i ? " spur" : "") + '" pathLength="1" d="' + d + '"/>';
      });
    });
    h += "</g>";
    D.nodes.forEach(function (n) {
      var pt = D.points[n.pt], on = !n.stop || active[n.stop], off = on ? "" : " off";
      h += '<circle class="node' + off + '" cx="' + pt[0] + '" cy="' + pt[1] + '" r="' + (on ? 6.5 : 3.5) + '"/>';
      if (n.label) {
        h += '<text class="label' + off + '" x="' + (pt[0] + n.l[0]) + '" y="' + (pt[1] + n.l[1]) +
          '" text-anchor="' + n.l[2] + '">' + esc(n.label) + "</text>";
      }
    });
    if (!reduced) {
      h += '<circle class="car" r="3.2"><animateMotion dur="46s" repeatCount="indefinite" path="' + main + '"/></circle>';
    }
    var map = $("map");
    map.setAttribute("aria-label", "Схема маршрута: " + v.name.toLowerCase() + " вариант, " + v.days);
    map.innerHTML = h;
  }

  function drawStops(v, stops) {
    var h = '<li><span class="dot solid"></span><p class="name">Москва</p><p class="meta">Старт по Минскому шоссе, трасса М1</p></li>';
    stops.forEach(function (s, i) {
      h += '<li style="animation-delay:' + i * 40 + 'ms"><span class="dot"></span><p class="meta">' + esc(s.leg[v.id] || s.leg.default) + "</p>" +
        '<details data-id="' + s.id + '"' + (closed[s.id] ? "" : " open") + "><summary><h2>" + esc(s.name) +
        '</h2><span class="chev groove"></span><p class="sum">' + esc(s.summary) + '</p></summary><ul class="places">';
      s.places.forEach(function (p) {
        h += "<li><div><h3>" + esc(p.name) + '</h3><p class="tags">' + esc(p.tags.join(" · ")) + "</p></div><div><p>" + esc(p.text) +
          '</p><p class="tip">' + esc(p.tip) + '</p><p class="links"><a href="https://yandex.ru/maps/?text=' +
          encodeURIComponent(p.map) + '" target="_blank" rel="noopener">Карта</a>' +
          (p.site ? '<a href="' + esc(p.site) + '" target="_blank" rel="noopener">Сайт</a>' : "") + "</p></div></li>";
      });
      h += "</ul></details></li>";
    });
    h += '<li><span class="dot solid end"></span><p class="meta">' + esc(v.back.leg) +
      '</p><p class="name">Обратно в Москву</p><p class="sum">' + esc(v.back.text) + "</p></li>";
    $("stops").innerHTML = h;
  }

  function rollKm(to) {
    var from = shownKm, start = null;
    var show = function (n) { $("km").textContent = (Math.round(n / 10) * 10).toLocaleString("ru-RU"); };
    if (reduced || from === to) { shownKm = to; show(to); return; }
    var step = function (t) {
      if (start === null) start = t;
      var k = Math.min(1, (t - start) / 800);
      shownKm = from + (to - from) * (1 - Math.pow(1 - k, 3));
      show(shownKm);
      if (k < 1 && D.variants[current].km === to) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function render() {
    var v = D.variants[current];
    var stops = D.stops.filter(function (s) { return s.in.indexOf(v.id) >= 0; });
    var active = {};
    stops.forEach(function (s) { active[s.id] = true; });
    var places = stops.reduce(function (n, s) { return n + s.places.length; }, 0);
    var pct = ((current + 1) / ids.length) * 100;
    $("fill").style.width = pct + "%";
    $("glow").style.left = pct + "%";
    Array.prototype.forEach.call($("options").children, function (b, i) {
      b.className = i <= current ? "on" : "";
      b.setAttribute("aria-checked", i === current);
      b.tabIndex = i === current ? 0 : -1;
    });
    rollKm(v.km);
    $("days").textContent = v.days.split(" ")[0];
    $("days-label").textContent = v.days.split(" ")[1] + " в пути";
    $("count").textContent = places;
    $("count-label").textContent = plural(places, "место", "места", "мест") + ", " + stops.length + " " +
      plural(stops.length, "остановка", "остановки", "остановок");
    $("line").textContent = v.line;
    drawMap(v, active);
    drawStops(v, stops);
  }

  function select(i) {
    i = Math.min(ids.length - 1, Math.max(0, i));
    if (i === current) return;
    current = i;
    history.replaceState(null, "", "#" + ids[i]);
    render();
  }

  $("options").innerHTML = D.variants.map(function (v) {
    return '<button type="button" role="radio" aria-label="' + esc(v.name + ", " + v.days) + '"><b>' + esc(v.name) + "</b><span>" + esc(v.days) + "</span></button>";
  }).join("");
  $("tips").innerHTML = D.tips.map(function (t) {
    return "<div><dt>" + esc(t.title) + "</dt><dd>" + esc(t.text) + "</dd></div>";
  }).join("");

  var picker = $("picker"), held = false;
  var pick = function (e) {
    var box = picker.getBoundingClientRect();
    select(Math.floor(((e.clientX - box.left) / box.width) * ids.length));
  };
  picker.addEventListener("pointerdown", function (e) { held = true; pick(e); });
  window.addEventListener("pointermove", function (e) { if (held) pick(e); });
  window.addEventListener("pointerup", function () { held = false; });
  window.addEventListener("pointercancel", function () { held = false; });
  picker.addEventListener("keydown", function (e) {
    var step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    select(current + step);
    $("options").children[current].focus();
  });
  $("stops").addEventListener("toggle", function (e) {
    if (e.target.dataset && e.target.dataset.id) closed[e.target.dataset.id] = !e.target.open;
  }, true);
  window.addEventListener("hashchange", function () {
    var i = ids.indexOf(location.hash.slice(1));
    if (i >= 0 && i !== current) { current = i; render(); }
  });

  render();
})();
