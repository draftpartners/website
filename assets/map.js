(() => {
  const root = document.querySelector('[data-map-root]');
  if (!root) return;
  const canvas = root.querySelector('[data-map-canvas]');
  const ctx = canvas.getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DE = document.documentElement.lang === 'de';
  const T = (en, de) => (DE ? de : en);
  // Country names in the data are English; map them to German through the browser's region names.
  const country = (() => {
    if (!DE) return (c) => c;
    const en = new Intl.DisplayNames('en', { type: 'region' }), de = new Intl.DisplayNames('de', { type: 'region' });
    const m = {};
    for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) { const c = String.fromCharCode(a, b); const n = en.of(c); if (n && n !== c) m[n] = de.of(c); }
    return (c) => m[c] || c;
  })();

  /* ---------- Projection: Mercator, world units are degrees (x = lon, y = -mercator(lat), y grows downward) ---------- */
  const LAT_LIMIT = 80;
  const merc = (lat) => (Math.log(Math.tan(Math.PI / 4 + (Math.max(-LAT_LIMIT, Math.min(LAT_LIMIT, lat)) * Math.PI) / 360)) * 180) / Math.PI;
  const unmerc = (m) => ((2 * Math.atan(Math.exp((m * Math.PI) / 180)) - Math.PI / 2) * 180) / Math.PI;
  const wx = (lon) => lon;
  const wy = (lat) => -merc(lat);
  const Y_MAX = merc(LAT_LIMIT);
  const WORLD_W = 360, WORLD_H = 2 * Y_MAX;

  const HQ = { n: 'Bad Gams', lon: 15.2233, lat: 46.87, kind: 'hq', t: T('Draft Partners GmbH. Home of the company, in the municipality of Deutschlandsberg.', 'Draft Partners GmbH. Sitz des Unternehmens, in der Gemeinde Deutschlandsberg.') };
  const STATES = [
    { n: 'Graz', lon: 15.4395, lat: 47.0707, t: T('Capital of Styria.', 'Hauptstadt der Steiermark.') },
    { n: 'Linz', lon: 14.2858, lat: 48.3069, t: T('Capital of Upper Austria.', 'Hauptstadt von Oberösterreich.') },
    { n: 'Salzburg', lon: 13.055, lat: 47.8095, t: T('Capital of Salzburg.', 'Hauptstadt von Salzburg.') },
    { n: 'Innsbruck', lon: 11.4041, lat: 47.2692, t: T('Capital of Tyrol.', 'Hauptstadt von Tirol.') },
    { n: 'Klagenfurt', lon: 14.305, lat: 46.6247, t: T('Capital of Carinthia.', 'Hauptstadt von Kärnten.') },
    { n: 'Bregenz', lon: 9.7471, lat: 47.5031, t: T('Capital of Vorarlberg.', 'Hauptstadt von Vorarlberg.') },
    { n: 'St. Pölten', lon: 15.6256, lat: 48.2047, t: T('Capital of Lower Austria.', 'Hauptstadt von Niederösterreich.') },
    { n: 'Eisenstadt', lon: 16.5233, lat: 47.8457, t: T('Capital of Burgenland.', 'Hauptstadt des Burgenlandes.') },
  ].map((p) => ({ ...p, kind: 'state' }));
  const VIENNA = { n: T('Vienna', 'Wien'), lon: 16.373, lat: 48.208, kind: 'capital', t: T('Capital of Austria and of the state of Vienna.', 'Hauptstadt von Österreich und des Bundeslandes Wien.') };
  [HQ, VIENNA].forEach((p) => { p.x = wx(p.lon); p.y = wy(p.lat); });

  let places = [];           // sorted by label priority
  let countries = null, austria = null, rings = [];
  let contours = [], graticules = [];
  const LEVELS = [-12, -6, -3, -1.5, 1.5, 3, 6, 12, 20];

  /* ---------- Build geometry from real coastlines and borders ---------- */
  const buildGeometry = () => {
    const W_ = window.WORLD;
    const CELL = 1;
    const GWc = Math.round(WORLD_W / CELL), GHc = Math.ceil(WORLD_H / CELL);
    const px = (lon) => (lon + 180) / CELL;
    const py = (lat) => (Y_MAX - merc(lat)) / CELL;

    countries = new Path2D();
    austria = new Path2D();
    const mask = document.createElement('canvas');
    mask.width = GWc; mask.height = GHc;
    const mctx = mask.getContext('2d', { willReadFrequently: true });
    mctx.fillStyle = '#fff';
    W_.c.forEach(([iso, , rs]) => {
      rs.forEach((r) => {
        const p = new Path2D(), m = new Path2D();
        r.forEach(([lo, la], i) => { (i ? p.lineTo(wx(lo), wy(la)) : p.moveTo(wx(lo), wy(la))); (i ? m.lineTo(px(lo), py(la)) : m.moveTo(px(lo), py(la))); });
        p.closePath(); m.closePath();
        countries.addPath(p);
        if (iso === 'AUT') austria.addPath(p);
        mctx.fill(m);
      });
    });
    const img = mctx.getImageData(0, 0, GWc, GHc).data;
    const land = new Uint8Array(GWc * GHc);
    for (let i = 0; i < land.length; i++) land[i] = img[i * 4 + 3] > 127 ? 1 : 0;

    // chamfer 3-4 distance to the nearest cell of the given kind (1 = land, 0 = sea)
    const INF = 1e9;
    const chamfer = (target) => {
      const d = new Float32Array(GWc * GHc);
      for (let i = 0; i < d.length; i++) d[i] = land[i] === target ? 0 : INF;
      for (let y = 0; y < GHc; y++) for (let x = 0; x < GWc; x++) {
        const i = y * GWc + x; let v = d[i];
        if (x > 0) v = Math.min(v, d[i - 1] + 3);
        if (y > 0) { v = Math.min(v, d[i - GWc] + 3); if (x > 0) v = Math.min(v, d[i - GWc - 1] + 4); if (x < GWc - 1) v = Math.min(v, d[i - GWc + 1] + 4); }
        d[i] = v;
      }
      for (let y = GHc - 1; y >= 0; y--) for (let x = GWc - 1; x >= 0; x--) {
        const i = y * GWc + x; let v = d[i];
        if (x < GWc - 1) v = Math.min(v, d[i + 1] + 3);
        if (y < GHc - 1) { v = Math.min(v, d[i + GWc] + 3); if (x < GWc - 1) v = Math.min(v, d[i + GWc + 1] + 4); if (x > 0) v = Math.min(v, d[i + GWc - 1] + 4); }
        d[i] = v;
      }
      return d;
    };
    const toSea = chamfer(0), toLand = chamfer(1);
    const f = new Float32Array(GWc * GHc);
    for (let i = 0; i < f.length; i++) f[i] = land[i] ? -Math.min(toSea[i], 300) / 3 : Math.min(toLand[i], 300) / 3;

    const ox = (x) => (x + 0.5) * CELL - 180, oy = (y) => (y + 0.5) * CELL - Y_MAX;
    contours = LEVELS.map((level) => {
      const p = new Path2D();
      for (let y = 0; y < GHc - 1; y++) {
        for (let x = 0; x < GWc - 1; x++) {
          const i = y * GWc + x;
          const v0 = f[i], v1 = f[i + 1], v2 = f[i + GWc + 1], v3 = f[i + GWc];
          const mn = Math.min(v0, v1, v2, v3), mx = Math.max(v0, v1, v2, v3);
          if (mn > level || mx <= level) continue;
          const code = (v0 > level ? 1 : 0) | (v1 > level ? 2 : 0) | (v2 > level ? 4 : 0) | (v3 > level ? 8 : 0);
          const tX = x + (level - v0) / (v1 - v0), rY = y + (level - v1) / (v2 - v1), bX = x + (level - v3) / (v2 - v3), lY = y + (level - v0) / (v3 - v0);
          const seg = (ax, ay, bx, by) => { p.moveTo(ox(ax), oy(ay)); p.lineTo(ox(bx), oy(by)); };
          switch (code) {
            case 1: case 14: seg(x, lY, tX, y); break;
            case 2: case 13: seg(tX, y, x + 1, rY); break;
            case 3: case 12: seg(x, lY, x + 1, rY); break;
            case 4: case 11: seg(x + 1, rY, bX, y + 1); break;
            case 5: seg(x, lY, tX, y); seg(x + 1, rY, bX, y + 1); break;
            case 6: case 9: seg(tX, y, bX, y + 1); break;
            case 7: case 8: seg(x, lY, bX, y + 1); break;
            case 10: seg(tX, y, x + 1, rY); seg(x, lY, bX, y + 1); break;
          }
        }
      }
      return p;
    });

    graticules = [15, 5, 1].map((step) => {
      const p = new Path2D();
      for (let lo = -180; lo <= 180; lo += step) { p.moveTo(lo, -Y_MAX); p.lineTo(lo, Y_MAX); }
      for (let la = -80; la <= 80; la += step) { p.moveTo(-180, wy(la)); p.lineTo(180, wy(la)); }
      return p;
    });

    places = [HQ, VIENNA, ...W_.k.map(([n, c, lat, lon]) => ({ n, lat, lon, kind: 'capital', t: T(`Capital of ${c}.`, `Hauptstadt von ${country(c)}.`) })), ...STATES]
      .map((p) => ({ ...p, x: wx(p.lon), y: wy(p.lat) }));
  };

  /* ---------- Camera ---------- */
  let W = 0, H = 0, dpr = 1, dirty = true, ready = false;
  const cam = { cx: 10, cy: wy(35), s: 4 };
  let sMin = 1, sMax = 1000, sHome = 100;
  const HOME = { cx: 13.2, cy: wy(47.7) };
  const coordsEl = root.querySelector('[data-map-coords]');
  const pulse = root.querySelector('[data-map-pulse]');
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  const clampCam = () => {
    const hw = W / 2 / cam.s, hh = H / 2 / cam.s;
    cam.cx = WORLD_W < 2 * hw ? 0 : Math.min(Math.max(cam.cx, -180 + hw), 180 - hw);
    cam.cy = WORLD_H < 2 * hh ? 0 : Math.min(Math.max(cam.cy, -Y_MAX + hh), Y_MAX - hh);
  };
  const resize = () => {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    sMin = Math.max(W / WORLD_W, H / WORLD_H);
    sHome = Math.max(sMin * 4, (0.7 * Math.min(W, H * 1.8)) / 10);
    sMax = sHome * 14;
    cam.s = Math.min(Math.max(cam.s, sMin), sMax);
    clampCam();
    dirty = true;
  };
  const toScreen = (x, y) => [W / 2 + (x - cam.cx) * cam.s, H / 2 + (y - cam.cy) * cam.s];
  const updateCoords = () => {
    if (!coordsEl) return;
    const lat = unmerc(-cam.cy), lon = cam.cx;
    coordsEl.textContent = `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'}  ${Math.abs(lon).toFixed(2)}° ${lon >= 0 ? 'E' : 'W'}`;
  };

  /* ---------- Drawing ---------- */
  const draw = () => {
    const s = cam.s;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.translate(W / 2 - cam.cx * s, H / 2 - cam.cy * s);
    ctx.scale(s, s);
    const px = 1 / s;

    const g = s > sHome * 1.5 ? graticules[2] : s > sHome * 0.35 ? graticules[1] : graticules[0];
    ctx.lineWidth = 0.7 * px;
    ctx.strokeStyle = 'rgba(166, 174, 166, 0.14)';
    ctx.stroke(g);

    contours.forEach((p, i) => {
      if (s > sHome * 2.5) return;
      const inland = LEVELS[i] < 0;
      ctx.lineWidth = (i % 3 === 0 ? 1.5 : 1) * px;
      ctx.strokeStyle = inland ? 'rgba(198, 241, 157, 0.12)' : 'rgba(198, 241, 157, 0.2)';
      ctx.stroke(p);
    });

    ctx.lineJoin = 'round';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
    ctx.fill(countries);
    ctx.lineWidth = 1.1 * px;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.stroke(countries);

    ctx.fillStyle = 'rgba(198, 241, 157, 0.1)';
    ctx.fill(austria);
    ctx.lineWidth = 2.2 * px;
    ctx.strokeStyle = '#c6f19d';
    ctx.stroke(austria);

    if (s > sHome * 0.5) {
      ctx.setLineDash([6 * px, 6 * px]);
      ctx.lineWidth = 1 * px;
      ctx.strokeStyle = 'rgba(229, 72, 77, 0.55)';
      ctx.beginPath(); ctx.moveTo(HQ.x, HQ.y); ctx.lineTo(VIENNA.x, VIENNA.y); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    ctx.font = '500 12px "Clash Grotesk", system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    const showStates = s > sHome * 0.8;
    const [hx, hy] = toScreen(HQ.x, HQ.y);
    if (pulse) {
      pulse.hidden = hx < -20 || hx > W + 20 || hy < -20 || hy > H + 20;
      pulse.style.transform = `translate(${hx.toFixed(1)}px, ${hy.toFixed(1)}px)`;
    }
    const vis = [];
    places.forEach((p) => {
      if (p.kind === 'state' && !showStates) return;
      const [x, y] = toScreen(p.x, p.y);
      if (x < -80 || x > W + 80 || y < -30 || y > H + 30) return;
      vis.push({ p, x, y });
    });
    vis.forEach(({ p, x, y }) => {
      if (p.kind === 'hq') {
        ctx.fillStyle = '#e5484d'; ctx.fillRect(x - 5, y - 5, 10, 10);
      } else if (p.kind === 'capital') {
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.stroke();
      } else {
        ctx.fillStyle = '#fff'; ctx.fillRect(x - 3, y - 3, 6, 6);
      }
    });
    const placed = [];
    const hit = (r) => placed.some((q) => r.x < q.x + q.w && r.x + r.w > q.x && r.y < q.y + q.h && r.y + r.h > q.y);
    vis.forEach(({ p, x, y }) => {
      const label = p.kind === 'hq' ? `${p.n} · HQ` : p.n;
      const w = ctx.measureText(label).width, off = p.kind === 'hq' ? 20 : 9;
      const rect = { x: x + off - 3, y: y - 9, w: w + 6, h: 18 };
      if (hit(rect)) return;
      if (placed.length >= 70) return;
      placed.push(rect);
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(15, 31, 16, 0.92)';
      ctx.strokeText(label, x + off, y);
      ctx.fillStyle = p.kind === 'state' ? 'rgba(255,255,255,0.82)' : '#fff';
      ctx.fillText(label, x + off, y);
    });
    updateCoords();
    dirty = false;
  };
  const loop = () => { if (dirty && ready) draw(); requestAnimationFrame(loop); };

  /* ---------- Camera moves ---------- */
  const zoomAt = (factor, sx, sy) => {
    const ns = Math.min(Math.max(cam.s * factor, sMin), sMax);
    const gx = cam.cx + (sx - W / 2) / cam.s, gy = cam.cy + (sy - H / 2) / cam.s;
    cam.s = ns; cam.cx = gx - (sx - W / 2) / ns; cam.cy = gy - (sy - H / 2) / ns;
    clampCam(); dirty = true;
  };
  let anim = 0;
  const flyTo = (cx, cy, s, dur = 900) => {
    cancelAnimationFrame(anim);
    const from = { ...cam }, t1 = performance.now(), d = reduced ? 0 : dur;
    const step = (now) => {
      const t = d ? Math.min(1, (now - t1) / d) : 1, e = ease(t);
      cam.s = from.s * Math.pow(s / from.s, e);
      cam.cx = from.cx + (cx - from.cx) * e; cam.cy = from.cy + (cy - from.cy) * e;
      clampCam(); dirty = true;
      if (t < 1) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  };

  /* ---------- Interaction ---------- */
  const card = root.querySelector('[data-map-card]');
  const showCard = (p) => {
    if (!p) { card.hidden = true; return; }
    card.querySelector('[data-card-title]').textContent = p.kind === 'hq' ? `${p.n} · HQ` : p.n;
    card.querySelector('[data-card-text]').textContent = p.t;
    card.hidden = false;
  };
  const pointers = new Map();
  let moved = 0, pinch = 0;
  const local = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

  canvas.addEventListener('pointerdown', (e) => {
    if (!ready) return;
    cancelAnimationFrame(anim);
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = 0;
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); }
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    if (pointers.size === 1) { cam.cx -= dx / cam.s; cam.cy -= dy / cam.s; clampCam(); dirty = true; }
    else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const r = canvas.getBoundingClientRect();
      if (pinch) zoomAt(d / pinch, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      pinch = d;
    }
  });
  const release = (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId); pinch = 0;
    if (pointers.size === 0 && moved < 6 && e.type === 'pointerup') {
      const [mx, my] = local(e);
      let best = 24, found = null;
      places.forEach((p) => {
        if (p.kind === 'state' && cam.s <= sHome * 0.8) return;
        const [x, y] = toScreen(p.x, p.y), d = Math.hypot(x - mx, y - my);
        if (d < best) { best = d; found = p; }
      });
      showCard(found);
      if (found) flyTo(found.x, found.y, Math.max(cam.s, sHome * 0.9));
    }
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('dblclick', (e) => { const [mx, my] = local(e); zoomAt(2, mx, my); });
  canvas.addEventListener('wheel', (e) => {
    if (!root.classList.contains('is-active') && !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    const [mx, my] = local(e);
    zoomAt(Math.exp(-e.deltaY * 0.0016), mx, my);
  }, { passive: false });

  const toggle = root.querySelector('[data-map-toggle]');
  toggle.addEventListener('click', () => {
    const on = root.classList.toggle('is-active');
    toggle.textContent = on ? T('Done', 'Fertig') : T('Explore', 'Entdecken');
    toggle.setAttribute('aria-pressed', String(on));
  });
  root.querySelector('[data-map-zin]').addEventListener('click', () => zoomAt(1.6, W / 2, H / 2));
  root.querySelector('[data-map-zout]').addEventListener('click', () => zoomAt(1 / 1.6, W / 2, H / 2));
  root.querySelector('[data-map-home]').addEventListener('click', () => flyTo(HOME.cx, HOME.cy, sHome));
  root.querySelector('[data-map-world]').addEventListener('click', () => flyTo(0, 0, sMin, 1400));
  card.querySelector('[data-card-close]').addEventListener('click', () => showCard(null));
  canvas.addEventListener('keydown', (e) => {
    const step = 60 / cam.s;
    if (e.key === 'ArrowLeft') cam.cx -= step; else if (e.key === 'ArrowRight') cam.cx += step;
    else if (e.key === 'ArrowUp') cam.cy -= step; else if (e.key === 'ArrowDown') cam.cy += step;
    else if (e.key === '+' || e.key === '=') zoomAt(1.4, W / 2, H / 2); else if (e.key === '-') zoomAt(1 / 1.4, W / 2, H / 2);
    else return;
    clampCam(); dirty = true; e.preventDefault();
  });

  /* ---------- Start: load data lazily, then fly from the whole earth to Austria ---------- */
  const loadWorld = () => new Promise((resolve, reject) => {
    if (window.WORLD) return resolve();
    const s = document.createElement('script');
    s.src = '/assets/world.js';
    s.onload = resolve; s.onerror = reject;
    document.head.append(s);
  });
  let started = false, flown = false, visibleEnough = false;
  const maybeFly = () => {
    if (ready && visibleEnough && !flown) { flown = true; flyTo(HOME.cx, HOME.cy, sHome, 4200); }
  };
  const init = async () => {
    if (started) return;
    started = true;
    try { await loadWorld(); } catch { return; }
    buildGeometry();
    resize();
    cam.cx = 0; cam.cy = 0; cam.s = sMin;
    clampCam();
    ready = true; dirty = true;
    requestAnimationFrame(loop);
    new ResizeObserver(resize).observe(canvas);
    maybeFly();
  };
  new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      init();
      if (e.intersectionRatio > 0.35) { visibleEnough = true; maybeFly(); }
    });
  }, { rootMargin: '600px 0px', threshold: [0, 0.35] }).observe(root);
})();
