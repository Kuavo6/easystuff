/* Worker du Stuffer Aléa : charge HiGHS (WebAssembly) et les données, puis calcule les stuffs. */
importScripts('engine-v78.js', 'highs.js');
var highsP = null, engine = null, curTag = null;   // tag : calcul de la page ('gen' : « Générer » de Mon stuff)

function loadHighs() {
  if (!highsP) {
    highsP = fetch('highs.wasm')
      .then(function (r) { if (!r.ok) throw new Error('highs.wasm introuvable (' + r.status + ')'); return r.arrayBuffer(); })
      .then(function (buf) { return Module({ wasmBinary: buf }); });
  }
  return highsP;
}
function loadData() {
  if (engine) return Promise.resolve(engine);
  return fetch('data.json?v=v78').then(function (r) { return r.json(); }).then(function (d) { engine = new AleaEngine(d); return engine; });
}

onmessage = function (e) {
  var msg = e.data;
  if (msg.type === 'warm') { Promise.all([loadHighs(), loadData()]).then(function () { postMessage({ type: 'ready' }); }, fail); return; }
  if (msg.type !== 'run') return;
  var tag = curTag = msg.tag || null;
  Promise.all([loadHighs(), loadData()]).then(function (r) {
    var highs = r[0], eng = r[1];
    var solve = function (lp, tl) {
      try {
        return highs.solve(lp, { time_limit: tl, output_flag: false, mip_rel_gap: 1e-4 });
      } catch (err) {
        highsP = null;               // runtime abîmé : on le recharge au prochain calcul
        throw err;
      }
    };
    var out = eng.run(msg.settings, solve,
      function (i, n, pool) { postMessage({ type: 'progress', tag: tag, i: i, n: n, pool: pool }); },
      function (partial) { postMessage({ type: 'partial', tag: tag, out: partial }); });
    var diag = null;
    if (out.error === 'infaisable' && !msg.noDiag) {
      diag = eng.diagnose(msg.settings, solve, function (i, n) { postMessage({ type: 'progress', tag: tag, diag: true, i: i, n: n }); });
    }
    postMessage({ type: 'done', tag: tag, out: out, diag: diag });
  }).catch(fail);
};
function fail(err) { postMessage({ type: 'error', tag: curTag, message: String((err && err.message) || err) }); }
