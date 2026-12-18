/* Lecture d'une capture du « Bilan du run » d'Aléa (La Table) : tuiles « icône + valeur » et l'en-tête
   « Puissance N · P paliers · C cartes · S sorts ». Sans bibliothèque : composantes connexes sur le texte blanc,
   gabarits des chiffres (police Lexend du jeu) et empreintes 12 × 12 des icônes (BILAN_DATA, fichier généré).
   Entrée : { width, height, data } (RGBA, comme un ImageData). */
(function (root) {
  'use strict';
  var GW = 10, GH = 14, IW = 12;

  /* ---------- pixels : « blancheur » (plus petite composante) et masque du texte blanc ---------- */
  function prep(img) {
    var W = img.width, H = img.height, d = img.data, n = W * H, w = new Uint8Array(n), m = new Uint8Array(n);
    for (var i = 0, p = 0; i < n; i++, p += 4) {
      var r = d[p], g = d[p + 1], b = d[p + 2];
      var mn = r < g ? (r < b ? r : b) : (g < b ? g : b), mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
      w[i] = mn;
      if (mn > 130 && mx - mn < 70) m[i] = 1;
    }
    return { W: W, H: H, d: d, w: w, m: m };
  }

  /* ---------- composantes connexes (8 voisins) ---------- */
  function comps(P) {
    var W = P.W, H = P.H, m = P.m, lab = new Int32Array(W * H), st = new Int32Array(W * H), out = [], n = 0;
    for (var i = 0; i < W * H; i++) {
      if (!m[i] || lab[i]) continue;
      n++; var sp = 0; st[sp++] = i; lab[i] = n;
      var x0 = W, x1 = -1, y0 = H, y1 = -1, c = 0;
      while (sp) {
        var j = st[--sp], x = j % W, y = (j - x) / W; c++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (var dy = -1; dy <= 1; dy++) {
          var yy = y + dy; if (yy < 0 || yy >= H) continue;
          for (var dx = -1; dx <= 1; dx++) {
            var xx = x + dx; if (xx < 0 || xx >= W) continue;
            var k = yy * W + xx; if (m[k] && !lab[k]) { lab[k] = n; st[sp++] = k; }
          }
        }
      }
      if (c >= 2) out.push({ x0: x0, x1: x1 + 1, y0: y0, y1: y1 + 1, n: c });
      if (out.length > 40000) break;   // image trop chargée : on s'arrête là
    }
    return out;
  }

  /* ---------- glyphes : morceaux superposés en x (le « % », le point du « i ») ---------- */
  function glyphs(cs) {
    cs.sort(function (a, b) { return a.x0 - b.x0; });
    var par = cs.map(function (_, i) { return i; });
    function f(i) { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; }
    for (var i = 0; i < cs.length; i++) {
      var a = cs[i];
      for (var j = i + 1; j < cs.length && cs[j].x0 < a.x1; j++) {
        var b = cs[j], ov = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), mw = Math.min(a.x1 - a.x0, b.x1 - b.x0);
        var hn = Math.min(a.y1 - a.y0, b.y1 - b.y0), vg = Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1);
        if (ov >= 0.5 * mw && vg < 0.6 * hn + 1) par[f(j)] = f(i);   // écart mesuré sur le plus petit : un grand décor n'avale rien
      }
    }
    var g = {};
    cs.forEach(function (c, i) {
      var r = f(i), o = g[r];
      if (!o) g[r] = { x0: c.x0, x1: c.x1, y0: c.y0, y1: c.y1, n: c.n, k: 1 };
      else { o.x0 = Math.min(o.x0, c.x0); o.x1 = Math.max(o.x1, c.x1); o.y0 = Math.min(o.y0, c.y0); o.y1 = Math.max(o.y1, c.y1); o.n += c.n; o.k++; }
    });
    return Object.keys(g).map(function (k) { var o = g[k]; o.w = o.x1 - o.x0; o.h = o.y1 - o.y0; o.cy = (o.y0 + o.y1) / 2; return o; });
  }

  /* ---------- lignes : glyphes qui se recouvrent en hauteur ---------- */
  function lines(gs) {
    /* cœur d'une ligne : moyenne des hauts et des bas de ses glyphes ; un glyphe s'y range s'il le recouvre à moitié et
       a une hauteur comparable (une barre ou un grand décor ne l'étire pas) */
    var L = [], small = [];
    gs.slice().sort(function (a, b) { return a.cy - b.cy; }).forEach(function (g) {
      if (g.h < 4) { small.push(g); return; }   // points, virgules : rattachés ensuite à leur ligne
      var best = null, bo = 0;
      for (var i = L.length - 1; i >= 0; i--) {
        var l = L[i], c0 = l.s0 / l.n, c1 = l.s1 / l.n, ch = c1 - c0;
        if (l.cy0 < g.cy - 3 * g.h - 10) break;   // lignes créées dans l'ordre des hauteurs : plus haut, rien à chercher
        if (g.h > 2.2 * ch || ch > 2.2 * g.h) continue;
        var ov = Math.min(c1, g.y1) - Math.max(c0, g.y0), r = ov / Math.min(g.h, ch);
        if (r <= 0.5) continue;
        r += (ch >= 0.8 * g.h ? 0.5 : 0) + 0.002 * Math.min(l.n, 100);   // de préférence la ligne des chiffres, la plus garnie
        if (r > bo) { bo = r; best = l; }
      }
      if (!best) { best = { s0: 0, s1: 0, n: 0, g: [], y0: g.y0, y1: g.y1, cy0: g.cy }; L.push(best); }
      best.g.push(g); best.s0 += g.y0; best.s1 += g.y1; best.n++;
      best.y0 = Math.min(best.y0, g.y0); best.y1 = Math.max(best.y1, g.y1);
    });
    /* petites lignes (points « · », virgules, miettes) : rattachées à la ligne plus haute qui les contient */
    L = L.filter(function (l) {
      var h = Math.max.apply(null, l.g.map(function (g) { return g.h; })), cy = (l.s0 + l.s1) / (2 * l.n);
      for (var i = 0; i < L.length; i++) {
        var m = L[i], c0 = m.s0 / m.n, c1 = m.s1 / m.n;
        if (m === l || m.n < 3 || h > 0.5 * (c1 - c0) || h < 0.12 * (c1 - c0) || cy < c0 - 1 || cy > c1 + 1) continue;
        l.g.forEach(function (g) { g.small = true; m.g.push(g); });
        return false;
      }
      return true;
    });
    small.forEach(function (g) {
      for (var i = 0; i < L.length; i++) { var c0 = L[i].s0 / L[i].n, c1 = L[i].s1 / L[i].n; if (g.cy >= c0 - 1 && g.cy <= c1 + 1) { L[i].g.push(g); g.small = true; break; } }
    });
    /* une ligne qui traverse toute la capture (autres fenêtres) : coupée aux grands vides */
    var out = [];
    L.forEach(function (l) {
      l.g.sort(function (a, b) { return a.x0 - b.x0; });
      var hs0 = l.g.filter(function (g) { return !g.small; }).map(function (g) { return g.h; }).sort(function (a, b) { return a - b; });
      var gap = 8 * Math.max(6, hs0[hs0.length >> 1] || 6), cur = null, end = -1e9;
      l.g.forEach(function (g) {
        if (!cur || g.x0 - end > gap) { cur = { y0: g.y0, y1: g.y1, g: [] }; out.push(cur); }
        cur.g.push(g); cur.y0 = Math.min(cur.y0, g.y0); cur.y1 = Math.max(cur.y1, g.y1); end = Math.max(end, g.x1);
      });
    });
    out.forEach(function (l) {
      var hs = l.g.filter(function (g) { return !g.small; }).map(function (g) { return g.h; }).sort(function (a, b) { return a - b; });
      if (!hs.length) hs = [l.y1 - l.y0];
      l.h90 = hs[Math.min(hs.length - 1, Math.floor(hs.length * 0.9))];
      l.hmode = mode(hs.filter(function (h) { return h >= 0.85 * l.h90; }));   // hauteur des chiffres (pas des « + » ni des minuscules)
    });
    return out;
  }
  function mode(hs) {   // hauteur la plus fréquente (± 1 pixel)
    var best = hs[0], bc = 0;
    hs.forEach(function (h) { var c = 0; hs.forEach(function (k) { if (Math.abs(k - h) <= 1) c++; }); if (c > bc || (c === bc && h > best)) { bc = c; best = h; } });
    return best;
  }

  /* ---------- empreinte d'un glyphe : blancheur normalisée, ramenée à GW × GH ---------- */
  function feat(P, g) {
    var W = P.W, w = P.w, lo = 255, hi = 0, x, y;
    for (y = g.y0; y < g.y1; y++) for (x = g.x0; x < g.x1; x++) { var v = w[y * W + x]; if (v < lo) lo = v; if (v > hi) hi = v; }
    var out = new Float32Array(GW * GH), bw = g.x1 - g.x0, bh = g.y1 - g.y0, sc = hi > lo ? 1 / (hi - lo) : 0;
    for (var gy = 0; gy < GH; gy++) {
      var sy0 = g.y0 + gy * bh / GH, sy1 = g.y0 + (gy + 1) * bh / GH;
      for (var gx = 0; gx < GW; gx++) {
        var sx0 = g.x0 + gx * bw / GW, sx1 = g.x0 + (gx + 1) * bw / GW, acc = 0, ar = 0;
        for (var py = Math.floor(sy0); py < sy1; py++) {
          var oy = Math.min(py + 1, sy1) - Math.max(py, sy0); if (oy <= 0) continue;
          for (var px = Math.floor(sx0); px < sx1; px++) {
            var ox = Math.min(px + 1, sx1) - Math.max(px, sx0); if (ox <= 0) continue;
            var t = (w[py * W + px] - lo) * sc; acc += (t < 0 ? 0 : t > 1 ? 1 : t) * ox * oy; ar += ox * oy;
          }
        }
        out[gy * GW + gx] = ar ? acc / ar : 0;
      }
    }
    return out;
  }
  /* classe la plus proche parmi les gabarits ; a : largeur / hauteur */
  function classify(D, f, a, only) {
    var best = null, bd = 1e9, sd = 1e9;
    for (var i = 0; i < D.gly.length; i++) {
      var t = D.gly[i];
      if (only && only.indexOf(t.c) < 0) continue;
      var s = 0, v = t.v;
      for (var k = 0; k < f.length; k++) { var e = f[k] - v[k]; s += e * e; }
      s = s / f.length + 0.15 * (a - t.a) * (a - t.a);
      if (s < bd) { if (!best || best.c !== t.c) sd = bd; bd = s; best = t; }
      else if (s < sd && t.c !== best.c) sd = s;
    }
    return best ? { c: best.c, d: bd, m: sd - bd } : { c: '?', d: 1e9, m: 0 };
  }

  /* ---------- hauteur des chiffres d'une ligne : d'après ses « + » (forme seule), sinon ses glyphes hauts ---------- */
  function lineHd(P, D, l) {
    var ps = [], gs = l.g;
    gs.forEach(function (g, i) {
      var a = g.w / g.h, q = gs[i + 1]; if (g.small || g.h < 4 || a < 0.7 || a > 1.4 || !q) return;
      if (q.x0 - g.x1 > 1.2 * g.h || q.h < 1.12 * g.h || q.h > 1.9 * g.h || g.cy < q.y0 || g.cy > q.y1) return;   // suivi d'un chiffre plus haut
      var c = classify(D, feat(P, g), a); if (c.c === '+' && c.d < 0.05) ps.push(g.h);
    });
    l.nplus = ps.length;
    if (ps.length) {
      ps.sort(function (a, b) { return a - b; });
      var hp = ps[ps.length >> 1], hs = l.g.filter(function (g) { return g.h >= 1.12 * hp && g.h <= 1.9 * hp; }).map(function (g) { return g.h; }).sort(function (a, b) { return a - b; });
      return hs.length ? mode(hs) : Math.round(1.4 * hp);
    }
    return l.hmode;
  }

  /* ---------- glyphes collés (petites tailles : « 99 », « +3 ») : coupe au creux du profil des colonnes ---------- */
  function boxOf(P, x0, x1, y0, y1) {
    var W = P.W, m = P.m, a = 1e9, b = -1;
    for (var y = y0; y < y1; y++) for (var x = x0; x < x1; x++) if (m[y * W + x]) { if (y < a) a = y; if (y > b) b = y; }
    if (b < 0) return null;
    return { x0: x0, x1: x1, y0: a, y1: b + 1, w: x1 - x0, h: b + 1 - a, cy: (a + b + 1) / 2, n: 0, k: 1 };
  }
  function splitWide(P, D, g, Hd, depth) {
    if ((depth ? g.w <= 0.95 * Hd : g.w <= 1.2 * g.h) || depth > 3) return [g];   // plus large que haut : sans doute deux glyphes
    var c = classify(D, feat(P, g), g.w / g.h);
    if (c.c === '%' && c.d < 0.06 && g.w <= 1.42 * g.h) return [g];
    var W = P.W, w = P.w, lo = 255, hi = 0, x, y, prof = [];
    for (y = g.y0; y < g.y1; y++) for (x = g.x0; x < g.x1; x++) { var v = w[y * W + x]; if (v < lo) lo = v; if (v > hi) hi = v; }
    for (x = g.x0; x < g.x1; x++) { var s = 0; for (y = g.y0; y < g.y1; y++) { var t = (w[y * W + x] - lo) / (hi - lo || 1); s += t < 0 ? 0 : t; } prof.push(s); }
    var mx = Math.max.apply(null, prof), a = Math.max(1, Math.round(0.25 * Hd)), b = g.w - a, bi = -1, bv = 1e9;
    for (x = a; x < b; x++) if (prof[x] < bv) { bv = prof[x]; bi = x; }
    if (bi < 0 || bv > 0.38 * mx) return [g];
    /* chaque côté perd ses colonnes presque vides près de la coupe (reste du pont entre les deux glyphes) */
    var l1 = bi, r0 = bi;
    while (l1 > 1 && prof[l1 - 1] < 0.12 * mx) l1--;
    while (r0 < g.w - 2 && prof[r0] < 0.12 * mx) r0++;
    if (l1 < 0.3 * Hd || g.w - r0 < 0.3 * Hd) return [g];
    var L = boxOf(P, g.x0, g.x0 + l1, g.y0, g.y1), R = boxOf(P, g.x0 + r0, g.x1, g.y0, g.y1);
    if (!L || !R) return [g];
    return splitWide(P, D, L, Hd, depth + 1).concat(splitWide(P, D, R, Hd, depth + 1));
  }
  function splitLine(P, D, l) {
    var out = [];
    var Hd = l.hd || l.hmode;   // chaque glyphe se juge à sa propre hauteur (une ligne mêlée à d'autres textes a une hauteur trompeuse)
    l.g.forEach(function (g) { if (g.small || g.h < 0.6 * Hd) out.push(g); else splitWide(P, D, g, g.h, 0).forEach(function (q) { out.push(q); }); });
    l.g = out;
  }

  /* ---------- une tuile : « + », chiffres, « % » éventuel ---------- */
  function tileTokens(P, D, l) {
    var out = [], gs = l.g, H0 = l.hd || l.hmode, i = 0;
    while (i < gs.length) {
      var g = gs[i], a = g.w / g.h;
      if (g.small || a < 0.7 || a > 1.4 || g.h < 0.4 * H0 || g.h > 1.0 * H0) { i++; continue; }
      var cp = classify(D, feat(P, g), a);
      if (cp.c !== '+' || cp.d > 0.06) { i++; continue; }
      /* hauteur des chiffres de CETTE tuile : le glyphe qui suit le « + » (et ses voisins de même taille) */
      var n1 = null, hs = [];
      for (var k = i + 1; k < gs.length && hs.length < 6; k++) {
        var z = gs[k]; if (z.small) continue;
        if (!n1) { if (z.x0 - g.x1 > 1.2 * g.h || z.h < 1.12 * g.h || z.h > 1.9 * g.h) break; n1 = z; }
        else if (Math.abs(z.h - n1.h) > Math.max(1, 0.12 * n1.h)) break;
        hs.push(z.h);
      }
      if (!n1) { i++; continue; }
      hs.sort(function (u, v) { return u - v; });
      var Hd = hs[hs.length >> 1];
      if (g.h / Hd < 0.5 || g.h / Hd > 0.88) { i++; continue; }
      var dig = '', pct = false, j = i + 1, last = g, ds = [], ok = true, doubt = false;
      for (; j < gs.length; j++) {
        var q = gs[j], gap = q.x0 - last.x1, qh = q.h / Hd;
        if (gap > 0.95 * Hd) break;
        if (qh < 0.25 && q.w < 0.35 * Hd && !(q.y1 > g.y1 - 0.05 * Hd)) continue;   // miette (reste d'un glyphe coupé)
        if (qh < 0.36 && q.y1 > g.y1 - 0.05 * Hd && dig) { last = q; continue; }   // séparateur de milliers (« , » ou « . »)
        if (qh < 0.85 || qh > 1.15) break;
        var qa = q.w / q.h, c = classify(D, feat(P, q), qa);
        if (c.c === '%' && gap >= 0.22 * Hd && qa <= 1.45) { if (dig) pct = true; j++; break; }   // « % » : toujours après une espace
        if (c.c === '%') { ok = !!dig; doubt = true; break; }
        if (!/[0-9]/.test(c.c) || c.d > (c.m > 0.03 ? 0.14 : 0.09)) { ok = !!dig; doubt = gap < 0.5 * Hd; break; }   // illisible collé au nombre : à vérifier
        dig += c.c; ds.push(c); last = q;
      }
      if (dig && ok) out.push({ plus: g, value: +dig, txt: dig, pct: pct, Hd: Hd, x1: last.x1, cls: ds, doubt: doubt,
        conf: Math.min.apply(null, ds.map(function (c) { return c.m; }).concat([cp.m])) });
      i = Math.max(j, i + 1);
    }
    return out;
  }

  /* ---------- icône à gauche du « + » : boîte des pixels qui tranchent sur le fond de la tuile ---------- */
  function iconBox(P, t) {
    var W = P.W, H = P.H, d = P.d, p = t.plus, Hd = t.Hd, cy = (p.y0 + p.y1) / 2;
    var bx0 = Math.max(0, Math.round(p.x0 - 0.4 * Hd)), bx1 = Math.max(bx0 + 1, Math.round(p.x0 - 0.08 * Hd));
    var by0 = Math.max(0, Math.round(cy - 0.5 * Hd)), by1 = Math.min(H, Math.round(cy + 0.5 * Hd));
    var rs = [], gs = [], bs = [], x, y;
    for (y = by0; y < by1; y++) for (x = bx0; x < bx1; x++) { var q = 4 * (y * W + x); rs.push(d[q]); gs.push(d[q + 1]); bs.push(d[q + 2]); }
    var med = function (a) { a.sort(function (u, v) { return u - v; }); return a.length ? a[a.length >> 1] : 0; };
    var bg = [med(rs), med(gs), med(bs)];
    var X0 = Math.max(0, Math.round(p.x0 - 4.0 * Hd)), X1 = Math.max(X0 + 1, Math.round(p.x0 - 0.08 * Hd));
    var Y0 = Math.max(0, Math.round(cy - 1.7 * Hd)), Y1 = Math.min(H, Math.round(cy + 1.7 * Hd));
    var RW = X1 - X0, RH = Y1 - Y0, mk = new Uint8Array(RW * RH);
    for (y = Y0; y < Y1; y++) for (x = X0; x < X1; x++) {
      var o = 4 * (y * W + x), e = Math.abs(d[o] - bg[0]) + Math.abs(d[o + 1] - bg[1]) + Math.abs(d[o + 2] - bg[2]);
      if (e > 70) mk[(y - Y0) * RW + (x - X0)] = 1;
    }
    /* composantes de la zone ; on garde la plus grosse et celles qui la touchent presque */
    /* ce qui touche le bord de la zone (gauche, haut, bas) vient du décor, pas de l'icône */
    var sub = { W: RW, H: RH, m: mk }, cs = comps(sub).filter(function (c) { return c.n >= 3 && c.x0 > 0 && c.y0 > 0 && c.y1 < RH; });
    if (!cs.length) return null;
    cs.sort(function (a, b) { return b.n - a.n; });
    var b = { x0: cs[0].x0, x1: cs[0].x1, y0: cs[0].y0, y1: cs[0].y1 }, grow = true, pad = 0.25 * Hd;
    while (grow) {
      grow = false;
      cs.forEach(function (c) {
        if (c.used) return;
        if (c.x1 < b.x0 - pad || c.x0 > b.x1 + pad || c.y1 < b.y0 - pad || c.y0 > b.y1 + pad) return;
        c.used = true; grow = true;
        b.x0 = Math.min(b.x0, c.x0); b.x1 = Math.max(b.x1, c.x1); b.y0 = Math.min(b.y0, c.y0); b.y1 = Math.max(b.y1, c.y1);
      });
    }
    return { x0: X0 + b.x0, x1: X0 + b.x1, y0: Y0 + b.y0, y1: Y0 + b.y1, bg: bg };
  }
  function iconFeat(P, b) {
    var W = P.W, d = P.d, bw = b.x1 - b.x0, bh = b.y1 - b.y0, out = new Float32Array(IW * IW * 3);
    for (var gy = 0; gy < IW; gy++) {
      var sy0 = b.y0 + gy * bh / IW, sy1 = b.y0 + (gy + 1) * bh / IW;
      for (var gx = 0; gx < IW; gx++) {
        var sx0 = b.x0 + gx * bw / IW, sx1 = b.x0 + (gx + 1) * bw / IW, r = 0, g = 0, bl = 0, ar = 0;
        for (var py = Math.floor(sy0); py < sy1; py++) {
          var oy = Math.min(py + 1, sy1) - Math.max(py, sy0); if (oy <= 0) continue;
          for (var px = Math.floor(sx0); px < sx1; px++) {
            var ox = Math.min(px + 1, sx1) - Math.max(px, sx0); if (ox <= 0) continue;
            var o = 4 * (py * W + px), k = ox * oy; r += d[o] * k; g += d[o + 1] * k; bl += d[o + 2] * k; ar += k;
          }
        }
        var q = 3 * (gy * IW + gx); out[q] = r / ar; out[q + 1] = g / ar; out[q + 2] = bl / ar;
      }
    }
    return out;
  }
  /* icône la plus proche (empreintes RGBA prémultipliées, posées sur le fond observé) */
  function matchIcon(D, f, a, bg, pct) {
    var res = [];
    for (var i = 0; i < D.ico.length; i++) {
      var t = D.ico[i];
      if (!!t.p !== !!pct) continue;
      var v = t.v, s = 0;
      for (var k = 0; k < IW * IW; k++) {
        var al = v[4 * k + 3] / 255, q = 3 * k;
        s += Math.abs(f[q] - (v[4 * k] + (1 - al) * bg[0])) + Math.abs(f[q + 1] - (v[4 * k + 1] + (1 - al) * bg[1])) + Math.abs(f[q + 2] - (v[4 * k + 2] + (1 - al) * bg[2]));
      }
      s = s / (IW * IW * 3) + 40 * Math.abs(Math.log(a / t.a));
      res.push({ k: t.k, d: s });
    }
    res.sort(function (u, v) { return u.d - v.d; });
    return res;
  }

  /* ---------- en-tête : « Puissance N · P paliers · C cartes · S sorts » ---------- */
  function header(P, D, L, top, xr) {
    /* l'en-tête est aligné sur les tuiles : on ne garde que ses glyphes au-dessus d'elles (pas les textes voisins) */
    var cand = L.map(function (l) {
      var gs = l.g.filter(function (g) { return g.x0 >= xr[0] && g.x1 <= xr[1]; });
      return { y1: l.y1, g: gs };
    }).filter(function (l) { return l.y1 <= top + 1 && l.g.length >= 6; }).sort(function (a, b) { return b.y1 - a.y1; });
    for (var ci = 0; ci < Math.min(2, cand.length); ci++) {
      var l = cand[ci], gs = l.g, hs = gs.filter(function (g) { return !g.small; }).map(function (g) { return g.h; }).sort(function (a, b) { return a - b; });
      var Hh = hs[Math.min(hs.length - 1, Math.floor(hs.length * 0.9))];
      var bots = gs.filter(function (g) { return g.h >= 0.6 * Hh; }).map(function (g) { return g.y1; }).sort(function (a, b) { return a - b; });
      var base = bots.length ? bots[bots.length >> 1] : l.y1;
      var segs = [[]];
      gs.forEach(function (g) {
        var isDot = g.h <= 0.34 * Hh && g.w <= 0.34 * Hh && g.y1 < base - 0.15 * Hh && g.y0 > base - 0.95 * Hh;
        if (isDot) segs.push([]); else segs[segs.length - 1].push(g);
      });
      if (segs.length < 2) continue;
      var nums = segs.map(function (sg, si) {
        var tag = sg.map(function (g) {
          if (g.h < 0.36 * Hh && g.y1 >= base - 0.12 * Hh) return ',';
          if (g.h < 0.85 * Hh || g.h > 1.15 * Hh || Math.abs(g.y1 - base) > 0.15 * Hh) return 'x';
          var c = classify(D, feat(P, g), g.w / g.h, '0123456789');
          return c.d < 0.07 ? c.c : 'x';
        });
        var s = '';
        if (si === 0) { for (var k = tag.length - 1; k >= 0; k--) { if (tag[k] === ',') continue; if (!/[0-9]/.test(tag[k])) break; s = tag[k] + s; } }
        else { for (var k2 = 0; k2 < tag.length; k2++) { if (tag[k2] === ',') continue; if (!/[0-9]/.test(tag[k2])) break; s += tag[k2]; } }
        return s ? +s : null;
      });
      if (nums[0] != null) return { power: nums[0], paliers: nums[1], cards: nums[2], spells: nums[3] };
    }
    return null;
  }

  /* ---------- agrandissement bilinéaire (petits textes : capture en 1080p, interface réduite) ---------- */
  function upscale(img, f) {
    var W = img.width, H = img.height, d = img.data, W2 = Math.round(W * f), H2 = Math.round(H * f), o = new Uint8ClampedArray(W2 * H2 * 4);
    for (var y = 0; y < H2; y++) {
      var sy = (y + 0.5) / f - 0.5, y0 = Math.max(0, Math.floor(sy)), y1 = Math.min(H - 1, y0 + 1), fy = Math.min(1, Math.max(0, sy - y0));
      for (var x = 0; x < W2; x++) {
        var sx = (x + 0.5) / f - 0.5, x0 = Math.max(0, Math.floor(sx)), x1 = Math.min(W - 1, x0 + 1), fx = Math.min(1, Math.max(0, sx - x0));
        var a = 4 * (y0 * W + x0), b = 4 * (y0 * W + x1), c = 4 * (y1 * W + x0), e = 4 * (y1 * W + x1), q = 4 * (y * W2 + x);
        for (var k = 0; k < 3; k++) o[q + k] = (d[a + k] * (1 - fx) + d[b + k] * fx) * (1 - fy) + (d[c + k] * (1 - fx) + d[e + k] * fx) * fy;
        o[q + 3] = 255;
      }
    }
    return { width: W2, height: H2, data: o };
  }
  /* ---------- lecture complète : à la taille de la capture, puis agrandie si le texte est petit ---------- */
  function read(img, D) {
    D = D || root.BILAN_DATA;
    var r = read1(img, D), hd = r.Hd || 0;
    if ((!r.tiles.length || hd < 12) && img.width * img.height <= 6e6) {
      var f = !r.tiles.length ? 2 : Math.min(3, Math.max(1.5, 16 / hd)), r2 = read1(upscale(img, f), D);
      if (r2.tiles.length >= r.tiles.length) {
        r2.tiles.forEach(function (t) { t.x /= f; t.y /= f; t.Hd /= f; });
        r2.scaled = f; return r2;
      }
    }
    return r;
  }
  function read1(img, D) {
    var P = prep(img), L = lines(glyphs(comps(P))), tiles = [];
    L.forEach(function (l) {
      l.hd = lineHd(P, D, l);
      if (l.nplus) { splitLine(P, D, l); l.hd = lineHd(P, D, l); }   // ligne de tuiles : glyphes collés recoupés, puis « + » recomptés
      tileTokens(P, D, l).forEach(function (t) { tiles.push(t); });
    });
    /* hauteur dominante des chiffres : écarte le texte d'ailleurs (capture d'écran entière) */
    if (tiles.length) {
      var hs = tiles.map(function (t) { return t.Hd; }).sort(function (a, b) { return a - b; }), hm = mode(hs);
      tiles = tiles.filter(function (t) { return Math.abs(t.Hd - hm) <= Math.max(1.5, 0.12 * hm); });
    }
    tiles.forEach(function (t) {
      var b = iconBox(P, t);
      t.icon = null; t.alts = [];
      if (!b) return;
      t.ibox = b;
      var r = matchIcon(D, iconFeat(P, b), (b.x1 - b.x0) / (b.y1 - b.y0), b.bg, t.pct);
      if (r.length) { t.icon = r[0].k; t.id = r[0].d; t.im = r.length > 1 ? r[1].d - r[0].d : 99; t.alts = r.slice(0, 3); }
    });
    var top = tiles.length ? Math.min.apply(null, tiles.map(function (t) { return t.plus.y0 - 0.2 * t.Hd; })) : P.H;
    return {
      Hd: tiles.length ? mode(tiles.map(function (t) { return t.Hd; }).sort(function (a, b) { return a - b; })) : 0,
      tiles: tiles.map(function (t) { return { icon: t.icon, value: t.value, pct: t.pct, doubt: t.doubt, conf: t.conf, id: t.id, im: t.im, alts: t.alts, x: t.plus.x0, y: t.plus.y0, Hd: t.Hd }; }),
      header: tiles.length ? header(P, D, L, top, [Math.min.apply(null, tiles.map(function (t) { return t.plus.x0 - 6 * t.Hd; })),
        Math.max.apply(null, tiles.map(function (t) { return t.x1 + 3 * t.Hd; }))]) : null
    };
  }

  var Bilan = { header: header, lineHd: lineHd, tileTokens: tileTokens, read: read, read1: read1, upscale: upscale, splitLine: splitLine, prep: prep, comps: comps, glyphs: glyphs, lines: lines, feat: feat, classify: classify, GW: GW, GH: GH, IW: IW };
  if (typeof module !== 'undefined' && module.exports) module.exports = Bilan; else root.Bilan = Bilan;
})(typeof self !== 'undefined' ? self : this);

/* Données : gabarits des chiffres (rendus du jeu, police Lexend) et empreintes 12 × 12 des icônes du Bilan,
   calculées depuis les icônes du client (prémultipliées, sans les images elles-mêmes). Généré par mk_bilan.py. */
(function (root) {
  var G = [["+",1.022,"AAAKT7KxTQoAAAAAClrGxlcKAAAAAAxs6+tnCwAADQ8adezrcBkPDiQqNITu7X8yKiV6jpXA9vW8lI56ttPZ5/v759nTtcDf5e38/e7m372pxMvc+vvdzMSmOEJMkPDwj0xCNw8SHXbt7HIdEg8AAAxs6+tnCwAAAAAKYNHQXAkAAAAACV3Ix1cIAAA="],["4",0.841,"AgYHAw5jrpojAAQHBwxLwevILgAGBQYyoev90zEABgUVf975/tEwAAYIV9X19v3PMAAFQsD1y8r4zjAAIZju14Go9tEzAWXi8atRpfbZSxvC9Oemj8X56JZus/X4+vr3/f3211W7xcrN4fzzzq4XR1BTXLH63m9JAAEFBhST99U3BgACBwQUk/TVNwM="],["2",0.808,"AiRjjKWojl4iAy6b1OPR1+HPixyL2/DrwtHu6sRKxOPPm1x5yePXbnWdeEQYOqra1nITKCktF1bI6dBVBgcaLDWb5uixLwcLKkJ81+3Bbx0GFkJ9wuXMbDAeBjmIw9nJbyEZHieJz9zSk1Q2Pj111u3v3LWroqiU0PL5/PTq8vbz0MLx+fz04u727cc="],["1",0.601,"AhI0hL7MmCcEAGScy+v177MtBAC94fn+//a4LwQAwNvl8P32uC8EAHJwe8n49rgvBAASETK49va4LwQAAAQsuPb2uC8EAAAELLj29rgvBAAABCy49va4LwQAAAQsuPb2uC8EACQuUcP498NULiWDnbXl+/vmtp6Hxuv////////uzsbr////////7s4="],["7",0.664,"m7a8vLy8vLy0kMjp8fHx8fP068qwy9PT09vz/u+yPUZJSUuF3vzbbgAAAAAPh+v0sywAAAAEPMf72XYJAAABEnrs+q49AQAABDe7++d2FQAAABJy5fu/QAUAAAI1uPrugBYAAAATcOP9xUUGAAAAOKr49IscAQAAB3PX/dhOBwAAACOw8/elHQEAAAA="],["8",0.733,"ARtblru7lVcWAB2PzuPm5+PMhhZgzOjSnp/V6cVVk+LikDU4lePdiJfl4YQdJInh4Y5Vxu3aqa7Z57pLLaPp+PH09uCWJVe86+rc2+vruFCw6uqycW+17uyq1OvFUxMQV8nu1s3p0XQhH3LR68+g3+jEiofC6eGiT7fh7/Py8OK5UgZDldHt7NGWRgY="],["6",0.74,"AQQIQrHLlCsCAAQGJ5vr3GgSAQAFDGvY9KEuCAEABjGz9NdYFQQAAAx94vnKg18wCQA1x/j88e/ivm4QcOr98tnV7fTOU6bz8KliW6Hs9KTC8dBRDAZEx/rOw/LGRAYCNLn40aPu5IEwI3Lc87Bf2PXYmpLR9d9qF5Ph9vj5+OacHgAXdtH199mEIgI="],["5",0.695,"II64vby8vL6pWTnA7vDr6+3u1HFQ0vTevbq9vahaatvonEpDQz81HoXj4pZXVDUTAgCc6vXj297MnFIKdtr26t/r9uq1RymOoYVyjcr16ZoDIBwKBxd64fXMDxsMAwQGW9L112iZai8WMZTo8MG+5tKiiaTf996Fqdz0/fv69eKpNBp3yfX79s9/LQM="],["9",0.745,"AA9SkbzAnloZABCC0Ons7ezXfxpSzvLjsLnq9dBamO3kkkBGq+ztocb1w08BB2bV88XI98lXBQtt1fTGpvLuolJgtOzxsFrQ9vHj5PT+7X0TfM/u9fT8/NFKAQ4/conH9vGdHQABCBtF1vrQXQoAAAMYdu31miwGAAAJN7r32l4QBAABFG3n9ZsvBwI="],["0",0.825,"AApCjr2+j0IKAAhdxurx8urIXwgquPXrw8Ps9rsrYu72q1JRq/bwZ6H73VEFBU/d/KXD/b0pAAEmvvzGz/2uHAAAG6781NL9qxgAABmp+9bK/bUgAAAftfzPtPzPOgECOM/8uID374gnKYbu+IZC1/vYnJzX+tpGEo3m+v79+ueQFAAcjub+/uiQHQA="],["%",1.175,"L6i0QwwOQIo4CobV1psaF420Lw+6o5LHLjnAkBwNz3lh1jxx0VgTCM98ZNVJtLsrEAK4xLjEZ92EHw8JdODjjZfbWVlOICh+h1XNrXPMy2ULEhRn53OxzNm0AwQSrM9Jw36LxgECOtqNNcNndscABXzXTSe4gpHAABq+qyMWlL/KoAFP32YQDkfMz1Y="],["3",0.709,"YKm5ur28ubejWHzY6+3w8OzozXFls8bO4PX12pUpJj9JYKzv4pg2AwAAFGfT65w0BAAEFmjN+eqwcDgFBSWY7v757daaNgkfebSstNj15JEIDigyHyuC3vXPEjIlDQkKTML13H20jUEaInXU78q/6OGtfoPA7N6Td8/u+Pr59OKxPA9hvPD//OSbPAI="],["2",0.622,"CB5Ym8HBl04VAEaX097c5ObNfSOr1cqFXXW27L5g1shtFwQRYNrZkXNjIAEAC1PT2ZQMDwUAASqP6sZrAAAAARJ+0umVNAAAAR1a0uisTw4ABBVdtu7AUxUAAhxdyfW3VAoBACRrzerAPQ4BAAB6yvbakUhBPz050/T848vExMS+rMDx////////9+I="],["8",0.677,"Bz+GwtfVwIRBCEGZ0smysMnNkUSGzd2LWVqP2sh9ut20JwIELbbYraDYxEweH1PJ1JRdt9+oe3ys3LBWE4Dd+fHw+dB0EnvI78WfnsXqu2u817dVMjNVt9Cq5NiIDwABEIzT1ufYhxIAARKM1dqv3M+AVleD0tilW63c1L2919qpWApLneT39d+YSAo="],["9",0.654,"AjJxt9XRsmUtBE+r2tzR1eHQlDey2817W2ie382C7teJDgMLNrvfwv3BYQEAAQ+e3d76z3cJAQMcrOLa4+a5VC42ctfmv47S6sSuuNj414s3hcPf4t3w97lJAA4oS1N52t2KEwABAwcqkO+tVQIAAAAFUsrrcSUAAAACHI/oyD0IAAAABkXK6IMaAAA="],["1",0.474,"CRFDbLXQgjwFAHyP0N7x75BEBgDCyebt+fiTRgYAioiGr+v4k0YGABcWMXXn+JNGBgABAity5viTRgYAAAErcub4k0YGAAABK3Lm+JNGBgAAASty5viTRgYAAAErcub4k0YGAAABK3Lm+JNGBgA2OV6Y7PmwckM+n6rR3Pr94ta9us3a////////8+8="],["6",0.666,"AAAKUcC9TgkAAAABLanlkx8CAAAAGWvgx1EIAQAAAlCt7ZQyDAQAABKX5t+XbkcnDgBdzvv37+vmtmgNqujqtIyTw+S+Vt/loD0iJVbB36b0yWACAAENkN3P9b9SAQAACITY0efXfxIBAiOr26qw38dvSEuA1slmVLfk3cnK5dWNHwVAl+b9+91yIgA="],["+",1.05,"AAADYN/dWgMAAAAAA2jz8WIDAAAAAANp9/VkAwAAAAADaff1ZAMAAB4jJXz39nglIx2DmJnB+/q+mZiC1/n5+///+/n51Nz//////////9qkv7/Y/fzWv7+jNj4/i/j3iUA+NAAAA2n39WQDAAAAAANp9/VkAwAAAAADaff1ZAMAAAAAA2Xu7GEDAAA="],["1",0.609,"Aw81jdjrviEAAEaf4/v//84kAADJ/P/////OJAAArPbi8f//ziQAAF6DVsf+/84kAAALCRa7/v/OJAAAAAAVu/7/ziQAAAAAFbv+/84kAAAAABW7/v/OJAAAAAAVu/7/ziQAABUcLsH+/9M7HBeFvMLs/v/xxb2fsf3+///////+1bL9/////////tU="],["7",0.673,"wefn5+fn5+fnr9T//////////9Slx8fHx8/0//2hJy8vLzBr7f/qSwAAAAAMmPz+rxMAAAAAON//8VsBAAAACIz7/sAZAAAAAC7Z//RuAwAAAAd++v/LJgAAAAAnzv/4gAYAAAAEc/f/2i8AAAAAHMj/+5QIAAAAAmP2/+Q/AQAAABS9//2qDAAAAAA="],["4",0.854,"AAAAAAd63sgrAAAAAAJF4v/gMQAAAAAgvP7/4DEAAAAJhvj//+AxAAADUuj99//gMQABKcP928P+3zEAEZf38G6c/eAxAGLp/KUflf3gMgLG/vvKqNj+9LaUn/3/////////5UXW6enp9f/869EIJSoqLqT95FEmAAAAAAWU/eAxAAAAAAAFlP3gMQA="],["2",0.715,"ARJSoM3Nnk8SBBeL6/z7+/3haw518Prz4ur8/tcywPflkk5w2f30WlumjRwFH7b69V0GGB4HBUXW+d43AwMFByGq9vacEgMDBxuQ9PjJNwMDBRh+6fnYXAoBAxJ55PndZRACAQxv5PrqeyMYFRNn5P787L63t7eg0/7+/fz7/Pz83rH+/v38+/39/d8="],["9",0.727,"AQ5MoM3InU0OAQ9+6/79/v3kcQ1U7f3rxdD0/uVKtf7sbRYmofj+peH/yCIAAVHq/83i/9AuAQVf7v/KvP/2mD9Uw/z/qVnr//zw9f7/+GMQe937/f3//9MqAQ0/bYLD/fuHCgAAAQY71/7dOQIAAAAMgvn7kA8AAAABMs//4D0CAAAAB3X4/ZgPAAA="],["3",0.724,"V+Xs7Ozs7OzjVl/4////////615Dr7a4x/f/7nwMChodLZn384wUAAAAC3Xr+aIdAQAAB2Lk//jEfCICAA+g/f7+/va0JQAFYbqWoNr9+YoAAQ8aDBFY6P/UBSwjAQAAL9b/4nXTpygECmfs/8vL/vbEk53d/ft/WOP//vn7//ytHgdJv/j//uGCHQE="],["5",0.703,"DqXw8PDw8PDvbhjH/////////nQo3P7Yq6ioqKhMPOr8jhYSEhISCFX1+ZdiaUohAwBu/P7y9PnvxFYHSeT99Obz/v7dRgtvm1g8V7/8/qwACg8CAAJQ5f/iAxwGAAAAOdv/6km8cSQLHYfz/87G/e3EqLzt/vp9eu////7+//upGwxVxfj//uCCGgE="],["8",0.72,"Ahttud3euW8bARma9v339/32mxlc8P3YlZTW/fJdiv71fQoJe/X+kX3794wWFYv3/YI40v3mp6bo/NY4D4Py//39//F6DFnc/Pnr6vn71lO+//WkSUai9f7B3v/gSwIBRt//6tr/6WwNCWXq/+ei/fzco6LZ/P6sMsD9//39//3GMwMnjOH8/eWTKQM="],["0",0.823,"AAhIrdjXp0EHAAZd3P3+/v3WUgUvzv7xyMz0/cUmd/f5lSElofv1abb+3i4AATvl/qfX/rwOAAAXyP/L5P6pBwAADbf/2uf+pQYAAAyz/97e/rYLAAAUwf/TyP/UIgAALtz/uZD99HcPE4T3+4BE5f7oparr/984DYX2//39//N3CwETfev//+VyEAE="],["6",0.725,"AAAETtjqriIAAAABHrH962EFAAAACGvv+6AYAAAAAS3I/dpCBAAAAAuF9/zJjntIEAEw0//++/z32HsRdvj/+OPg9/7mYLz/85Y3MIjw/rnZ/tQwAQEpxv7c2P7OKgAAIb7+27T+7HUaFmXl/7hg7v7oubXi/fBnEojy//////OPFgETXrXn7cBlFQE="],["%",1.208,"MMC6JwAAS6kzAKDw844CB7LcGgDfmafMCS7skgIA8GJz3xKB8TsAAO1rfNog074LAADPu8S4U/ZnAQAAevj1bKbiKUZDCRB3cTTplWjv7FYABAR19EbB1duzAAAPycQf43aI3QAARfNtGulececAA53jIhHfe43YACDingQFsuTpowBn9EcAAEry7js="],["3",0.646,"suL19fX19fXbqIKeqqut0/PvplE4QkhRdtPrtVsZAAEFNo7iv0wXAAELNJrj0XopDAEBKoXm+dOrekMVAky+9vbx9ummTwAgT1Y8PGvJ37kABg8QCgolk9XYDhMHAAAAD3nO5YR0NwcAABmT19jM0adYPEFw0NOjms3kvqGmy9uiUy150fj//u6hRQw="],["5",0.654,"YcDs7u7u7u7RkH3R3qmenp6ejWiY1rpJKSkpKSQbsdWjKBcTCQMAAMbfvnyIgGI2FwLG6ezX4OTbpmETl9betKvP9PW/UhIlIQwHF2PR5LMCBQQAAAMko9zLDQUBAAABFJbY0Go+FgEABzey27fZsX1EQVSa2sp2x+HkyL/W6dGRKTuT1/z/98dkIwA="],["4",0.774,"AAAAAQ6H1o4dAAAAAAxc0O6WHwAAAAY6rfH3miAAAAAmlOXe8ZkgAAAbe9qym+WZIAALXcXKW3rimSAALrvfgRdw4ZkgALrqpTkjgeSkPRzg9te1sNL13biTsdPX19fn+u/XsjRKTk5Pmem3YkEFBgcHCHPinCYGAAAAAAJv4ZkgAAAAAAACb+GZIAA="],["7",0.65,"2u739/f39/f18HN7f39/gI7Q7+AaGxwcHB9byt6nAAAAAAAVgePBVgAAAAABRr/kkxcAAAABCYvjwl8DAAAABCHS8o0oAAAAAB6A9clEBQAAAQVEx+6IHwIAAAIdfOzLUQkAAAAJSb32iiIBAAAAIYDo30QKAAAAB1Cz7K8WAQAAABWM4NdlBQAAAAA="],["1",0.496,"EC1ps+n1oSYBAI7Q8f7/+KImAQDQ5cvW+fihJgEAUEY7jfL4oiYBAAMCE4Dw+KImAQAAABKA8PiiJgEAAAASgPD4oiYBAAAAEoDw+KImAQAAABKA8PiiJgEAAAASgPD4oiYBAAAAEoDw+KImAQAxP0+f9Pq5XkI7pdXh7v3+8+PcyL3z/////////OQ="],["7",0.651,"3Pf39/f39/f3ya/FxcXFxcrx/sYiJycnJydf4PlrAAAAAAAJj/PNHgAAAAAAPdP3bgcAAAAAC5H2ySQBAAAAATvU93MKAAAAAAyN9sotAQAAAAE80fh6DQAAAAANi/jOMgEAAAACPdb4fQwAAAAADY350jQBAAAAATbZ+YkNAAAAAAiJ+9k9AQAAAAA="],["2",0.639,"Bjek6fn57ao0A07Y+uDDx+r8wiDR+sFUKC2D6/pp2thDBAAANM3+mypTBwAAAUbW/ogAAAAAABaZ9u0/AAAAABJ76PqZEQAAABF05f25LAEAAA1r4vzCQQQAAAtp5/u+PAQAAAho6fm7OQMAAABn6P7ee0VDQ0NB2f//89/d3d3d16z+//////////g="],["8",0.674,"Ahpsw+TjwmobAheY+PPf3vP3lRhd9+eJT1CJ6PZdnv63GgAAG7f9nI7+wScDAiXC/Ys50fOobWyo8s06B2Pi/vX1/uJhBjW99eC3uOH0tzCp+8VLGhtKxPig5/VzAwAAA3Hy3+H3gAgAAAd69N6e/OByMCxl1PykLb3789vV7fzFNAMig9r4/uqVKgQ="],["6",0.668,"AAADSOHjWgIAAAAAHbH9qBUAAAAACWv13T8BAAAAAS/U9oIOBAEAAAuU/PCztppYEQE06v/98fP46ZIWi/71uH1/vfXzeNr6oRMAARql+tP27k0BAAABS/Ds9+xEAAAAAULu6eH5hAoAAA2E+cuR++R9QkZ95PV7I636893h9PejHgIbbbno8s10GgE="],["0",0.721,"ABFt2vb23IIbAQp58vHNyOrzkhE05vGHMi916elShfu0EgAAEJr7pMX2bAIAAAFT79zm7UMAAAAANd3v8Oc2AAAAACvT9PDnNgAAAAAs0vXn7UQAAAAAN9zwzPVqAgAAAFHv35D7rhEAAA2W/Kw85u9+IB5u6O9VC4H08dDN7fiXEgASdef//u2GGgE="],["3",0.657,"bunq6urq6+vmgWbOz8/P3/37yEkeNjc3TL/5yk8IAAAAF47tzE8JAAAAGovu3FsNAAAAEoju/dqfaCMBASbB+e3t+fGkJQANYHVPSIHc9YkAAQgFAAAQhPfQAQYBAAAAAV3v4VSFKwIAAAt89s/O9as8EB9k1feMbuv42LXG6fm5KAtbyvr+/eCJJAM="],["9",0.7,"AyuQ2/Dv2o0nAiiy+OLBy+/1pB+G+NJhLTqD7vRt0vZ6CgABH7T9uOvvWAEAAAiV+tHi9oAJAAAXtP3AqPvVYSgsg+z/ijrK++/a4vf/7kIGRazk89vp/rUZAAISLTpY3fFjBQAAAAAIifq9IwAAAAAAMNjzawcAAAAACXv7xicAAAAAACTN+HUFAAA="],["8",0.75,"Imjz8/Ln7v2KUTt37s28r8TslmuFo+BdGwlDt7q7fJ/lbDAcU8C3s3Ob6nxFL2LItasmYdfT0MvP2HlJDU7Q7///9N1kKICi54lbUXjHuLCPp9Z1RDxjsLq/vLSkNwAAJGvB66Ctx2AtKE6awdSEpumKW1F5ycG9JlOux9PTzsNuRAY4m9v7/+rBUxw="],["3",0.688,"n6zIyMnZ9fiPcHeBlpu11uXZblQAAAEVd8+1fQwCAAU2X7DFiVoJAQAJbKrqu104BgAVLb7e69rOxVY6HDra8Ozl8/RxTgAFHxUAA06P08sHChgQAAJEg9TPHBoEAgAAKF3X23t3Qy4QEliQzMTa1YJaHySIw8GudInPz8fGxrxYQVFw6fb//Nu6NRw="],["1",0.5,"wcHg//+RkUkAALa21fX1kZFJAACVlbbX15GRSQAAUlKRz8+RkUkAAA8Pa8fHkZFJAAAPD2vHx5GRSQAADw9rx8eRkUkAAA8Pa8fHkZFJAAAPD2vHx5GRSQAADw9rx8eRkUkAADIygc/PoKBhIyNVVZbW1q+vekVF0tLj9fXr69K5ufv7/f/////v4OA="],["0",0.727,"ABJDn8/KmzwLAA9hzejg4unJVwc3vOakWFut6rcpfOW5MgcHPcXlbbThfgoAAA+L6KbK1VwDAAAEZ+DB1M9LAQAAAlbZzdXOSAAAAAJT2M7O01ICAAADXt3FvtxqBwAADHbisJXonRwAASeq6IRS1dltMDR439BEG4/i26qx396EFgAlj+r+/uaFHAA="],["5",0.645,"FNH5+fn5+fn5ryPp9tbIyMjIyIs7+N1dMDAwMDAgXP3MIQEBAAAAAIH9xD1la0MZBACa//31+/r1zmIJVuDVrqK96f3oUAdIOBUKIV/Y/sMAAQEAAAAHivPwAwQAAAAAAGbt9kxaDQAAAA+W9t3a5YVALj+G6PyCmfr128/b9fypHRhy1v3//dp7HQE="],["4",0.763,"AAAAAAVu4acRAAAAAANG3f+wEwAAAAIutP7+sBMAAAEbkfLj9rATAAAOauzKieqwEwAFS9zbVFvqsBMAMbroeAxZ6rATAJrurCgOYuyyHw7h+tSysc755regsevs7Ozx/fvu1Cg5Ozs7fu7DSTUAAAAAAFnqsBMAAAAAAABZ6rATAAAAAAAAWeqwEwA="],["+",0.924,"AAIbfrqydhMBAAACG366snYTAQABAx6Y49iPFgIBCgwjm+TalB0KCXqAksvv6saPgHt8gpTM7+rIkYF90tzt9vj39ezc1eXv+vz+/vz57+heYm+88eq2amFeWl5sufHqs2deXBASJ5zn3pQgERAAAhyW39WOFQEAAAEWYIqEWxIBAAABFmCKhFsSAQA="],["8",0.778,"IYTU///++o1IA1+r4+DL0fS9cx6s2/W6ipnr+Ko+xObnVyJBwva3V6fY64BWbdHtqEVnuvfp1tz73IYaXrDw+vb3/sl4GHq97ODV2vHPiDHl8ed1QVbB9s2J6/LeRh85pfLVnOnx3kMjPqLx1Z3B5Pvk0tj5/LhcZaPX8Ovq77d1Kxtvuvr++Oh/QAM="],["5",0.76,"VKPr6+Dg7e6+g1+q7OLQzdrbr3l9s+/currDu49ml7/mkVJMQy0eGKTG56d4gmU9Hguyze7m2/DcnVAYYKXYtrTN39+3g0SAq4uIpMfoz6MAAAUOFx5s3OPVJTI1ExgofuHj0ldscTgkSpni2My+0uTQvdLp672UgbXh5dfe7MuLT1CT1O7l4+apYSk="],["0",0.854,"Cj6c2PLy4LBUDBtnutve2N3HeilPuu/uwLTp88pthdfhqTs2ktPhqqPnuncGA1yp78a77KhbAAA+lPLYxO2aTAAAMYXv3sTtmkwAADGF79687aNWAAA5j/LYo+i6fBEJY6rwxonb3688MZrU5a9Tvufvz8jt7M5xIme/5vn27Mx3MBI4mNj+/uSrSBM="],["2",0.96,"KHXCxKKqt69eJ1ONx8ijpbq7ZzDL5Orwp5/e6JJcvrysq2VqyuKUZWdgTmAuSsXfnGMiICpVLF/X5qtjAQQ5UFmk5seEVAAKQ1pnsd6rclUCL4WYp8aLOS9JEFellqOtaisuSFCd07udlmI2UmGgyfLvz7u/tLia1u3//+zL8/rdrOHw///swev91p8="],["7",0.672,"rs7u7u7u7urby6TB3t7e4efq2MeDnba2ttjo8dzHOjw/P0WX1vDDlgAABQsarOXcj14AAAUMLdT1z3M/AAAZQXnq85w0CgAAGlKP8u6IJAMFBTGg19G6TA8ABQg/xOzImTEHACszYNv5nF8QAwArS5fz+nkwBAAAUoG62tBRGgAAAFWR097FNw4AAAA="],["6",0.889,"FSw8nLy6lDQJABwyUrW9qnMlBQAlO27axp5MEgAAM2Or4a6RUBADAF+V0+jCtYVUNhuJwOnj6/fSsHMxteHtwrauw+e8e7/f36GUhKzs0Zeurp1PUTdiusmoqq6ta0s8d7fDqJSfrIBUSoSsspZYicnevbvaxZ1XKWCmw7Out5ZrLAQ+i7a5sKJyQws="],["1",0.617,"V23G4vnxr2UJAJKi3O368a9lCQDm7v////OwZQkAtbi50/jzsGUJAG90kL/287BlCQAEC1mj9POwZQkAAAhXo/TzsGUJAAAIV6P087BlCQAACFej9POwZQkAAAhXo/TzsGUJABsja6719bp4IxvT3/r///v7+OPa3Oj///////3p4Nzo///////96eA="],["4",1.044,"AAAjQT/F8K5LBgAFMlp01PSsUAoAC0V5tuj5qVYPAy2F0crl5oVYFApTpOXC19qDVxIZltP1rrzGiVUPeM3Xz1K1xJpPCKji3cpXucmwYx3w9u3jx83d67Bv2PT59ubT8PG4g7vg7fDl1vnvtoYrR2F1Xtb3xoVQEyA6UzrV9blsNwAAGzgd1PSuWCQ="],["9",0.72,"Gkut1+7v69BwPFB2w8/W2uTdkGm60/jeo6vj9eLK1NjbeDE1guDq5uTmxVwKD2TI8vDk6MxoDxdxzfPvuNL01qes2vPq3JW46uzKzfH348waRqXT3t/4/ruRDx5UZH/I9vSYXgAAAARBq/PmZCQAAAAcgNP1sjMHAAAGQ77wy3EaAAAACGHa8bxPCgA="],["3",0.804,"webz2szQ7OmkjbvQ3tLB1e7eiGarrbm+u+Hw0VorSDtIj7juxV0YByUqYaDJ7qVOGgMgTbDN6+qifDEJEEq7ztzh1+GVaQk6nK66vMzyt5AABBAjKR6H4uXTTEg+Mh0YhNjh15yVclgqKpDZ2c/AzNXGlKHo68OdgaLr38fN2dCBSlqL6N/V1dPAXBc="],["%",1.182,"Zby9dS4whZY8A3upqoY0QZODMQKuiI+uUXLBbBQBtXyDtF2ltUcSBL+aoLZ31pw1FBS1vcKrkeN7LRcXb8G8kcPGdZaPSFmmo4/PtIGuqVwODiSK5Xi4tLemCQo2pMVsuJGbqwAKU8CUVrFtdKIAFHy4YUiuiImbA0CdiSkqhq2yeARPrXMgJXO7umE="]],
  I = [["vitality",0,1.1953,"AQAAAyQIC4aKIS73pic2/m0ZI+EPAwRKDQMERGYYIt2lKDf+jiIv+ScIDIwBAAAEIAcKe8swQv72Y3D+9WNw/vEqQ/2WIzD0jyEu8vVSYv73eoH+8CxF/s4vQv4hBwp/hh4q7vNfbf72hIr+7jFJ/esXNf3sIjz97kdZ/veQk/7vSFv96hc1/e0fOv2GHCrvuic5/faJjv7sKEL96xg1/eoYNf3qFzX99X2E/u9DWP3qFzX96Rc0/ekWNP2yFy39tBgv/e47Uf3pGDX96Rc1/ekXNf3pFzX97kJX/ekXNv3oFzP96Bc0/ekWNP2sDCb9hwcd++cVNP3oFzX95xc1/ecXNP3nFzX95xY0/ecXNP3mFjP85xY0/eQUM/2BBhz6NwUNr8wKK/3nFjX95hY0/eUWNf3lFjT95RYz/eUWM/3lFjP95RU0/cUIKf40BQ2qBwECJ3EFGfDXDi/95BYz/eQVM/3jFjP94xUz/eMVMv3kFTL90Qst/W0FGO4HAQIkAAAAABIDBVmVBSD92Q8v/eMUM/3iFTL94hUz/eMVMv3TDC39jgQe/BADBVIAAAAAAAAAAAAAAAAcBAh7mwQg/tgPL/3iFDP94hQz/dIMLf2TBB/9GAQHbQAAAAAAAAAAAAAAAAAAAAAAAAABIwQJjKIEIv7SDC39zQos/ZgEIP4cBAh5AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAicFCpaWBB/+iwQd/R4ECH4AAAAAAAAAAAAAAAAAAAAA"],["wisdom",0,1.0426,"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACwURRGJGl++BaqHnIxoscQAAAAEAAAAAAAAAAAAAAAAAAAAAGBEfTA8JFz4AAAAAAAAAAAcCDTlxUcL4ybHn/SwhN4QAAAAAAAAAAAAAAAACAAMbnoTN+1s/pOsAAAACAQADDwEAAgooFVejpH3x/KOH0fsHAg0/AAAAAAAAAAAAAAEFKRdToRoMO4MBAAEJg22h5kUvecYUCSlpjmbv/KR99fswHV6uAAAAAAAAAAAAAAAABQEJLgEAAg4BAAEIRi2E1ykWWq8WDC5um3fz/J139ftPMZruIBQshgAAAAAOCBVArJLc+zAfXKIAAAAAAAAAAgAAAAE4JWetsZD2/Zl09fxRL638f2ai+RYOHlYIBA8zUzaj8BgLN34AAAAAAAAAAAcDDTeTdNL5qIf2/I5r8vxEJJ75Y0mX2aqSyfMdEipoAQACDgAAAAAAAAACEQkbVIRqr+e7nPb9lnP2/HJN5vwtFW3NHxFAh5148/21lO78inKs63FghsaGcZ/hvaDm/b6f9v2Xdfb8fVjs/VUxyP0QBiVxAQACFEEmjd6HYO/8qIb1/Lmc9v20lfb9oX72/Yxn8/10Tun9WjXS/SoTY8sBAAEJAAAAAAQBCSw5HoXgXDfV/WpE4P1wSeX9aUPh/V441v1ULsX9LhVq0QIABBsAAAAAAAAAAAAAAAABAAIUGQs4hjYcgN5CIp39Ph+W/DEXdNcTCCx4AQABCwAAAAAAAAAA"],["force",0,0.6424,"AAAAAAAAAAAAAAAAAAAAABELBU6tlFT0q4co8g8JAUkAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA3RYH9/mrij9+M9L/W9QEdkAAAABAAAAAAAAAAAAAAAATT4iqVRKNpciGg5nBAIAG2hFBOHJjAv97sJA/WVECtsEAgAaIxkKZ1M/EJZHMQmokm8e9em9Sv3uxUT9o38j7hwPAYl2TQbleVIJ5B0RBIqmjU7v7MJO/dyjHv18VAnzKhoCh652B/23ewj91Zsa/VY5BclWQxm7SzEFuGFEC83XnRz9tngG/aZvB/0lFwKBAAAAAREJAE89JQCYQykBpXdSDe6bein4jWUS+HJQEO1EKAGkPSQBlxAIAEwAAAABAAAAAAAAAAAAAAAAAAAAAAkEAEOwghj9lWQH/QkEAD8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA8JA17NpTn9qHMI/Q4HAFkAAAAAAAAAAAAAAAAAAAAAPy0Sy5R9SeahlG7moZJp5sWqXfn0xED946wm/b6ULfieeiblnnol5YtmGuU7JQbJAwIAGT0mAaWodhr8zpci/eiuJf3tryD97K4h/eOpJP3BiRv9lWEJ/DUfAaMDAQAYAAAAAAAAAAAPCABNZDwB3atsA/3OjRD9wYQQ/ZZcA/1YMwHcDgcATAAAAAAAAAAAAAAAAAAAAAAAAAAAAgEADywZAJCLVQH5ekgB+SgWAI8CAQAPAAAAAAAAAAAAAAAA"],["intelligence",0,0.8477,"AAAAAAAAAAAAAAAAAAAAAAAAAAA3HAOAUS8JngAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAAkTBABTAgAACgAAAABmSSWylFsJ4gAAAAIAAAACCwEAQAEAAAoAAAAAAAAAAAAAAAOKZy/fdkAJywkAADW+nlT3030C/QsBAERfSCW0hVQS5AEAAAcAAAAAAAAAAB0QBlvWuWf84oMR/XNRKOr3zE/9+I8B/XUpAOvrwk39z30L+hsIAFUAAAAAEQgCQ8aoUvb4qSD96YIS/fPEQv33mAr895IR/fBnAf3wewz9+Lkb/ch3DfcUBgBJhWw21vi6Pf34aAH9+KkY/feQBPz4hgH9+KYh/firIP34awX9+HkJ/fjPV/2MQgXc0Jws/fiaDP33UAD994wG/fiJA/34ihD9+IYC/fiiDv34qBT990sB/fjNQ/3Vdwr9zGYG/fiYCv34dwb9+JY1/fi8Uv34egz9+HEA/fiGAf34igj9+GwF/fi4Fv3PVAH9gCIA3/N0D/34y3j9+L5m/fiFF/34YwH++FwA/fh5AP33gAL9+JQE/fJoAf1/HQDhFgQAVsA9Avv3dQv992gC/fhjAP34YQD9918A/fdRAP33SgD86UAA/LAnAPoVAwBVAAAAAB0FAF+tMADw8U8A/fVXAP32WAD98VEA/edEAP3UMAD8jx4A7RoFAFwAAAAAAAAAAAAAAAADAAAeOgwAiHQYAM2NHgDuix0A7W0XAMo0CwCEAgAAGwAAAAAAAAAA"],["chance",0,0.7331,"AAAAAAAAAAAAAAAAAAAAAAACAxYtUGDrOGJ09AACBCIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAggWH6NnstL9bbvc/QwcJq8AAAADAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEBxIajFuatf2V3Pf9cMz2/WGivf0IFR2VAAABBQAAAAAAAAAAAAAAAAACAxgTJjCzZ6nE/aHh9/297Pf9csz2/WzL9v1nq8f9FCgytwACAxkAAAAAAAMGLSpJWN6AyOT9sOf3/b3r9v246ff9asj2/WnI9v1qyfb9csPl/StLWuAAAwYvGjRB1H7O7f256ff9vev3/bzr9/2V2/f9Zsb2/WfG9v1ox/b9aMj2/XLI7f0XM0LWT4ig/Zbd9/296/f9vev3/aTh9/1ox/b9Zsb2/WfH9v1mxvb9Zsb2/WrK9v0seZ79VJ6+/XbO9/2X2/f9hdT3/WfH9v1mxvb9Zsb2/WbG9v1mxvb9Zsb2/WTG9v0dhLj9K3id/WfH9v1nx/b9Z8b2/WbG9v1mxvb9ZcX1/WXF9f1lxfX9Zsb2/UG17/0QaZf9Byg7zDSo4v1dwvX9Zsb2/WXF9v1lxfb9ZcX1/WTF9v1ixPb9PbLu/RSW2f0FJjrOAAMEJAgySdUbk8/9M67t/US38P1KuvH9Rrjx/Tew7f0coOb9EInJ/QYwSdcAAwUmAAAAAAABAg8CEBmCC0do4g5sn/0Ofbf9Dny3/Qtqnv0IRWjjAhAahAABAhEAAAAA"],["agility",0,1.4396,"AAAAAAAAAAAAAAAAAwYAPy9IF+tzpEP9dqhF/TRQGvIEBwBQAAAAAAAAAAAAAAAAAAAAAAAAAAABAQAUM00a5Mjqov3e9MP9oORl/ZzgX/0wTxfuAQIAHwAAAAAAAAAAAAAAAAAAAAAIDgF5psqA/eD1xP2a2mT9gMdO/oLKUP5srkD9ChMCigAAAAAAAAAAAAAAAAAAAAApPxXD1/K3/aLgbv1/yFD+f8hP/n/HT/53v0j9Iz4R0gAAAAAAAAAAAAAAAAAAAABCZSTqt+9+/YPLUv5/yFD+f8hP/n/HT/53wEn9LlUZ9gAAAAUAAAAAAAAAAAABABQ/YyLxk9la/X/JUP5/yFD+f8hO/oHHTP1xuEX9K1MY+gABABcAAAAABAcAUzlSIfBdiDf9f8dP/n/IUP6AyE/+gchN/YLHTf1hqjz9UYEu/TROG/AEBwBURmEt7d70wf2q43f9g8pP/X/IUP6ByE39g8hN/Xe+SP10ukr91vK2/a3iff0tThftmcJx/aXecv1/x07+f8hP/oHITv2DyE79fMNK/V6kOf6f1nP9p956/X/JUP5YlDX9gsNP/YLKUf6AyE7+gchN/YLITf11vEf9XaQ5/lieNv6HzlL9gcpR/n/JUf5VmDX9S4Qt/W63Rv12vUj9brZD/WKqPP1YoDf+WKA3/VacNv5Znjf9eMFM/mqzQ/08ciT9FSkK0EB5KP1Bfyr9Pnoo/T12Jv07cyX9OG8j/TZrIf02bCL9OnIl/TlwI/0SJAfQ"],["damage_percent",0,0.5632,"AAAAAAcBAEdTQQf9xLxw/cS+iv3EvYH9xbpo/cW2R/3Fsyz9xrMk/cSdHP1UNQf9AAAAABAEAJ2kkwz9+POd/fjpYP353RT9+dsD/fnbA/752wP997kC/X5EAP0NAwB+AQAABh4MAOvn2jP9+OZK/fjbA/342gP9+NkD/fnaA/70rQL9ejsA/AwDAHMAAAAABwEASVpIBP345Bj9+NoD/fnaA/352QP++dkD/fGfAv5zMwD7CwMAaQAAAAAAAAAAEAQAoaaTCv343Aj9+NkD/fnZA/342AP965AB/W0uAP0RBACsCAIATwgCAFAIAgBPIhAB7+zWC/342QP9+NgD/fjYAv32ywb97MAP/c62EP3NtQ79y64M/cB7Cf1ULQL9UTkD/cCDBf28eAH9uncB/bt6Af3wyQv9+NYC/fjWAv33yAL93ncB/VolAPEJAgBbCAIATgkCAFMIAgBQDAMAfmBNBf344Rv9+dcC/fe/Av3GZAD9NxUA1AQBAC0AAAAAAAAAAAAAAAAAAAAADwQAnLipJP341gX99rMB/Z1NAP0aCQChAQAADgAAAAAAAAAAAAAAAAAAAAACAAARNiUF8vbcGv3qogH9aDEA8QoCAGMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKAgBqkHwT/cuIAv02FwDOBAEAKwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAfEAHMiF8H/BUHAJUBAAAKAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"],["initiative",0,0.8072,"AAAAAAAAAAAAAAAAHggqjLRRy/+gVLL8MRI+owIABBQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAANhJEq8lF7f/RV+//12/s/1gkatkDAAYjAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFAIfhLg63f/DPun/xD/p/81O7f9cIG/cAgAEGQAAAAAAAAAAAAAAAAAAAAAAAAAABgAKPHgbmP+/O+T/wTzm/8A85v/DROT/NxFHugAAAQMAAAAAAAAAAAEAAQUBAAINAAAAASsFPbqlKMv/vjrj/7464/++OuT/qjrJ/xACGGoAAAAANRJDqYhBnPWUR6n+fDeP6UkYW9NcEXj/qCjO/7k13v+7N+D/vDjh/18dduQBAAIMVRZt6Lk23/++OOT/vjjj/8E85v+zOtX/oCrD/6Mky/+vLtb/uDXe/6Qxx/8NARVrBwALPlYOceyeI8T/rCzS/7Qw2v+1Mdv/tDHb/68t1v+nJ8//qirQ/7Mx2f87Dk7DAAAAAAMABR4mBTakZhGF+o8atv+eIcb/pyfP/5Mjtv9vHIv/bBuI/5UiuP9lF4L7AAAAAAMABh8uDzqQbCSD544prf+rLdD/kSG1/18cef+8PN//uTnc/1ENbf9qE4r/AAAAADUPRbi1N9j/qCnO/5whw/+OF7X/Zg2H/3gcl/91G5X/YRN//2cRh/9SC2/5AAAAAAMABR4bAyeENgdKtT4HVMQ3Bku4IAMukiYEN7hzE5T/fxWi/1kMdvUQARhr"],["action_points",0,0.9967,"AAAAAAAAAAAAAAAAAAAAAAAAAQYyVGvHM3ib7AABBRwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA4bK3mGzeb9Rbn0/REwTqgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIJLXKftPRgv/f9QKj3/TaH0f0CCBROAAAAAAAAAAAAAAAAAAABCgEFEEkeMkOQTH+X4YPR9/05oPb9O5b2/UCS9/0qYKjqEytLmAIHFFQAAQMRToSd8ILP5f1vzPf9T7T3/Tye9v07k/b9PYv2/T2E9v1Af/b9RX32/Ut+6/05XKz4HGWN30C69/02ofb9OJn2/TuR9v08ifb9PYD2/T529v1Abvb9QGf2/T5b2P0fL4btAAMKMCFxp+09off9OY72/TuG9v09fPb9P3H2/UJq9v1CYvb9PVTc/SMwkvMBBRBBAAAAAAEHEUUugsb6QIv2/T559v1Ab/b9Qmb2/UJd9v1GW/X9LDeq/QIHFlMAAAAAAAAAAAAAAg40dbL7QHr2/T9s9v1BY/b9Qlr2/URV9v1GUfb9Nzmw/QABBiUAAAAAAAAAAAACBys7esr9P2v2/T9g8/02SdL9OEPN/UhO8f1HR/b9STzL/QAEDUUAAAAAAAAAAAAEDkhDet79OFPZ/Sk5q/0UHWHGEhlWtTAupfxQPtz9ZETj/QMHGmQAAAAAAAAAAAAED0wpSKH7ERxWtAEED0QAAAABAAAAAAADCjMUFEymPy6k+AYJIGsAAAAA"],["movement_points",0,0.9868,"AAAAAAAAAAAAAAAAAAAAAAMHBCmAmVTgc5o06QULBTQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwcEKIOcVuHB6mv9pNtG/WmWMegECgQxAAAAAAAAAAAAAAAAAAAAAAAAAAADBwQng5tY4MHoc/2W1EH8kNJB/JrYS/1vmDvmBAkFLgAAAAAAAAAAAAAAAAMGBCaCmlvfyOqK/ZPTQfyM0UH8hM5C/H3LQvyY2Fz9bZZG5AMIBCsAAAAAAgYDJn6YUt6/53P9ldNE/IrRQPyCzUL8eshC/HHEQvxov0L8gtBY/U6GN+ICBgMpf5lS4bzoaf2R0kD8i9BC/IHMQvx6yEL8b8FD/GS8QvxZt0L8TbJB/Fm+S/0yeTDiibBJ86bbVv2IzkD8f8pC/HjFQvxsv0L8YLlC/FKxQvxFrUD8PKZA/DaXPf0ibC3zCxMIR36rQfKO0Er9dMRC/Gq/QvxeuUL8ULFD/EKpQPxDqUn8MZU9/RphKfIDDwdGAAAAAAsTCUhgnjjzasBE/Vy5QvxNskH8QKhA/DSfP/w6mkn9IGcw8wMPB0cAAAAAAAAAAAAAAAAHEgdJR5U281W6Rv0/qkD8M58//DKXRP0XYivzAxAHSQAAAAAAAAAAAAAAAAAAAAAAAAAABhIIST+SO/NIs039MJVF/RZiLfMDEAdKAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAYSCUg1kELyG2oz8gMQCEkAAAAAAAAAAAAAAAAAAAAA"],["range",0,1.3722,"AAAAAAAAAAAAAAABAxIRZiBsZuc0o5n/NaWb/yNya+sEFBNrAAAAAQAAAAAAAAAAAAAAAAAAAAELKyiUY7+2/zzTx/8syL7/K8e9/jnRxf89uq//CywqlwAAAAEAAAAAAAAAAAUZF22Dzcb/U87H/xC1rv4NqaP/Daii/hG1rv4iwbj+O72y/wUYFmwAAAAAAAQEJjyWjvNFyMH+ELWu/gd5dfUBHByIARwcigh7d/cRtq/+HsC3/yuOhvMABAQkE0I9pS3Ivv8RtK7+DaWf/gEWFW8AAAAAAAAAAAEYGHoOqqT/Ebav/izHvf8PODWfLZyT+RO2sP4RtK7+CX97/QACAhIAAAAAAAAAAAADAx4JiIP+EbWv/hO4sP8qk4v3FpaQ/hKzrf4Rsq3+CHNw+QAAAAEAAAAAAAAAAAABAQoNhYD+ELOt/hC0rf4XlpD+A05M3hCvqv4Rsqz+CoyI/gAEBCYAAAAAAAAAAAAGBjYZopz+EbOt/hCvqf4CS0rcAREQZQeHg/8Rs63+EbGr/gs5NqwAAQEJAAEBDRRJRbkXt7D+EbWu/geGgv8BEA9gAAAAAwEwLrwKnZj/EbOt/iGxqf4hcWrmIXRt6SG2rv4RtK7+CpyX/wEtLLYAAAACAAAAAAADAxoBQT/aCJWR/xCwqv4Utq/+FLav/hCwqv4IlJD/AT081QACAhYAAAAAAAAAAAAAAAAAAwMcASwrugJraP8GjYn/BoyJ/wJoZv8BKCexAAMDFwAAAAAAAAAA"],["summon",0,1.5146,"AAAAAAAAAAAAAAAAAAAAAAUCASGQbknllmAt6gYDAScAAAAAAAAAAAAAAAAAAAAAKRsOazAdDXkJBQItd1EszoZRI935olf9+H0g/YlPIN54TCTPCgUCMC8eD3YtGgtxtntI8sdmIPlzTSvK+aBW/fl5HP34XgP9+F0B/fl8IP35fyX9czwTyseFTPm6XBr02lMM/fdgC/3ecCL9+FsB/fhbAP34XAD9+FwA/fhbAP34WgH93WgZ/fdoFP3aSQT9yzwA/fhVAf34Xwb96k8B/cYzAf33WgD991sA/cYzAf3qTgH9+F4G/fhUAf3KOgH9fx0A4/hTAP34WAD9qjUB7yAHAI3vVAH971MB/SEHAI+pNQDt+FYA/fdRAPx7HAHiCwMAVO9LAf34VwD9ii4AygQBAC3mVAP951IB/QUBADCKMAPI91MA/exHAfwLAwBUBAEALMEyAf34UgD9oD0H3w8IBFPwXAj98loD/RAIA1WgQg7f9U8A/bwvAf0EAQAsAAAAAUIOAKvvRwD98WER/ct/Qv30VAT99VUC/cxzMv3vayT97UYB/T8NAKoAAAABAAAAAA0DAEXFLwH97EYB/e9OBv3sRgD87EYA/O5OBv3nQQH9vywB/QsCAEMAAAAAAAAAAAAAAAQ2CwCboiUB9dEzAf3VNwD91DcB/dEzAf2aIQHzMwoAmgAAAAQAAAAAAAAAAAAAAAAAAAAAHwYAbEMMALNfEgDPXREAzkIMALIcBQBnAAAAAAAAAAAAAAAA"],["critical",1,1.176,"AAAAAAAAAAAAAAAAAAAAAHlAO9zmbWb95i8p/ZoJBfwCAQATAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIwrJeL2IBz99QoI/ZkDAPwBAAAJAAAAAAAAAAAAAAAAAAAAAAcCADQPCANKAAAAAHsMCNH1AQD99QEB/nwDAOkAAAAACwUCNg0FAUkAAAAAAAAAAAcCADKNeCzxCwYCPGkJBr/1AQD+9QEB/l8DAMsJBAEwk3oy6QsDAEsAAAAAAAAAAAEAAAuwjyD7mpBW6FwJBc31AQH97wEB/kkEAM2WjFnkvpQm/QMBABoAAAAAAAAAAAAAAACIYQHb+OVp/ZNQJv32AQH+5QEB/YdVJ/3332n9kF8B5QAAAAAAAAAAOiwNmXFjLM6+pkL69cEY/ahpD/3dAgL9wgEB/aV4EP3ytxT9wJ0i+3FcEtA2JwWXPycFpM+hKv3w1l7999o7/al4A/2sAgD9mwIB/bWMBv3331r979mA/cufQf1AKAipAAAAASIRAHaoYAD64J8I/buKC/12Qi39diMM/cSNBP3cmAf9pF0A+iEQAHgAAAACAAAAAAEAAAh9ZB3e9dI3/atZL/33RT/99R0Z/Zk5Av321S/9bFEK0gAAAAIAAAAAAAAAACodBX/guDb9pWEB/YMSA/rjBAP90AEA/WEUAPmuawL92bEe/RsQAWMAAAAABQEAJGdEBvE/HwCwCgIARxgDAGtEAwC/QAMAvQwCAEwNBABTSicBvFo6BOQCAAAO"],["damage",0,1.1308,"AAAAAAAAAAAAAAAALSERwgQBATsEAABFQTQWxQAAAAAEAgE3AgAAKwAAAAAAAAAAAAAAAAAAAAAAAAAAW0QOu1tSIMsuJwiZim0T7AIAACFkUyfjBAAATQAAAAAAAAAAAQAAHSsfBrQEAQA6RjAApd7BHf2MfRf7sIQI/UtAD9K0jxn9AgAAIAMAADECAAAwAAAAAlo9B8izmyT7VkAG5/jIFf324Sf94K4k/d/GIP2RYQL7OjEJrIhtEvsKBQFeAAAAAwUBAETDgRD99eNW/fjNH/3562T++Ods/vjPM/3iwzP998wu/U0tArwAAAACgG4w84x2Gu25fAn8+LQf/fnvgf759Kn++fe6/vjtev741Eb94Y0F/XZbDedxYSHaJhgAkbN7Bfr3sBH99swd/fnpaf75+L/++fi//vnuhP741iL99rgX/dKODf09JQGyAgAALUc8D9XnoQv99bER/fnsdf749rP++fa0/vnuh/71vRr975QG/UMxCdsBAAAXUkMS+KqADf3XoA/9+OQ8/fbJMv344lX++Opu/vbAI/355D/95K8V/bCFEf1AMw/nAQAAHSIaB6TgxTD986AN/e2GAf34xij9+NFB/fCNAf3njwj98Moh/TsxC8wDAAA4BAEAQXxiEvpvRAPaIQ8ArLd1Af3Fiw7915oV/bF0Af0RBgCsVDABv3hdD/kHAwFZAgAAJgMAADsAAAACBAAAU0wwAdpeRQXNfl0L4zQhAbAJAwBsAAAAAAEAAB8BAAAc"],["damage_neutral",0,0.6393,"AAAAAAAAAAAEBQUyS0tMl5CQkdi2trf6wMDB/5ydnfA3Nzi9CgsLZwAAAAkAAAAAAAAAAzAxMovOzs78+/v8//r7+//b29v/enp7/8LCwv/Dw8P/JSUm/yAhItUBAQEqHR0eeeTl5v/6+vv/+/v7//v7/P/Gxsf/VFRU/7Kys/+7u7z/CwsL/xYWF/8ZGRrdZ2hq1Pj4+f/6+vv/+vv7//n5+v/e3t//urq7/4SEhf8cHB3/BwcI/wcHCP8ODg7/UFFTxvDx8//4+fn/zc3O/z0+P/8JCQr/CQcI/wgICf8ICAj/BgYH/wUFBv8DAwT/BgcHTqWmqfvt7vD/emtN/ygjE/82Mir/emgy/0BAQf8oIRP/CQYF/wMDBP8BAgK0AQAAGUQ1EuiTkH3/gmxC/9y8Hv+bixj/uYwN/2BVFP+thxn/BQEC/xgTBugKBgFTAgAAJxwOAYnLlRr/zLQ7//vRKP/77Ff/+N9n//rXMf/Nqi7/xaAi/3NRCd8DAAA4YVAdx7iLEv7nog//+r8Y//vueP/7+Lj/+/nA//vyjf/61i7/8qkP/7+HDv9qUhTeMCcLiodqEOzspgr/+ckl//vlW//78Iz/+/Sb//rjYP/50i//9KMM/5FsDvMpIQl8AwAAP0c5DdDQqSL/voMN/uGEAv/3viL/+Mw8/+qMAf+tcQn70KUY/2ZSD+sFAABeBAIAOCMYA2oFAgA7BAAAWV88AdhlSAXRjmgM50gvAbYKBAByAgAAKRUOAlcGBAE8"],["damage_earth",0,0.6393,"AAAAAAAAAAAAAAAAAAAAAAAAAABCNyGAnHso3gcEACIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAARDQUxLigcWQcEAR+UaQ/n5rY0/yscA3QXEQVBKh4GXwAAAAMAAAAAAAAAAAAAAAAiGAZe2agy/8mcKfk8JQK1clAN1X9iItfYpS7/flgL2AAAAAIAAAAAAAAAAAAAAAAAAAACJxcAZVEzAp5jRAvak24b8Vs9CLtGKwGQCgUAJwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAA9Lg+EhFsL+AIBAA8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAANCAM6TDkU5WpdNeOOdjj5fWQc/7GJKOtjTB3iGg8DoQAAAAIAAAAAAQAAGTkqB6ceGQVhQiwAtN28Hv+kkRn/uYwN/4JqE/+thxn/BAAASRcSBFkKBgFIAgAAJxwOAYnLlRr/zLQ7//vRKP/77Ff/+N9n//rXMf/Nqi7/xaAi/HNRCd8DAAA4YVAdx7iLEv7nog//+r8Y//vueP/7+Lj/+/nA//vyjf/61i7/8qkP/7+HDv9qUhTeMCcLiodqEOzspgr/+ckl//vlW//78Iz/+/Sb//rjYP/50i//9KMM/5FsDvMpIQl8AwAAP0c5DdDQqSL/voMN/uGEAv/3viL/+Mw8/+qMAf+tcQn70KUY/2ZSD+sFAABeBAIAOCMYA2oFAgA7BAAAWV88AdhlSAXRjmgM50gvAbYKBAByAgAAKRUOAlcGBAE8"],["damage_fire",0,0.6687,"AAAAAAAAAAAAAAACAgAADAAAAAAUBwBNg1YVyAAAAAAAAAABAQAABgAAAAAAAAAAAAAAAAAAAAADAAATlWwt70AeAnp3XTO52IwT/RoJAWCYcy3OIgwBbQAAAAAAAAAAAAAAAAIAAA51XSu397M4/8x+Hv7zujr/+5AH/85aA//6tCj/uXEL5hgJAD4AAAAAAAAAAFdCG5n6uDv/+3EF//uiEP/7iwP/+5wW//ukF//7aAb/+7Q7/7JsFuwDAAAUAAAAAI1NC8/7nAz/xkwD//OXJ//slSH/rFcE//uQBf/6eQn/+qAY/+N6C/8IAAA7AAAAADYNAH7oZQz/kWcg/5d2K/+TTgj/lHAX/9phAP+QYB3/nD4C/4AiANQBAAAIAQAAGk02B9ySXhP8fEMD//XLGP/Jth//z54W/6eOGf+qfQz/XB8D9048CrULBgFhGRYOVx8SApC8fBD/89BB//vaQv/772//++2F//vbQv/kx0D/67Ui/1EyA9wLBgJRVUUWobSIEvP2rQ//+bkV//vraP/7+cD/+/nA//vxi//5yh//+KsP/86SD/1rVBW6NCoLpo5xEfLmpw3/+tUq//rhXP/77H//+/KR//rcXP/62zT/8asP/45sD/MsJAqSAwAAMk9ADs7PpiH/s3cK+96CAf/0uh//9sg4/+eLAf+iZAf2yp4W/25ZEOoFAQBUBAIANx0TAmQDAAA0BAAAVVw6AddhRgXQi2YM5kQsAbQKBABwAgAAIQ8JAVEGBAE6"],["damage_water",0,0.6834,"AAAAAAAAAAAAAAAAAAAAAAAAAAASJC2PToae9AADBScAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAg8dJXZys839ftP4/zpleNQAAwUmAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQITKEZUtI7M4/+77fr/gNT5/2/N+f9Tj6nvCRIXWAAAAAAAAAAAAAAAAAAAAAAeOESpmNz0/8Du+f+r5vr/acn5/2nJ+f9qyvn/TZKy+gAEBzUAAAAAAAAAAAAAAAE4bobpb5im/4rK5P9jtd7/TXaF/2jI+f9jv+3/QKre/wELEnIAAAAAAAAABQEAABgPNEmvZW5O/4CGS/9Vbl3/lXwh/1SavP97dkb/ED9a/AAEBzoAAAAAAQAAF1A3B9t3ZxvWVkcQ/vnMF//ZxSP/16cd/7aiH/+jdAj/Li0TzFxJDLcMBgFmLSkZbS4hBpe6dgr/+tJB//vfTf/78Hz/+/CQ//veTv/w1Eb/8bMg/1MyAtsdGAlhRDQKj6N6D+3yqw//+boV//vrZP/7+sH/+/rB//vxiP/5yB3/+KoP/8CHD/hbRhCoNywMtZR1EfrnqxD/+9kt//rdWf/763j/+/GM//rXV//63jb/768S/5FvD/YuJQqhAgAALVVFD87KoSD/q28J99yBAf/yth3/9cU1/+SKAf+ZXQXxw5cV/nJcEOoFAQBQBAIANhcPAl8CAAAtBAAAUVg3AdZeRAXOiGQM5UAqALEKBABvAQAAGQoFAUsGBAE3"],["damage_air",0,0.7148,"AAAAAAAAAAAAAAAADBQFYmuHTuivz4z/mNNi/3auRv8sRhe/AgMAJAAAAAAAAAAAAAAAAAAAAAADBgBHh6tk/s3xqP+Q1V7/gMlQ/3/JT/95wkr/Ij0RzgAAAAIAAAAAAAAAAAEDACMJEgGnjc5Y/4fQVP+AylD/gMpP/4HKT/91vkf/MFob/wMGAE4AAAAIDxkHb5Wydvuo2Xz/hMtR/4DKUP+Cyk//erxJ/3i/Sf93u07/t+CR/43EYP8tTRjWK0cYx4nOWP9/yE7/XWor/2WROv9cjDT/XVsf/1qgN/9okj//bqFE/3vFTf9KhS3/BAUATTdLFv8uUxrvVksJ77+pI/9zcBj/qoQM/0RUGP+khiT/IDYR3ShKF+QOGQaiAAAABUcwBrO8miH7iXQc7vvHFP/45DL/6sE1/+XGJf+sewf/c2YZxoNjDvQLBgFUXU8fsG1aEry/fwr/+8g0//vqZP/79Jv/+/as//vna//73Uj/8agU/3JWC95XSRWgEgoAWnZOBOnxpQz/+L0V//vrZf/7+sH/+/rB//vwhP/5yh3/96YO/5ReB/EjFAByNywMw45wEe/erRj/+9wv//nIRP/7417/++14//nDPP/62jX/77wa/5BuEPkwJQrCAgEAJGZTEdW3jRn7iE4D4dOAAf/lqBb/7rkq/9eGAf91QAHepnoO73tlEuoHBAE7AwIAKwcDAEUBAAASBAAATUYrAcVROgTCeloK3TEfAJoKBABoAAAABQIAADACAAAo"],["damage_critical",0,1.0493,"AAAAAAAAAAAAAAAAFAgFaJ9GQP2pOzb/qTEt/6EvK/0UBQNrAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAANQ8Mmvxzbf/8IB7//BoY//kVFP8tBAGcAAAAAAAAAAAAAAAAAAAAACYgCZUeGQqFKgsIn/wrKf/8AQH//AEB//YBAf8jBAGgHhkJgyYgCJcAAAAAAAAAACIbAYbt2yz/d10e//wJCf/8AQH//AEB//IBAf9zWhL/5tIX/yAYAYcAAAAAAAAAAAMCAC20nwz/n4oV//gIB//8AQH//AEB/+sBAf+eiQL/po0B/gMBACwAAAAACgcCVV5XGszWxR//ppQI/+wFBP/8AQH//AEB/9YBAf+nkwP/0b0W/15UEcwKBgFWmYgR/fTZBf/84wL/s58C/98CAf/7AQD/7AEA/7ECAf+3oQH/8NMB/+PEBP+Ldwr9BQIAOk4+AcG3mAL/x7EI/4YHAf+iAwH/nAMB/3oIAf/GrAL/qYsC/0M0AboFAgA4AAAAAAEBAA51aRfp48oK/3JYBf9nSwf/ZkoH/3JXBf/hxQH/b14C5gEAAA0AAAAAAAAAADMsCpLZvg7/gGAF//VrZv/8QD3//Dc0//AxLv9+XgL/1bgC/zEoAZUAAAAAAAAAACoiBI0jGgGEHwgEqfwYF//7AQH/8wEB/9cBAP8YBQGmIhkBgykgAY8AAAAAAAAAAAAAAAAAAAAACQIBTYAEAfeLBAH8hgMB/HgEAfYHAgFJAAAAAAAAAAAAAAAA"],["damage_push",0,1.1937,"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAJhUCqEswDdoCAQAZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMBkAqeqPGf82IgrGAQAADAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMBkAqf2LA//ajSf/IxQFqwAAAAMAAAAAGQwAoSEQAKYhEACmIRAApiEQAKYhEACmRSMA4f2GAP/9jg3/xHwj/xQKAokAAAAAx3kg//2sSP/9qkX//ahC//2lPf/9ojf//Zkm//2DAP/9ggD//ZAW/6ZjFv4JBABiy20L//2OGv/+jRb//YsS//2HDf/9hQr//YEE//1+AP/9fwH//YAB//2OFf+BSQv2zGUB//1+Af/9fgH//X4B//1+Af/9fgH//X0B//19AP/9fQH//X4B/+pvAf+TRgP+tVIA/99mAf/fZwH/32cB/99nAf/fZgH/4mkB//18Af/9fQH/73IB/6lMAP8TCACGNxgAzUUeANFEHgDRQh0Az0EdAM1BHQDMWykA7f16Af/0dQH/uFMA/x4NAKMAAAACAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALRUApvh2Af/EWAD/KRIAuAEAAAgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKxQAps1dAP8zFwDHAQEADwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHQ0AojoZANACAQAWAAAAAAAAAAAAAAAA"],["damage_trap",0,1.0203,"AAAAAAAAAAAAAAAAHCQsiQIFCDhNWmO/TmyG3gEDBS8eJy+VAAECFAAAAAAAAAAAAAAAAgECAyEBAgQflqq2+pSyyf6x1Oz/kMLt/4alvP6WvNv/BAgNVgABAxsAAQENAAECD2h+jvqhsbr/utnx/4q12v9Zfp3/U3eW/3Ofxv+Rw+7/g6K6/3ORqf8EBwxVAQIDIGyBkuTB4vv/TW2J/wUSIf8DDx3/Aw8e/wMPHf8tSGL/jb/q/12EqP8DBwpHYniL7bbc+v9sk7T/AxAd/2t5hP+1zt//o8Pb/2mHof8EEB7/R2mJ/5DD7/9VfaL9Lz1JpZ/P9v94k6r/VWyA/4+uxv93lrD/eZu6/2yQsf9RaoD/dI6m/36s1f8pRWDQZ4ah9pfH7/9afZ//RWWD/4utyf9uiaL/aoml/2uOsf8/X3//TXKW/3yp0v9Bbpv+ISs0jaDM8f9okLP/BBAe/zFKYv8pQlv/GzBE/y5NbP8DEB7/SWeC/3at3f8fOlPBM0NSvWOIqvyZyPH/WnmV/wkWJP8DDx3/Aw8d/wURH/9CWW7/fLDd/z1smf0dN1HMAAAAADxLV6CArdf/f7Db/4q02v9yka3/cI2o/4GpzP9tpNb/RXqu/y1SddwAAAAAAAAAAA8WHWQMFB1nYXuT4laBq/98q9X/UIa5/zZijv9Ed6b+BQ0VbAoVIH0AAAADAAAAAAAAAAAAAAAAEx0neAQIDUU2SFmvKkhm1QEEBzkNGieIAAAAAAAAAAAAAAAA"],["damage_spell_percent",1,0.7738,"AAAAAAAAAAAAAAAAAAAAAAIBAA57bjraf2kR3gIBABEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADMpDpDx5IT/8c4d/zUnBJQAAAAAAAAAAAAAAAAAAAAAAgEAFgQBACYGAgA3EQoBZMO0W/v75kf/+tkf/7+TCPwRCgJmBgIAOQQBACgCAQAYgWYO8tS4Nv/j0mf/9OeI//vjRP/72yD/+9kd//fTH//14zz/5M4w/8uqHv93WAz0BgMAKnRUAcnpsQb/9MMQ//rWGv/71hn/+9UW//rTE//nsgn/y44D/105AccFAgAqAAAAAAEAAAg3JAGX6sUd//rUFv/60hL/+tEQ//rRD//cpAP/KBUAkwEAAAYAAAAAAAAAAAAAAAAyKAiN574V/66ABP7zxhP/47AH/6h4Av7fqAT/NyYBkwAAAAAAAAAAAAAAAAAAAAAjGAN0FQwAVQkDAFfbwz3/yZkG/woDAFoTCwBTIxYBeAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAYCADnOtTP/wZIG/wcCAD4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAUBACzBpR3/togF/wUCADIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMBABy0lA3/qX0D/wMBACEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAAuGZAX5gVkB+gEAAA0AAAAAAAAAAAAAAAAAAAAA"],["damage_weapon_percent",1,1.0369,"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMkMj2rh6S8/4qpw/9siqT/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAARsnMJa90+P/o8nt/6HH7f96nsL/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFB8mgbbM2/+z0/D/nMPp/5K64v9bg6z/AAAAAAAAAAAAAAAAAAAAAAAAAAAKERdho7vM/rbW8f+YwOf/ibPc/1F8qv8RIzWxAAAAAAAAAAAAAAAAAAAAAAMIC0N5la73qczt/5W+5f9/qtX/SHKe/wwbKZoAAAEFAAAAABUeJnQNFBpeAAMEIV12jeuawuj/lL3k/3aiz/9AaJL+BxMdgAAAAAEAAAAAAAMGKnmVrv6Dobv6PFFi3pnB5/+QueH/aJXF/zRYffYDCg9XAAAAAAAAAAAAAAAAAAAAABIgK4h/pcv/gJ+6/3GXvf9di7v/JkNh4AEFCDkAAAAAAAAAAAAAAAAAAAAAAAAAAAACAxhCXnnvhKzV/3CPrP8XLULGAAIDGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQHNkJXact+qNL/MVN0+ISs1f9cdo3oAAMFKQAAAAAAAAAAAAAAAAAAAAAAAAAAgJy0/3afyP8kPljUAAMFJiA3Tb5rlcD/ChgjiQAAAAAAAAAAAAAAAAAAAAAAAAAAWX6i/z5ki/8ABAYwAAAAAAABAhAHEhx9AAEBCAAAAAAAAAAAAAAAAAAAAAAAAAAA"],["damage_distance_percent",1,1.045,"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQEAEhUOBmNDMh2Ub1ArxZlsN/ObaTH/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwEAIn5YLeHXlEv/zYU5/8V8Mf93RxjyAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAYDAUWfZSn/uG4m/7duJf9DJgu+AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwEAIXFKId2wayf/bz8T/phYHP8kFAaIAAAAAAAAAAAAAAAAAAAAAAAAAAACAQAabkgg2rNtKP9NLA3aBgMBQlMvDuYKBQFSAAAAAAAAAAAAAAAAAAAAAAIBABdnSinQtXAr/1EuDt0DAQAhAAAAAAQCAC4BAQAOAAAAAAAAAAAAAAAAAgEAFGdNLsy+ezf/VDAP3wMCACQAAAAAAAAAAAAAAAAAAAAAAQAABzwsG5VQOyKnaUwqzMKBPP9dNhHmBAIAJwAAAAAAAAAAAAAAAAAAAAAAAAAAVT4judaYUv/NhTn/xHw0/2E4EegFAwEvAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAfk0e7btwKP++cif/um8n/zshCrIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgEAG0UoDre8cSj/oV8g/zogCsIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMCACJ0RBb4OCAJwAIBABMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"],["damage_melee_percent",1,1.207,"AAAAAAAAAAAAAAAAAAAAAAMAAR1QHB22fi0u4RcEBoJ7KSnfeCco6gMAAR8AAAAAAAAAAAAAAAAJAQI7PhMUmW8lJdL6bWv/+0pJ/+hLSv/5OTr/9Ccq/yYHCX4AAAAAAAAAAAQAASeoTUzz+15d//tOTf/3Iif/9hgd//ceIv/2Fx3/9RYc/14LDrQAAAAAMRARiqo/P/n6TEz/9hge//YYHv/1Fx3/9hcd//EVG//oEhn/9BUb/4gLENwAAAAA1V9e//g3Of/2Gh//9hcd/+sSGv/iEhn/9Rcc/+0TGv+kCxL/8xYc/6wPFP07DhCX5C8x//UXHP/dEBj/9Rcd/+wUG/+cCRD/9BYc//MVHP+YCA//8xUb/8AOFf+tICL/qBAV9vQWHP+lChH/8xYc//MWHP+UBg7/8hUb//IUG/+ZBw//8RQb/9MOFv+dDRL/aQkMvfMWHP+sDBL/4xIY//IVG/+VBw7/7hMa//EUG/+aCA//6xIZ/88IEf+LCxD/JwIEe/AUGv/PDhb/tg0T//EUG/+bCRD/3g4W/+sSGf+SBAz/rQIL/40DC/+hEBX/BQABMLUJEP/OBxD/jgUM/90NFf+gBAz/iwEJ/4oCCv+AHSD/piss/+g6O/+vCxL/AAAAATIABJ07AASkKAADl2IAB9UoAAOKCgABXKg2Nv7zRUX/5SQo/9QNFf9+AQj0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAAH34KD/qHAAj6bQAH3U8ABbcRAAJQ"],["heal",0,1.0331,"AAAAAAAAAAAAAAAAFgEBXr1LSv/EUVD/xEhH/7QsLP8RAABOAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgICdPxzcv/9TEv//TQ1//EZGv8WAABmAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgIBdPw5Of/9FRb//BMV/+8OD/8UAABmAAAAAAAAAAAAAAAACgAALw0AAEIOAABCJAICmfweIP/9ExX//BET/+4LDf8bAACLDAAAPgwAAD4IAAApnzQz/dBPTv/QQUD/0iws//0VF//9EBL//A4P//gNDv/NFxf/zRYX/80WF/+OCgr7yUFA//w1Nv/8Ghz//BAS//wOEP/8DA3//AkL//wJCv/8CAr//AgK//wHCf+yAwT/yRUV//wND//8DQ///AsN//wJC//8CAn//AcJ//wHCf/8Bwn//AYI//oGCP+pAgL/ugwN/+wGB//rBgf/6wYG//oJCv/8Bwn//AYI//MFB//iAwP/3gMD/9QBAf+aAAD/GgAAbiQAAIAkAACAMwICu/wOEP/8Bgj//AUH/+kEBf8qAAC1IQAAfyEAAH8WAABpAAAAAAAAAAAAAAAAGgEBdvwMDf/8BQf//AUH/+cDBP8RAABrAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGgEBd/kKDP/2BAb/7gMF/9MBAf8RAABrAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEwAAabMFBf+yAQD/sgEA/6gBAP8PAABeAAAAAAAAAAAAAAAA"],["heal_percent",1,1.0093,"AAAAAAAAAAAAAAAASRAQnr5UU/++Skn/vT08/zcCAocAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAah0dtv1mZf/9NDX/+yEi/1ACAqAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAaRcWt/0fIf/8FBX/+xET/04CAqAAAAAAAAAAAAAAAAAAAAAAOAgIilMODqFTDg6hkxgY5f0SFP/9ERP/+g4P/30NDdtPDQ2eTw0Nni8FBXwAAAAAvUlH//xbW//9Nzf//Rsd//wPEf/8DQ7//AoL//wNDv/8DQ7//AwO/6EEBf4BAAAIvRwc//wPEf/8DhD//AwO//wKC//8CAr//AcJ//wHCf/8Bwn//AYI/50CAv4CAAAJtQwN//AICf/wCAj/8ggJ//wHCf/8Bwn/+wYI/+oEBf/mBAT/3AIC/48BAP0BAAAIIwEBcTQBAYc0AQGHfwoK3fwHCP/8Bgf/+AUH/2IAANQyAgKWMQEBkBwAAGcAAAAAAAAAAAAAAAAAAAAAZgkJuPwFB//8BQf/9gQG/0cAAKVmXD7UVUwzsCYiGFcsJhc7AAAAAAAAAAAAAAAAZAcHuOsDBP/oAwT/1gEC/0YAAKUrJxxqKCYdgZeFU+YMCwksAAAAAAAAAAAAAAAAKAICdGoBAM9qAQDOaQAAzx4AAGUBAQINgnJJ0zcyJJMyLSB5AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPDgonUEcthj03JoiPflL5"],["resist_neutral",1,0.9866,"AAAAAAAAAAAAAAAAAQECFxcZHIGZnJ/2l5qe9hcZHIIBAQIYAAAAAAAAAAAAAAAABgcJTSwuMZJdX2LGlpmd+cHDxv93eX3/dnh7/7/Cxf+VmJz6XmFkyi8xNJUHCApPiYuO97q8vv+GiIz/Wlxf/0VGSv9zdHf/aWpt/y8wNP9RU1b/eHp+/6yvs/9+gof3lpmc/2lrb/9CQ0f/dnd6//Dw8P/v7/D/29vc/6Wmp/8fICP/KSou/1RWWv+Nkpf/jI+T/GZobP9PUFP/9PT0//j4+f+RkZL/Pz9A/+Hh4v8TExX/HyAj/1haXv+AhYv7bXB03np8f/+DhIb/+fn6//f3+P/t7u7/1tfX/3R1dv8UFBb/FhYZ/3BzeP9aX2bcNjg7pKqtsP99f4H/9vb3/9fY2f9EREX/FxcZ/xMTFf8PDxH/EhMW/5qfpv8jJyyhBAYHT7u+wv9SVFf/4+Xn/3JydP9/f4D/pKSm/w0ND/8JCQv/MzU5/46WoP8DBAZLAAAAA0hLT8anqq7/YGJl/4CBhP8gICL/Jycp/wwMDv8aGx//jZSd/y4zOsIAAAACAAAAAAECAyqHi4/xkpWZ/zEyNv8nKCv/FBUY/x4fI/9/ho7/WF9p7gECAyYAAAAAAAAAAAAAAAAFBgdEfYKH7q2yt/9GSE3/RklO/4+Xof9TWmPrAwQFPQAAAAAAAAAAAAAAAAAAAAAAAAAAAQIDKUZLUMqwt7//hI6a/zE2PcYBAgMlAAAAAAAAAAAAAAAA"],["resist_earth",1,0.9484,"AAAAAAAAAAIBAQAZBwQART8oAI2dZQHooGUB60QqAJMIBABKAgEAHQAAAAMAAAAAckoD26ZqAvK3dAH9xX0C/Z9mBf1TOA39UDYM/ZxjBP3EewH9uHMB/adoAfVzRwHfuncB/TwnCv0sJBn9ICAe/SEhIfwnJiP8JiUi/CAgIPwaGhr9JB0U/TgkCf25cwH9uHYB/S4hEP05NzT9NDQy/CcnJ/17Zyr9e2Ee/CcnJ/wnJyb8JSUk/CoeDf22cQH9oGYB8UYwDf0zMS/8MS4o/XVjK/x9WRT9elcU/XRiKf0rKSP8ISEg+0UuC/2eYgHwa0QAvnhOCP0lJCP9JyYj/Z1tEP18Vw/9eFQQ/ZhpDv0lJCH9HBwb/HlNB/1nQAC7HREAbcJ7Av0eGxf9JyQg/SAgIP1LPRz9QjMX/SAfH/0lIh79GBUS/cN6Av4ZDwBoAQAAEJNdAeVYOgv9IR4b/Us5F/2+jx/9qHQO/UQzFP0aGBf9WjsI/Y5YAeIBAAANAAAAABUNAFnCegH9LyQS/RsaGv1ZPRD9SS8N/RcXFv0sIA39wHcB/RILAFMAAAAAAAAAAAAAAAA3IgGRvXcC/TInFf0dHR39FhYW/S0gDv26dAL9Mh4BigAAAAAAAAAAAAAAAAAAAAAAAAACMR4Ahb94AfxePw/9VzkJ/bdxAfwsGgB/AAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABUNAFeXXgHli1UA4xIKAFEAAAAAAAAAAAAAAAAAAAAA"],["resist_fire",1,0.9484,"AAAAAAAAAAIBAQAZBwMART8bAI2dRAHooEMB60QcAJMIAwBKAgEAHQAAAAMAAAAAcjMD26ZIAvK3TgH9xVQC/Z9FBf1TKQ39UCcM/ZxCBP3EUQH9uEwB/adFAfVzLwHfulAB/TwdCv0sIRn9IB8e/SEhIfwlJCP8JCQj/CAgIPwaGhr9JBoU/TgbCf25SwH9uE4B/S4bEP05NzT9NDQy/DAsJP1COSD9V0gf/DIuIfwnJyb8JSUk/CoYDf22SwH9oEUB8UYkDf0zMS/8Kysq/Zt3J/zEnjb9tIwm/aiEFv0mJSX8ISEg+0UiC/2eQQHway4Avng2CP0lJCP9Sz0l/fWMG/320n799spn/fWVFP1MPRv9HBwb/Hk1B/1nKgC7HQwAbcJSAv0eGhf9XToZ/fZtDv32jCz99Yws/fVuDv1fOhb9GBUS/cNRAv4ZCgBoAQAAEJM+AeVYKgv9Ix0a/aw8CP3xUAH98VAA/bA8B/0fGBX9WioI/Y47AeIBAAANAAAAABUJAFnCUQH9Lx4S/R0aGf1THQ79VR0N/RoWFf0sGQ39wFAB/RIHAFMAAAAAAAAAAAAAAAA3FwGRvU8C/TIhFf0dHR39FhYW/S0aDv26TAL9MhUBigAAAAAAAAAAAAAAAAAAAAAAAAACMRQAhb9QAfxeLw/9VygJ/bdLAfwsEgB/AAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABUJAFeXPwHlizgA4xIHAFEAAAAAAAAAAAAAAAAAAAAA"],["resist_water",1,0.9703,"AAAAAAAAAAIBAQAZBAQDRQUpO40GaJroBWud6wUtQJMEBAVKAgEAHQAAAAMAAAAACUlp2QZuovIFerT9BIfJ/QVvpf0NPVT9DDtS/QRuof0Cisr9BH22/QVxpPQGS2vdBXu3/QsxQ/0YJy79HB8g/SAgIPwkJCP8IyMj/B8fH/wYGhv9EyIo/QktPv0Efbb9BHq2/REjLP05ODT9NTQy/CcnJ/04Q0n9LEBL/CcnJvwnJyb8JSUk/A4gKP0EfLT9BWyg9A4xQv00MjD8LCwr/SkrLfyFsML9SZjE/ScrLf0mJSX8IiEh+wwvQP0FbZ7zBUtvxglOcf0nJiX9JyYk/XaSnv2g2vX9Wr71/UJ+oP0lJCP9HRwc/AhQcv0FS2vCBRokewN9uP0eGxn9JyUh/XvE6f1xx/X9XL/1/VCx6f0lIyD9FxYU/QOAu/0FFyB2AQAAGwRwpfIOMkP9Ix8c/TiIuf1StvD9UbXv/Sx+tv0dGhn9CzJF/QRtoPABAAAYAAAAAAQXIHcEgb79Fh0h/RojK/0bUHn9GVB5/RYgKf0RGR39BIK+/gQVHXAAAAAAAAAAAAAAAAQFPFa7BnWr/RkeIf0aGhr9FxYX/RIXGf0Hdaj9BjhPtgAAAAMAAAAAAAAAAAAAAAABAAAQBT9bvgR7s/0YKzT9DyIs/QR5r/0FOlO5AQAADgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACQUrPZsDg8D8A3yz+wQmNpUAAAAHAAAAAAAAAAAAAAAA"],["resist_air",1,0.9484,"AAAAAAAAAAIBAQAZBQUARRk9AI04mwHoO54B6xtBAJMFBgBKAgEAHQAAAAMAAAAAK24D2zykAvJBtQH9RsQC/TqfBf0mUg39JVAM/TmcBP1HxAH9Q7YB/T2kAfUscAHfQrgB/R48Cv0hKxn9HyAe/SEhIfwlJCP8JCQj/CAgIPwaGhr9GyQU/Rs3Cf1EtwH9QbYB/RstEP05NzT9NDQy/CcoJ/1EUzz9RVQ8/CcnJvwnJyb8JSUk/BgpDf1DtAH9Op4B8SJGDf0zMS/8Kysq/VpuT/yn1pH9ks11/U5qQP0mJSX8ISEg+yBEC/07mwHwKGkAvi94CP0lJCP9QEs3/Yewc/2CxGP9gsRj/XqqZP0+SjX9HBwb/DB5B/0oZQC7DRoAbUXBAv0dGxf9j7x4/YXFZ/2DxWX9gsVl/ZzRhf12sl39FhcS/UjDAv4MFwBoAQAAEDWRAeUmVwv9N1sp/VCPPf1RkD39UI89/U6OPP0yWSf9JloI/TaMAeIBAAANAAAAAAoTAFlFwAH9Hi4S/RsaG/0bGhr9GRkZ/RcXF/0aKw39R78B/QkQAFMAAAAAAAAAAAAAAAAWNQGRRbwC/SAyFf0dHR39FhYW/RosDv1GuAL9FTABigAAAAAAAAAAAAAAAAAAAAAAAAACFC8AhUW+AfwrXQ/9JlcJ/US2AfwSKQB/AAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoTAFc4lQHlNYkA4wgQAFEAAAAAAAAAAAAAAAAAAAAA"],["reduction_distance",1,0.9608,"AAAAAAAAAAAAAAADBQIBLjomEIedZCXxlFcX8TQeCYYFAgEuAAAAAwAAAAAAAAAATjYaoXxQIdGRWh/wpWck/5VcIf9iQSH/YUAg/5JYHP+eXRn/jFIW8HhGE9NDJgqhnmAc/lY9Jf9OR0P/RUVI/zc4O/8xMjX/Li4x/zsyK/9OPiz/Vzwg/04yGf+ITBP7mFoZ+kg8Mv9PUFP/OTk9/zExNf8uLzL/LCwv/5doM//Wjjv/gE4c/zosH/+GSxL4iFEW5ks3Jf8yMzf/LzA0/y0uMv8tLjL/Rjgq/65tJ/96Rxf/VDMX/0w1Hv91QRDjbUESwmVCH/8tLjL/LS4y/y0uMv9IOSv/sG4o/1g3Gf8iIyb/JiEg/2tEG/9ULQu+OiIKhZhcHP8oKSz/Rzou/5NmMv+xbyn/SjAY/yMkJ/8jJSn/HB0g/5lbGf8lEwWABgMBLa5oHP06KBn/nmUq/7pvIv98SBf/IyQo/yMkKP8eHyP/QS0a/5JTFPsEAgEnAAAAAEAlC5qlYxz/Lh8V/4FIFf82Jhv/IiQo/xwdIf8oIRz/p2Mc/ywWBpMAAAAAAAAAAAEBAA9qPBHVmlwb/ygeGP8eHyP/GRoe/ywjHf+kZSD/VCwL0QEBAA0AAAAAAAAAAAAAAAADAQEZVS8Nx6dhGv9ZOhv/aUch/6tmHv9HJQrDAgEAFgAAAAAAAAAAAAAAAAAAAAAAAAAAAQAACSsWBo2HShL5g0kS+CYTBYgBAAAIAAAAAAAAAAAAAAAA"],["reduction_melee",1,0.9866,"AAAAAAAAAAUBAQIoCQUHXk4iJLO1QkH8tjo5/E8aG7QKBQdhAQECLQAAAQkAAAAAXTo80Z1ZWfe4TUv/vkZE/5I5Of9CLC//Pygr/40zM/+4Ojn/szk4/50zM/tdICLXwEdG/1YzNf9JQ0f/QUFF/zAxNf8kJSn/JiEl/x8gJP8fHyT/IiAl/0MmKP+2ODf/xj48/0U+Qv9GRkr/LCsv/2M6PP+5UE//209M/9JNS/97NDX/ICIm/yggJP+8ODf/uTo5/0IwNP8/LjH/p0pK//dPTf/oMjH/5yYm/9IlJP+iHB7/Gxwg/zIeIf+uNDP/lS8v8VwuMP9uLC7/4TAv/9QhIf+zHB3/4yEh/6wbHP+tGhz/jior/1EhI/+KKSryVxwdtpQ2Nv8yGx//4CEh/6YaHP+kGhz/4CAg/5kYGv+wGRv/gxsd/4grLP9IFBe2DgYIX81APf8jHyP/mRgb/4IVGP+bFxr/fRUY/3kUGP+kGhz/fRYZ/6sqLP8LBAZeAAAAB3AjJNWHMjL/IRwg/x0bH/8eGx//Ihkd/2oUGP9mExf/dxoe/1QTF9QAAAAHAAAAAAUCBDmwNDP4Zyos/yAiJv8gISX/Gx0h/xQWGv9eHyL/hxwg9wMCAzcAAAAAAAAAAAAAAAAPBgdUoi4v9IsuL/8mGh7/JBcb/30iJf99GR3yCgMFTwAAAAAAAAAAAAAAAAAAAAAAAAAAAwIDMl4bHc2uLC3/nSMm/0kQFMkCAQMuAAAAAAAAAAAAAAAA"],["resist_flat_neutral",0,0.9608,"AAAAAAAAAAAAAAAAAQECGR0fIoihpKf5b3J14QkLDV8AAAEJAAAAAAAAAAAAAAAABgcJVyosL5BcXmHGmZyf+sDCxf9vcXX/jpCT/7/Cxv+ChYnvTVBTtx4gI4QCAwQ0r7Gz/6qsr/+AgoX/UlRX/0xNUf93eHr/XmBi/y8wM/9YWl7/fYCE/7q+wv9ZXWHQur3A/1BSVf8/QET/jo+S//b29//n5+j/4+Pj/4GCg/8iIyb/KCot/3J1ef9pbXLfr7K2/0pLT/9sbnD//Pv8//j4+P9tbW7/ZGRl/7y8vf8SExX/ISMm/3d6fv9bYGXUj5OX+15gY/+lpqj/+Pj5//f3+P/o6en/ycnK/09QUf8TExX/GBgb/5CUmf80OD2xVFdaxpKUmP+am53/9fb2/7OztP8zMzT/HBwe/xMTFf8MDA7/GBkc/6ivt/8KDA9xDQ8Ra8PGyv9XWVz/5ujq/0pKS/+oqar/goOE/woKDP8NDA7/SEpM/2ZtdvYBAQIbAAABCFZZXdOeoaX/XV9i/2xucf8WFhj/Dg4Q/yAbD/9kUxf/jXop/1dKHsEKBwIsAAAAAAIDBDGLj5Tzk5ab/ycpLf8iIyf/GBga/2ZRGP/txjP/+u19/+O7LP5gSg2vAAAAAAAAAAADBAY8b3N457e8w/9eYWb/Z2xz/4VuNP/6yjP/++uI//jFK/9ONgetAAAAAAAAAAAAAAAAAQECGzA0OKmIjpb8VVxm7TgxGKtvRQO5p3sS5GRAA60jHAVX"],["resist_flat_earth",0,0.9579,"AAAAAwEAABEDAQAtEgoAXVY2AKe0cwL3pWgB8EouAJsNBwBVAgEAKQEAABAAAAADh1cD8rFxAf/BegL/wXsC/49cB/9BLhD/TzUN/5hgBP/EegH/v3cB/7FuAf9mPwHVxX0B/zAhDv8mIh3/IiIh/yMjI/8tKyT/JiUj/yEhIf8bGxv/HxoV/0swCP+hZAH1w3wB/yggFP85ODT/NDMx/ygoJ/+Sdij/b1kg/ygoJ/8nJyf/IyMi/0cvC/+aYAHvrm4B/DsqEP81NDH/OjUn/3llK/+DWg//dFYZ/3lkJ/8mJST/IB8f/2RBCf97TAHPeUwAz2tHCv8nJST/Kigi/51sD/98WA//d1QR/4FaEv8lJCL/GhkZ/5lgBP9DKQCYJhcAfLd0A/8gHBj/JCIg/yAgIP9cSBr/Mika/yAfH/8mIh7/HxgP/8R6Af8HAwBDAQAAFqFlAe9RNgz/IB4c/1hCF//Llx3/qXQP/zosFf8ZFhX/a0QH/25DAcgAAAABAAAAAB0SAGvFfAL/KSAU/xsbGv9aPA//OicP/yQgFf9cSxP/knEP/0k5DcAHBQEmAAAAAAAAAAJAJwGfu3YD/y8lF/8dHR3/FxYV/2JNFf/ovy//+et6/+C5LP1fSQ2uAAAAAAAAAAAAAAAEPiYAmsB5Av9WOw//ZUAI/41iCf/5yS//++yK//jGLf9ROAevAAAAAAAAAAAAAAAAAAAAABsQAGOgZAHueksA2TImB5tuRQS3p3sS5GVBA64jHAVX"],["resist_flat_fire",0,0.9579,"AAAAAwEAABEDAQAtEggAXVYlAKe0TgL3pUUB8EofAJsNBQBVAgEAKQEAABAAAAADhzwD8rFMAf/BUgL/wVIC/48/B/9BJBD/TycN/5hBBP/EUQH/v08B/7FJAf9mKgHVxVQB/zAbDv8mIR3/IiIh/yMjI/8lJSP/JSUk/yEhIf8bGxv/HxgV/0siCP+hQgH1w1MB/ygcFP85ODT/NDMx/zEtJP9WSSD/Sj4g/zQwIv8nJyf/IyMi/0cjC/+aQAHvrkoB/DshEP81NDH/Kyop/7CFJv/MqEL/uo8e/5Z3GP8mJiX/IB8f/2QtCf97MwHPeTQAz2syCv8nJST/Ykwm//mMGv/52Yf/+cdd//OUEv88Mh3/GhkZ/5lBBP9DGwCYJhAAfLdOA/8gHBj/bkIZ//lsDv/5jy7/+YQk//hzDv9JLhf/HxUP/8RRAf8HAwBDAQAAFqFEAe9RKAz/Jx4Z/7M8Bv/1UgH/8lAB/5U0Cf8ZFhX/azAH/24tAcgAAAABAAAAAB0MAGvFUwL/KRwU/x0aGf9SHQ7/RRoP/yQfFP9cSxP/kmoP/0k4DcAHBQEmAAAAAAAAAAJAGwGfu08D/y8gF/8dHR3/FxYV/2JNFf/ovy//+et6/+C5LP1fSQ2uAAAAAAAAAAAAAAAEPhkAmsBRAv9WLA//ZS0I/41YCf/5yS//++yK//jGLf9ROAevAAAAAAAAAAAAAAAAAAAAABsLAGOgQwHuejEA2TIkB5tuRQS3p3sS5GVBA64jHAVX"],["resist_flat_water",0,0.9579,"AAAAAwEAABEDAQAtBQsOXQU4UacFd7H3BW6i8AUwRZsEBwlVAgEAKQEAABAAAAADCliB8gV1rv8EgL7/BIHA/wdhj/8RMUD/DTlO/wRomP8DhcP/BIG9/wR3rf8GRGHVBIPD/w8lL/8fIyT/IiIh/yMjI/8mJST/JSUk/yEhIf8bGxv/Fhse/wk1Sv8FbZ31BIHA/xYiJ/85ODT/NDMx/ygoJ/9DXGn/LD1H/ygoJ/8nJyf/IyMi/ws0R/8FaJfvBXKq/BAtOv81NDH/Kiop/zM6Pv+RyOD/S5rH/ycrLv8mJiX/IB8f/wlHZP8FUnfPBU91zwpLa/8nJST/JiUk/46zw/+S1/j/XcH4/0F7nP8lJCL/GhkZ/wVpmf8FLD+YBRgifAR7t/8fHBn/JSos/3XJ9f9mxfj/XsL4/0Wbz/8mIh7/EBoe/wOFwv8DBARDAQAAFgRrne8NOlD/IB4c/zF7rf9KsO7/Razs/yBZg/8ZFhX/CUpp/wVJasgAAAABAAAAAAQTGmsEhMP/FiIo/xodIP8XOlX/FTNL/yQgFv9bSxT/cHMx/0U6EcAHBQEmAAAAAAAAAAIFKjufBH+6/xcnL/8dHR3/FxYV/2JNFf/ovy//+et6/+C5LP1fSQ2uAAAAAAAAAAAAAAAEBSk6mgOCv/8QP1X/CUdj/19lN//5yS//++yK//jGLf9ROAevAAAAAAAAAAAAAAAAAAAAAAQRGGMEbJ3uBFN32SsmDptuRQS3p3sS5GVBA64jHAVX"],["resist_flat_air",0,0.9579,"AAAAAwEAABEDAQAtCQ8AXSFTAKdBsgL3PaMB8B1HAJsHCgBVAgEAKQEAABAAAAADM4QD8kCvAf9FvwL/RcAC/zaOB/8iQBD/JU4N/zmYBP9HwwH/Rr0B/0GvAf8oYwHVRcMB/xsvDv8hJR3/IiIh/yMjI/8mJST/JSUk/yEhIf8bGxv/GR4V/yFKCP89nwH1RcEB/x0oFP85ODT/NDMx/ygqKP9OYEX/RFQ8/ygoJ/8nJyf/IyMi/yFHC/86mAHvPqsB/CA6EP81NDH/Kiop/2uDX/+h1Yr/kM50/0VcOv8mJiX/IB8f/ypkCf8veAHPLXYAzyxrCv8nJST/TVtD/4y6df+Dx2X/g8dl/36oav89SDT/GhkZ/zqYBP8bQACYECMAfEK3A/8eHhf/l8p//4THZv+EyGb/iMls/5jRf/9soVP/FR4P/0jDAf8EBQBDAQAAFjqeAe8lUAz/OWIr/06LO/9OjDv/TYs7/0uJOf8rSSD/LWoH/ytrAcgAAAABAAAAAA0bAGtHxAL/HSgU/xsbG/8aGhr/GRkZ/yQgFf9bTBP/fH4P/0c7DcAHBQEmAAAAAAAAAAIaPQGfRLoD/yAvF/8dHR3/FxYV/2JNFf/ovy//+et6/+C5LP1fSQ2uAAAAAAAAAAAAAAAEGTsAmka/Av8pVQ//KmMI/3B0Cf/5yS//++yK//jGLf9ROAevAAAAAAAAAAAAAAAAAAAAAAwZAGM8ngHuL3gA2S4pB5tuRQS3p3sS5GVBA64jHAVX"],["resist_critical",0,0.9866,"AAAAAAAAAAAAAAAGAgIEPEEVGaC4LDH7qhUd+zsKD6ACAgQ+AAAABwAAAAAAAAAAQB8joX4vMtOcISfzsics/5IkKf9CJi3/OBwj/4YZIP+hGCD/jRQd9XAQGNQ1CQ+fqC80/l0gJv9JNj3/NjpB/0EtM/98P0L/eCEk/zYaIP8cICj/Kx0k/0sWHv+MFB79sBce/zgxOP9MUFj/MTU+/2M0OP/9Mi///RIR/08PFP8gJCz/ISUt/yAXHv+UFB7/pRYe/zsrMv8vMzz/Ki42/1AfJP/7CAf/9QAB/zgSF/8gJCz/ICQs/ygWHf+KEh3/hRMa604fJ/8oKzT/Jioy/z0ZH//yAQH/zwEB/yoVG/8hJS3/HB8n/0QWHv9qDhjtSwsRroAaIf8kJy//Iycu/yYZIP+WAwX/gwME/x0ZIP8eIir/Fhkh/3IUHv83Bw+uCQMGUbIYIf8mHyf/IiYu/y0jKf9uMDP/bRsd/yMYIP8WGSH/IhUd/5AQHf8GAgVPAAAAAlAMFMGLGSL/ICMr/0UhJv/zHBr/4QgI/ycPFv8WFx7/fhIe/zcIELwAAAACAAAAAAEBAiOGExzrehgh/xoXH/8wEhj/Kg8V/xYUG/90Ex7/XgsW5gABAh8AAAAAAAAAAAAAAAAFAgQ2dxEb5ZMXIf8xGCD/MxQd/4URHv9TChXdAgEDLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAECHUIKEruhFCH/iQ4c/y8HD64AAQEWAAAAAAAAAAAAAAAA"],["resist_push",0,0.9608,"AAAAAAAAAAMAAAAfDAcBT1AxBJu1XgPzqkwC9U4kAZ8NBgFSAAAAIgAAAAQAAAAAcEsYzqxjDfS2Zg3/uWYN/4xLE/9KNyn/Pi4j/3k9EP+lTAb/pUsD/51HAfdpLwHVwm0N/zU1Nv9MUFT/S09U/0NITP81Oj//LTE2/ysvNP8nKi//IiQo/xwcHv+pSwL/vmUG/z5BRv9VWV3/REhN/zU5Pv8sMTb/Tjsg/ykqLP8pKzD/Jyou/x0gJP+jSQP/uFwD/ywtLv81Oj//Sz8t/1dGLf9XRSv/sX0s/7J4J/8nJyj/Jikt/x0dIP+fRQL/kEYC4EkxH/8pLTL/v3Ud//qYIf/6lh//+5EY//2MEv+YUhH/ISQp/z0nFv98MwHpSSMBmIRCD/8mKi//ejoL/5hDB/+WQQf/yV0G/9RgBP8/Jxj/HSAk/3E2C/85FgGhBQMBN7JQA/4oJCT/KCsw/yYqLv8lKC3/azIM/z0mGf8hJCj/IBsZ/445Av8FAgFAAAAAAEYfAaOKQQv/HyIn/yUpLv8kKCz/HiEm/yAjKP8WGRz/ezcI/zQUAagAAAAAAAAAAAAAABR4MwHebjUO/xwfJP8hJCj/Gx4i/xUYG/9sMwv/XyUB3gAAABUAAAAAAAAAAAAAAAACAQAiaSsB1YU6Cf8mHBf/Kh4W/4A4B/9UIAHVAQEAIQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAETgWAZ+POQL8hjUC/DATAaAAAAARAAAAAAAAAAAAAAAA"],["lock",0,1.1797,"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGBgA3ST0KzgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAODQFUBgYAMgAAAAVsXRjLimUK4AAAAAAAAAAAAAAAAAAAAAABAgAUAgIAGAAAAAAXFAFokX8v5CEdBIrquSz/k2cF7gAAAAAAAAAAAgIAFSYrDo6Qn071VWEgzQAAAAIFBQBE68FJ/9+yLv/9uB7/nGwF/BAOAHM/LAKfbXoz5tPqc//L6FL/orsy/wUFAEECAwAkvYYU/9WKD//tkgb/658I/+2bB/+KUQLpn7g3/8PiP//D4j3/v947/xkdBIAGBwE/Y24o/4OUNv98VAf/744E/8FnAf8QCwBaRFAL0LHQMf/C4T3/wuE9/1dlF+WZrEP3zelV/8PhPv+Koib/mFAB/6BUAf8hFgCnBQYAOomhH//A3zr/wOA7/8DfP//D4kD/wOA7/8DgO/+lwyn/IikExAQEAD0CAgAbAAAAAENQC8q51zT/v902/7/eNv+/3Tb/udcz/6K/Jv+Cnhb/MDsHzAAAAAAAAAAAAAAAABATAm2buCb/vdw1/7vaM/+jwSb/haIX/2V8Ef8wPAfMBQYAPQAAAAAAAAAAAAAAAAICAB5hdBL8qMYp/4yoG/9jehH/KzQGvAYHAEkAAAACAAAAAAAAAAAAAAAAAAAAAAAAAAArNAa9ZXwR/yo0BroFBgBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"],["dodge",0,1.0338,"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEEGC8joXiscP6b2Ib/e7do/zJVONMABAUkAAAAAAAAAAAAAAAAAAAAAAAAAAEIFxR7jM14/5Xee/98yl7/f81h/4/Wcv8sTDPIAAAAAAAAAAAAAAAAAAAAAAAJC1deVSv/X6pO/3TFV/90xVf/dMVX/3bGWv9kn1j/AAAAAAAAAAAAAAAAAAAAAAAKDWXpkEH/a2U2/12qTP90xVj/dMRY/3PEV/9kqlL/aEwp6YBiOu2AYjrtgGI67YBiO/T1dRH/95tH/2FfL/9isE//c8RY/3PEV/9fp07/02gT//2AHP/9gRz//YEc//2AHP/9cAT//nIG//SILf9QWir/abpS/3LDV/9gqE//wlQG/+piAf/qYgH/6WIB/+liAf/8bQH//W4A/9xdAv9DTCT/Z7hR/3LDV/9fp07/TioR4WAwD+ZgMA/mYDAP5V8wEPDxaQL/3F0C/0lHIP9hr07/csRX/3LDV/9dpU7/AAAAAAAAAAAAAAAAAAAAAAAKDWXNVwT/SUYg/12rTP9yw1f/csNX/3HDV/9TnUj/AAAAAAAAAAAAAAAAAAAAAAAHCEEyOiD4XqxN/3LEV/9xw1f/ccNX/27AVv9Djz//AAAAAAAAAAAAAAAAAAAAAAAAAAAtWjHWccNY/3HCV/9wwlf/ar1U/1SpR/88hzv/AAAAAAAAAAAAAAAAAAAAAAAAAAAhTivWT6JF/02hRP9KnkL/RppA/0KVPf8sczP/"],["ap_removal",0,0.9764,"AAAAAAAAAAAAAAAAAAAAAAABAg00XWrkGDI8twAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAYTGXxmw97/T5uy/gAGCUQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIDGkB1hvCY6Pz/YNb7/yBCTssAAAADAAAAAAAAAAAAAAAAAAUIQAQPFXceOEKrOWl55Zrg8f+Q5Pz/U9H8/1O21/8sWGfUEigxmQEJDmUABAYwLGuB/WzS8f+c6Pz/re78/7Dv/P9i1fz/Tc78/0jM/P9Fy/z/Ss38/z+44/8PP1PtAhMcgz6nzv+i6vz/mOf8/2TW/P9Kzfz/Rcv8/zCWvP8kfJ7/Hnme/wZWevoABgpHAAAAAgMgLqcrruD/SMz8/0XL/P9Byfz/Pcj8/1loUv/2tk//9qQq/2VEG+gAAAAAAAAAAAACAhMca4r8Qsr8/z3I/P84xvz/LsH6/1ZlUf/9pzP//ZIP/2k9FOgAAAAAAAAAAAAEBi03jqz/Ocb8/zPE+/8endH/CGON/1NQNP/9jgz//YcJ/2o6FPMDCw94AAAAAAAIDFo/q9L/ILb0/wmT0/8BQGDzllwb+v2OEP/9ggb//noD//15Cv+hUhb8AAAAAAIPFYQSfar/AT5b0AANE24AAgMTBAkMWphFDvn+bQL/+WIB/5M3DfkFCQxeAAAAAAAEBjAABQg9AAAAAQAAAAAAAAAAAAAAAAIIC1OMMw/3eysP9AIHCk8AAAAA"],["mp_removal",0,1.0,"AAAAAAAAAAAAAAAAAAAAAAQPC3Jpk17+GjYczAACAhQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwwKaIing/6566L/c8BR/xczG8cAAQEOAAAAAAAAAAAAAAAAAAAAAAAAAAAEDwtxhaeA/tH1wv+F1Wr/c8xX/2e9Uf8UMRvEAAEBEAAAAAAAAAAAAAAAAAMMCmh/pXv+y/S//43ae/9pyFj/ZsdY/2HEV/9TsVH/ES8awQABAQsAAAAABA8LcXSidP637rD/fdR5/1rDW/9Ywlv/VcBa/0qwVP8/pVH/KY5N/wEdFr0AAQENWZdg/ofbjf9cxmz/Srxe/0i7Xf9Hu13/O6NT/1lVL/+PeEL/j20n/zI2GP8BIhqwE08w7TSwYP84tWH/OLVh/za0Yf80s2H/KZNS/6eAOf/+qCv//ZgS/2E7Dv4AEAx0AAUEOQtNMe4jq2P/Jq5k/yStZP8irGX/DIFV/6dxG//+lQv//I4I/14zCukAAAAAAAAAAAAFBDQFSTLuEqJk/xKmZ/8VWzv/Wlst/8V4E//+iwT/+4MD/5JUFvxROxTZAAAAAAAAAAAABQQ7AkUx7wSLYv8EZ0r/n1QI//2CAf/+ggH//X8B//F0Av9TLgreAAAAAAAAAAAAAAAAAAUENgJBMO8Cglz/BkYz/51IBv/6dwH/6GcB/0YkCtgAAgIeAAAAAAAAAAAAAAAAAAAAAAAFBD0BOCrwAREOiAgLCHKXPQb/RCMK2QACAh0AAAAA"],["ap_dodge",0,0.9644,"AAAAAAAAAAAAAAAAAAABAwobI1QgeJzmDWSJ5AITG00AAAECAAAAAAAAAAAAAAAACCMuYhREV5EbV2+vJHeW4ySGrf8cUGj/GExk/xF0nv8OY4fiC0plsQk7UJQDHSliF3uk+x5fev8oXXT/MVFh/zpFTf8yRVD/Kz1H/yQtNP8cOUj/GEhe/xNSbv8IZI35Fn2m/zpETP9PXGX/QUxV/zE7RP9lmKX/TYue/ykwOP8pMDj/KTA4/x8oL/8JapX/FHym/yg1Pf8xQ03/PmVz/1qMm/+w7/j/Z9X2/z5/lf8zXm//JjlE/xwqNP8JapX/EGuR7h05R/8hT2L/btbx/6Pt/P943vz/WNP8/1TR/P8xuOz/F0FX/xQyQf8HXYPuCUlktxVKY/8pMDj/F1ly/0rR/P9R0Pz/Tc78/zHC+v8PRGD/GSEo/w9JY/8EP1m0AhkkYA9rlP8hKDD/Gkpe/0bN/P81w/v/KcT8/xW/+/8QNEj/FR0l/wpnkP8BFB5cAAEBBgdPcNIRSGH/FFBq/xF7q/8VRF3/EkZg/wd5rf8MPFf/Dkhj/wJBX84AAQEEAAAAAAELEDMJZI3xEEBX/yAnLv8fJi7/GSAo/xYcI/8OQVj/A1R57wAJDTAAAAAAAAAAAAAAAAABDhU9B1yC5g5Zev8TKTT/Eyo3/wtUdf8DSmzjAAsROQAAAAAAAAAAAAAAAAAAAAAAAAAAAAQGGQQzSZwIYor3BFd99wEpPJgAAwUWAAAAAAAAAAAAAAAA"],["mp_dodge",0,0.9404,"AAAAAAAAAAAAAAAAAQUBFQ0jCXAwbCHpMXgh/hI4DacCDAI4AAAAAgAAAAAAAAAAECMMXzFZIrAzZSPOPX4q+j5/LP8pSiT/JTYo/ylcIf8oax3/G1MU5hM+Dr0MLQmeOWwo2jRqJ/8tTin/MEIy/zg8QP89QUf/LC80/ywvNP8jKyn/Ijkj/x5AHf8iYRn/Lmcf5ytGKf9VWF//UFNa/z9CSf9LWkb/dpdh/youMf8rLjT/Ki0z/yIlK/8hWxn/JVwa3yhEKP9CRkz/NDc+/09hS//L77b/oeeI/2acXf8mKy7/KCox/x8iKP8fWhj/GEcSwyZKI/8tMDb/T2ZM/8Dwsf+a6Jb/e9yD/27Xgv9DkF3/IScs/xkgIP8cWhb/CigJjClgIP8lKC7/R3ZR/3DZh/9g0oX/Vc2F/0jFgv8fhVv/GCMl/xkxG/8RRQ3vAQoBNyZpHP4fLiT/Jikv/yhjSv8+wIT/NbuC/xd5V/8YIST/GRwh/xlKFP8FIwWbAAAAAA41DLEmXh7/ISUq/yQoLv8YUUH/EGtP/xgfI/8aHSP/FzQX/w9DC/IABgEjAAAAAAAFAR0VShHhIVEc/x0iJP8cHyX/GRwi/xkcIv8XMRj/E0wO/QITAl4AAAAAAAAAAAAAAAAABwElEkMP1yBaGv8ZMBv/FyUc/xhCFf8RRwz3AhQCYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMADgYjB4wVTRH1FE4P/wgvB78ACQExAAAAAAAAAAAAAAAA"]];
  function b64(s) { var b = atob(s), o = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) o[i] = b.charCodeAt(i); return o; }
  root.BILAN_DATA = {
    gly: G.map(function (g) { var u = b64(g[2]), v = new Float32Array(u.length); for (var i = 0; i < u.length; i++) v[i] = u[i] / 255; return { c: g[0], a: g[1], v: v }; }),
    ico: I.map(function (r) { return { k: r[0], p: r[1], a: r[2], v: b64(r[3]) }; }),
    /* icône → [clé du site (null : hors site, compte seulement dans la Puissance), en %] */
    stat: {"vitality":["Vitality",0],"wisdom":["Wisdom",0],"force":["Strength",0],"intelligence":["Intelligence",0],"chance":["Chance",0],"agility":["Agility",0],"damage_percent":["Power",0],"initiative":["Initiative",0],"action_points":["AP",0],"movement_points":["MP",0],"range":["Range",0],"summon":["Summons",0],"critical":["Critical",1],"damage":["Damage",0],"damage_neutral":["Neutral Damage",0],"damage_earth":["Earth Damage",0],"damage_fire":["Fire Damage",0],"damage_water":["Water Damage",0],"damage_air":["Air Damage",0],"damage_critical":["Critical Damage",0],"damage_push":["Pushback Damage",0],"damage_trap":[null,0],"damage_spell_percent":["% Spell Damage",1],"damage_weapon_percent":["% Weapon Damage",1],"damage_distance_percent":["% Ranged Damage",1],"damage_melee_percent":["% Melee Damage",1],"heal":["Heals",0],"heal_percent":[null,1],"resist_neutral":["% Neutral Resistance",1],"resist_earth":["% Earth Resistance",1],"resist_fire":["% Fire Resistance",1],"resist_water":["% Water Resistance",1],"resist_air":["% Air Resistance",1],"reduction_distance":["% Ranged Resistance",1],"reduction_melee":["% Melee Resistance",1],"resist_flat_neutral":["Neutral Resistance",0],"resist_flat_earth":["Earth Resistance",0],"resist_flat_fire":["Fire Resistance",0],"resist_flat_water":["Water Resistance",0],"resist_flat_air":["Air Resistance",0],"resist_critical":["Critical Resistance",0],"resist_push":["Pushback Resistance",0],"lock":["Lock",0],"dodge":["Dodge",0],"ap_removal":["AP Reduction",0],"mp_removal":["MP Reduction",0],"ap_dodge":["AP Parry",0],"mp_dodge":["MP Parry",0]},
    label: {"heal_percent": "% Soins prodigués", "damage_trap": "Dommages aux pièges"}
  };
})(typeof self !== 'undefined' ? self : this);
