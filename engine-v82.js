/* Stuffer Aléa : moteur (règles Aléa + modèle MIP pour HiGHS). Partagé par la page et le worker. */
(function (root) {
  'use strict';
  var TIERS = [100, 105, 115, 130, 160, 200];
  var TK = 10000;   // une cible atteinte vaut 10 000 × son poids : les cibles passent avant les stats à maximiser
  var TIER_NAMES = ['T0 (sans Résonance)', 'Éveillé ×1,05', 'Résonant ×1,15', 'Ascendant ×1,30', 'Légendaire ×1,60', 'Primordial ×2'];
  var SLOTS = [['coiffe', 1], ['cape', 1], ['amulette', 1], ['anneau', 2], ['ceinture', 1], ['bottes', 1], ['arme', 1], ['bouclier', 1], ['familier', 1]];
  /* Aléa : les familiers (et montiliers) sont ceux du jeu officiel, obtenus directement à leurs stats max. */
  function isPet(it) { return it[2] === 'familier'; }
  /* Passage au niveau 200 (Cristal d'Apogée, case « Niveau 200 » des Tourments) et Résonance : règles du code du client
     Alea (alea-client.exe : infobulle, atelier de forgemagie), relues le 24/11/2026 (analyse/client_rules.py).
     APO_CAP : stats qui montent avec l'Apogée et leur plafond. Les autres ne bougent pas : PA, PM, PO, critique,
     invocations, pods, % de dommages et de résistance, Puissance des pièges. */
  var APO_CAP = { 'Damage': 15, 'Strength': 150, 'Agility': 150, 'Chance': 150, 'Intelligence': 150, 'Wisdom': 60,
    'Vitality': 500, 'Power': 120, 'AP Parry': 25, 'MP Parry': 25, 'Initiative': 1000, 'Prospecting': 30, 'Heals': 30,
    'Earth Resistance': 20, 'Water Resistance': 20, 'Air Resistance': 20, 'Fire Resistance': 20, 'Neutral Resistance': 30,
    'AP Reduction': 24, 'MP Reduction': 20, 'Pushback Damage': 60, 'Pushback Resistance': 80, 'Critical Damage': 30,
    'Critical Resistance': 50, 'Earth Damage': 20, 'Fire Damage': 20, 'Water Damage': 20, 'Air Damage': 20,
    'Neutral Damage': 20, 'Dodge': 40, 'Lock': 20 };
  /* Puissance maximale par type : borne le multiplicateur. Type absent (sac à dos…) : l'objet ne passe jamais 200. */
  var TYPE_POW = { 'Amulette': 892.5, 'Anneau': 687, 'Ceinture': 910, 'Bottes': 871.5, 'Coiffe': 1040, 'Cape': 970,
    'Bouclier': 652.5, 'Arc': 845, 'Baguette': 832.5, 'Bâton': 792.5, 'Dague': 799.5, 'Épée': 1435, 'Marteau': 1335,
    'Pelle': 769.5, 'Hache': 795, 'Faux': 900, 'Lance': 907 };
  /* Bonus de panoplie des pièces passées au niveau 200 (code du client Alea, relu le 10/12/2026 ; déjà présent le 30/11).
     Si toutes les pièces portées d'une panoplie sont passées au niveau 200 (Cristal d'Apogée, case « Niveau 200 » des
     Tourments), chaque bonus positif est multiplié par le plus bas de leurs multiplicateurs, en millièmes, arrondi vers le
     bas, jamais sous sa valeur de base, et plafonné pour sa stat selon le nombre d'objets : SET_CAP[stat][min(n, 6) − 1].
     Une seule pièce portée restée à son niveau (ou déjà niveau 200) : bonus normaux. Stats absentes de la table (PA, PM,
     PO, critique, pourcentages) et malus : inchangés. La Résonance ne compte pas. Vérifié sur la capture de Karl (09/12/2026) :
     Rat Blanc à 5 objets, multiplicateur 1 916 (Rapière, niveau 109), Chance et Intelligence 30 → 57, Fuite et Retrait PA 5 → 9. */
  var SET_CAP = {
    'Damage': [0, 25, 25, 25, 25, 25], 'Strength': [0, 100, 150, 200, 200, 200], 'Agility': [0, 100, 150, 200, 200, 200],
    'Chance': [0, 100, 150, 200, 200, 200], 'Wisdom': [0, 30, 40, 50, 60, 60], 'Vitality': [0, 300, 500, 500, 500, 500],
    'Intelligence': [0, 100, 150, 200, 200, 200], 'Power': [0, 120, 200, 200, 200, 200], 'AP Parry': [0, 35, 50, 50, 50, 50],
    'MP Parry': [0, 35, 50, 50, 75, 100], 'Initiative': [0, 1500, 1500, 1500, 1500, 1500], 'Prospecting': [0, 30, 30, 30, 30, 30],
    'Heals': [0, 80, 80, 80, 80, 80], 'Fire Resistance': [0, 20, 20, 20, 20, 20], 'AP Reduction': [0, 15, 30, 30, 30, 30],
    'MP Reduction': [0, 20, 30, 30, 30, 30], 'Pushback Damage': [0, 30, 60, 60, 60, 60], 'Pushback Resistance': [0, 60, 60, 60, 60, 60],
    'Critical Damage': [0, 30, 30, 30, 30, 30], 'Critical Resistance': [0, 35, 35, 35, 35, 35], 'Earth Damage': [0, 30, 50, 50, 50, 50],
    'Fire Damage': [0, 30, 60, 60, 60, 60], 'Water Damage': [0, 30, 60, 60, 60, 60], 'Air Damage': [0, 30, 60, 60, 60, 60],
    'Neutral Damage': [0, 45, 65, 200, 200, 200], 'Dodge': [0, 25, 40, 40, 40, 40], 'Lock': [0, 40, 40, 40, 40, 40] };
  /* Résonance : bonus multipliés (RESO_UP), malus divisés (RESO_DOWN). Ni PA, PM, PO, critique, invocations,
     % de résistance élémentaire, ni % Dommages d'armes. */
  var RESO_UP = ['Damage', 'Strength', 'Agility', 'Chance', 'Intelligence', 'Wisdom', 'Vitality', 'Power', 'pods', 'AP Parry',
    'MP Parry', 'Initiative', 'Prospecting', 'Heals', 'Power (traps)', 'Earth Resistance', 'Water Resistance', 'Air Resistance',
    'Fire Resistance', 'Neutral Resistance', 'AP Reduction', 'MP Reduction', 'Pushback Damage', 'Pushback Resistance',
    'Critical Damage', 'Critical Resistance', 'Earth Damage', 'Fire Damage', 'Water Damage', 'Air Damage', 'Neutral Damage',
    'Dodge', 'Lock', '% Melee Damage', '% Melee Resistance', '% Ranged Damage', '% Ranged Resistance', '% Spell Damage'];
  var RESO_DOWN = ['Damage', 'Strength', 'Agility', 'Chance', 'Intelligence', 'Wisdom', 'Vitality', 'Power', 'AP Parry', 'MP Parry',
    'Initiative', 'Prospecting', 'Heals', 'Earth Resistance', 'AP Reduction', 'MP Reduction', 'Pushback Damage',
    'Pushback Resistance', 'Critical Damage', 'Critical Resistance', 'Earth Damage', 'Fire Damage', 'Water Damage', 'Air Damage',
    'Neutral Damage', 'Dodge', 'Lock', '% Melee Damage', '% Melee Resistance', '% Ranged Damage', '% Ranged Resistance', '% Spell Damage'];
  var FR = {
    'Vitality': 'Vitalité', 'Wisdom': 'Sagesse', 'Strength': 'Force', 'Intelligence': 'Intelligence', 'Chance': 'Chance',
    'Agility': 'Agilité', 'Power': 'Puissance', 'AP': 'PA', 'MP': 'PM', 'Range': 'PO', 'Summons': 'Invocations',
    'Critical': '% Critique', 'Initiative': 'Initiative', 'Prospecting': 'Prospection', 'Heals': 'Soins',
    'Damage': 'Dommages', 'Neutral Damage': 'Do Neutre', 'Earth Damage': 'Do Terre', 'Fire Damage': 'Do Feu',
    'Water Damage': 'Do Eau', 'Air Damage': 'Do Air', 'Critical Damage': 'Do Critiques', 'Pushback Damage': 'Do Poussée',
    'Power (traps)': 'Puissance pièges', '% Spell Damage': '% Do aux sorts', '% Weapon Damage': "% Do d'arme",
    '% Ranged Damage': '% Do distance', '% Melee Damage': '% Do mêlée',
    '% Neutral Resistance': '% Rés Neutre', '% Earth Resistance': '% Rés Terre', '% Fire Resistance': '% Rés Feu',
    '% Water Resistance': '% Rés Eau', '% Air Resistance': '% Rés Air', '% Ranged Resistance': '% Rés distance',
    '% Melee Resistance': '% Rés mêlée', 'Neutral Resistance': 'Rés Neutre fixe', 'Earth Resistance': 'Rés Terre fixe',
    'Fire Resistance': 'Rés Feu fixe', 'Water Resistance': 'Rés Eau fixe', 'Air Resistance': 'Rés Air fixe',
    'Critical Resistance': 'Rés Critiques', 'Pushback Resistance': 'Rés Poussée', 'Lock': 'Tacle', 'Dodge': 'Fuite',
    'AP Reduction': 'Retrait PA', 'MP Reduction': 'Retrait PM', 'AP Parry': 'Esquive PA', 'MP Parry': 'Esquive PM', 'pods': 'Pods'
  };

  /* Poids de rune : puissance d'un objet pour l'Apogée (stats de APO_CAP seulement) et Puissance d'Aléa. */
  var RUNE = {
    'Vitality': 0.25, 'Wisdom': 3, 'Strength': 1, 'Intelligence': 1, 'Chance': 1, 'Agility': 1, 'Power': 2,
    'Initiative': 0.1, 'Prospecting': 3, 'Heals': 10, 'Damage': 20, 'Neutral Damage': 5, 'Earth Damage': 5,
    'Fire Damage': 5, 'Water Damage': 5, 'Air Damage': 5, 'Critical Damage': 5, 'Pushback Damage': 5, 'Power (traps)': 2,
    'Neutral Resistance': 2, 'Earth Resistance': 2, 'Fire Resistance': 2, 'Water Resistance': 2, 'Air Resistance': 2,
    'Critical Resistance': 2, 'Pushback Resistance': 2, 'Lock': 4, 'Dodge': 4,
    'AP Reduction': 7, 'MP Reduction': 7, 'AP Parry': 7, 'MP Parry': 7
  };
  /* Aléa : plafonds du jeu sur le total final, stuff équipé : 50 % de résistance par élément, 16 PA, 8 PM, 9 PO
     (client : « … ou de dépasser 16 PA, 8 PM ou 9 de portée via l'équipement » ; 9 PO au total vu en jeu, 25/11/2026).
     Au-delà, rien ne compte (cibles ramenées au plafond, poids plafonnés). */
  var GAME_CAP = { 'AP': 16, 'MP': 8, 'Range': 9, '% Neutral Resistance': 50, '% Earth Resistance': 50, '% Fire Resistance': 50,
    '% Water Resistance': 50, '% Air Resistance': 50 };
  /* Type d'objet pour la puissance max : celui du site (les sacs sont des capes dans les données d'Aléa, type 17). */
  function typeKey(it) { return it[3]; }

  function Engine(data) {
    this.data = data;
    this.S = data.stats;
    this.N = data.stats.length;
    this.idx = {};
    for (var i = 0; i < this.N; i++) this.idx[this.S[i]] = i;
    this.gcap = new Float64Array(this.N).fill(Infinity);
    for (var gk in GAME_CAP) if (this.idx[gk] != null) this.gcap[this.idx[gk]] = GAME_CAP[gk];
    this.apoCap = new Float64Array(this.N).fill(-1);
    for (var ak in APO_CAP) if (this.idx[ak] != null) this.apoCap[this.idx[ak]] = APO_CAP[ak];
    this.setCap = [];
    for (var sk in SET_CAP) if (this.idx[sk] != null) this.setCap[this.idx[sk]] = SET_CAP[sk];
    this.resoUp = new Uint8Array(this.N); this.resoDown = new Uint8Array(this.N);
    RESO_UP.forEach(function (k) { if (this.idx[k] != null) this.resoUp[this.idx[k]] = 1; }, this);
    RESO_DOWN.forEach(function (k) { if (this.idx[k] != null) this.resoDown[this.idx[k]] = 1; }, this);
    var w20 = new Float64Array(this.N);   // poids × 20 : puissance en nombres entiers (Vitalité 0,25, Initiative 0,1)
    for (var r in RUNE) if (this.idx[r] != null && this.apoCap[this.idx[r]] >= 0) w20[this.idx[r]] = Math.round(RUNE[r] * 20);
    this.pods = this.idx['pods'] != null ? this.idx['pods'] : -1;
    this.nope = data.nope || {};        // introuvables sur Aléa : exclus sauf état 'force' ou 'allow'
    this.drop = {};                     // pièces qu'un monstre lâche sur Aléa (option « Drop seulement »)
    (data.drop || []).forEach(function (id) { this.drop[id] = 1; }, this);
    this.boss = data.boss || {};        // pièces qu'un boss lâche (« Drop de boss seulement ») : id → limite de niveau du butin classique
    this.byId = {}; this.pow20 = {};
    for (var k = 0; k < data.items.length; k++) {
      var it = data.items[k], f = it[7], p = 0;
      this.byId[it[0]] = it;
      for (var q = 0; q < f.length; q += 2) if (f[q + 1] > 0) p += w20[f[q]] * f[q + 1];
      this.pow20[it[0]] = p;   // puissance de l'objet × 20 (jets max des stats de APO_CAP)
    }
  }
  /* Une valeur de ligne passée 200 (client : jS) : × multiplicateur en millièmes, sans dépasser le plafond de la stat ;
     si le max de la ligne le dépasserait, toute la fourchette est réduite en proportion ; jamais sous la valeur de base. */
  function apo(a, e, r, hi) {
    if (r < 0 || a <= 0 || e <= 1000) return a;
    var s = Math.max(hi, a), n = Math.floor(s * e / 1000) > r ? Math.floor(a * r / s) : Math.floor(a * e / 1000);
    return Math.max(a, Math.min(n, r));
  }

  /* Multiplicateur exact d'un objet passé 200, avant arrondi d'affichage. */
  /* hors du calcul : exclu à la main, ou introuvable sur Aléa sans avoir été forcé ni remis en jeu */
  Engine.prototype.isOut = function (id, o) {
    o = o || {};
    return o.state === 'exclude' || (!!this.nope[id] && o.state !== 'force' && o.state !== 'allow');
  };
  /* Multiplicateur d'Apogée en millièmes (client : vnt) : arrondi de 1000 × 752 ÷ (3,95 × max(niveau, 20) − 38),
     borné par 1000 × puissance max du type ÷ puissance de l'objet (arrondi vers le bas), jamais sous 1000. */
  /* Pièce qu'un boss lâche. En Tourment avec la case « Niveau 200 », il la donne déjà au niveau 200 (même formule que
     l'Apogée) : pas de Cristal d'Apogée à prévoir. La limite de niveau du butin classique (Gelano : perso de 10 à 110)
     ne compte pas en Tourment : Gelano lâché en Tourment I « Niveau 200 » par un perso 200 (vu en jeu, 25/11/2026). */
  Engine.prototype.bossOk = function (id) { return this.boss[id] != null; };
  Engine.prototype.permille = function (it) {
    var c = TYPE_POW[typeKey(it)], p20 = this.pow20[it[0]];
    if (!(c > 0) || !(p20 > 0) || it[5] >= 200) return 1000;
    var i = Math.max(1000, Math.round(1e3 * 752 / (3.95 * Math.max(it[5], 20) - 38)));
    return i <= 1000 ? i : Math.max(1000, Math.min(i, Math.floor(1000 * c * 20 / p20)));
  };
  Engine.prototype.autoMult = function (it) { return this.permille(it) / 1000; };
  /* Multiplicateur bridé par la puissance max du type : libellé de ce plafond, sinon null. */
  Engine.prototype.cappedBy = function (it) {
    var c = TYPE_POW[typeKey(it)], p20 = this.pow20[it[0]];
    if (!(c > 0) || !(p20 > 0) || it[5] >= 200) return null;
    return Math.floor(1000 * c * 20 / p20) < Math.round(1e3 * 752 / (3.95 * Math.max(it[5], 20) - 38))
      ? 'la puissance max des objets de type ' + typeKey(it) + ' (' + c + ')' : null;
  };
  /* Résonance d'une valeur (client : HX) : bonus × palier, malus ÷ palier, tronqué vers zéro. */
  Engine.prototype.reso = function (st, v, pct) {
    if (pct === 100 || !v) return v;
    if (v > 0) return this.resoUp[st] ? Math.floor(v * pct / 100) : v;
    return this.resoDown[st] ? -Math.floor(-v * 100 / pct) : v;
  };
  /* Multiplicateur d'Apogée appliqué à un objet (1 si non concerné). */
  Engine.prototype.mult = function (it, s) {
    var o = (s.items && s.items[it[0]]) || {};
    if (!s.apogee || s.level < 200 || it[5] >= 200 || isPet(it)) return 1;   // familier : ni Apogée ni Résonance
    if (o.mult) return +o.mult;
    return this.autoMult(it);
  };
  Engine.prototype.mult100 = function (it, s) { return this.mult(it, s) * 100; };
  Engine.prototype.tierOf = function (it, s) {
    if (isPet(it)) return 0;
    var o = (s.items && s.items[it[0]]) || {};
    return o.tier != null && o.tier !== '' ? +o.tier : (s.tier || 0);
  };
  /* Stats finales d'un objet (jets max) : Apogée ligne par ligne, puis Résonance, comme le client. */
  Engine.prototype.itemStats = function (it, s) {
    var e = Math.round(this.mult(it, s) * 1000), r = TIERS[this.tierOf(it, s)], v = new Float64Array(this.N), f = it[7];
    for (var i = 0; i < f.length; i += 2) { var st = f[i], b = f[i + 1]; v[st] += this.reso(st, apo(b, e, this.apoCap[st], b), r); }
    return v;
  };
  /* Fourchettes de l'objet comme les « valeurs théoriques » du jeu : [stat, min, max, plafonné, base min, base max].
     mins : jets minimum de base alignés sur it[7] (details.json) ; le plafond réduit toute la fourchette. */
  Engine.prototype.itemRanges = function (it, s, mins) {
    var e = Math.round(this.mult(it, s) * 1000), r = TIERS[this.tierOf(it, s)], f = it[7], out = [];
    for (var i = 0, j = 0; i < f.length; i += 2, j++) {
      var st = f[i], hi = f[i + 1], lo = mins && mins[j] != null ? Math.min(mins[j], hi) : hi, cap = this.apoCap[st];   // une correction Aléa peut baisser le max
      out.push([st, this.reso(st, apo(lo, e, cap, hi), r), this.reso(st, apo(hi, e, cap, hi), r),
        cap >= 0 && e > 1000 && hi > 0 && Math.floor(hi * e / 1000) > cap, lo, hi]);
    }
    return out;
  };
  /* Stats de l'objet bridées par leur plafond d'Apogée (indices), pour l'affichage. */
  Engine.prototype.cappedStats = function (it, s) {
    var e = Math.round(this.mult(it, s) * 1000), f = it[7], out = [];
    if (e <= 1000) return out;
    for (var i = 0; i < f.length; i += 2) { var cap = this.apoCap[f[i]]; if (cap >= 0 && f[i + 1] > 0 && Math.floor(f[i + 1] * e / 1000) > cap) out.push(f[i]); }
    return out;
  };
  /* Bonus d'une panoplie à k objets ; e : multiplicateur de ses pièces en millièmes (voir setMult), 1 000 ou absent : normal. */
  Engine.prototype.setBonus = function (sid, k, e) {
    var set = this.data.sets[sid], out = new Float64Array(this.N);
    if (!set || k < 2) return out;
    var best = 0;
    for (var key in set[1]) { var n = +key; if (n <= k && n > best) best = n; }
    if (!best) return out;
    var f = set[1][best];
    for (var i = 0; i < f.length; i += 2) {
      var st = f[i], v = f[i + 1], caps = this.setCap[st];
      if (e > 1000 && v > 0 && caps) {
        var c = caps[Math.min(best, caps.length) - 1];
        if (c) v = Math.max(v, Math.min(Math.floor(v * e / 1000), c));
      }
      out[st] += v;
    }
    return out;
  };
  /* Multiplicateur des bonus d'une panoplie (millièmes) : le plus bas de ses pièces portées, 1 000 dès qu'une n'est pas
     passée au niveau 200 (client : pièces équipées de la panoplie, multiplicateur d'Apogée inscrit sur chacune). */
  Engine.prototype.setMult = function (its, s) {
    var m = Infinity;
    for (var i = 0; i < its.length; i++) {
      var e = Math.round(this.mult(its[i], s) * 1000);
      if (e <= 1000) return 1000;
      if (e < m) m = e;
    }
    return m === Infinity ? 1000 : m;
  };

  /* Équivalences du bloc Objectif : la Puissance compte dans chaque carac (Force, Intelligence, Chance, Agilité),
     les Dommages, et en option les Dommages critiques, dans chaque dommage élémentaire. Renvoie une copie. */
  var CARACS = ['Strength', 'Intelligence', 'Chance', 'Agility'];
  var ELDMG = ['Neutral Damage', 'Earth Damage', 'Fire Damage', 'Water Damage', 'Air Damage'];
  /* Initiative du jeu (vérifiée le 26/11/2026, Crâ de Karl : 9 751 PV pleins sans stuff = ses caracs, parchemins compris) :
     la stat + 1 par point de Force, Intelligence, Chance et Agilité. Comptée ainsi partout : cibles, poids, Obtenu. */
  /* Tacle et Fuite : +1 par 10 d'Agilité ; Retrait et Esquive PA/PM : +1 par 10 de Sagesse. Sur les totaux (parchemins et
     équipement compris) ; le jeu range cette part dans « Base ». Crâ de Karl, 26/11/2026 : Agilité 850 → 85 de Tacle et de
     Fuite ; Sagesse 544 → 54 puis 578 → 57 de retraits et d'esquives, en changeant de stuff.
     tot : totaux, arrondi vers le bas. Sinon linéaire : objet par objet dans le modèle LP (marge DER_SLACK). */
  var DER_A = ['Lock', 'Dodge'], DER_W = ['AP Reduction', 'MP Reduction', 'AP Parry', 'MP Parry'], DER = DER_A.concat(DER_W), DER_SLACK = 0.9;
  Engine.prototype.eff = function (v, s, tot) {
    var q = (s && s.equiv) || {}, out = new Float64Array(v), I = this.idx, k, x;
    out[I.Initiative] += v[I.Strength] + v[I.Intelligence] + v[I.Chance] + v[I.Agility];
    var da = v[I.Agility] / 10, dw = v[I.Wisdom] / 10;
    if (tot) { da = Math.floor(da); dw = Math.floor(dw); }
    for (k = 0; k < DER_A.length; k++) out[I[DER_A[k]]] += da;
    for (k = 0; k < DER_W.length; k++) out[I[DER_W[k]]] += dw;
    if (q.pow && (x = v[I['Power']])) for (k = 0; k < CARACS.length; k++) out[I[CARACS[k]]] += x;
    if (q.dmg && (x = v[I['Damage']])) for (k = 0; k < ELDMG.length; k++) out[I[ELDMG[k]]] += x;
    if (q.crit && (x = v[I['Critical Damage']])) for (k = 0; k < ELDMG.length; k++) out[I[ELDMG[k]]] += x;
    return out;
  };

  /* Sens utile de chaque stat : +1 plus c'est mieux, -1 moins c'est mieux, 0 neutre ou contradictoire. */
  Engine.prototype.directions = function (s) {
    var d = new Int8Array(this.N), any = false;
    for (var i = 0; i < this.N; i++) {
      var w = (s.weights && +s.weights[i]) || 0, mn = s.mins && s.mins[i] != null && s.mins[i] !== '', cp = s.caps && s.caps[i] != null && s.caps[i] !== '';
      if (w > 0 || mn || cp) d[i] = 1;
      if (w < 0) d[i] = (mn || cp) ? 2 : -1;     // 2 = doit rester égal pour l'élagage
      if (d[i]) any = true;
    }
    return any ? d : null;
  };

  Engine.prototype.buildPool = function (s) {
    var self = this, d = this.directions(s), N = this.N, items = this.data.items, pool = [], forced = [];
    if (!d) return { error: 'Donne au moins un poids ou un minimum.' };
    var lvlMin = s.minItemLevel || 1, lvlMax = s.level || 200;
    var useful = function (v) {
      for (var i = 0; i < N; i++) if (d[i] && v[i] !== 0) {
        if (d[i] === 1 && v[i] > 0) return true;
        if (d[i] === -1 && v[i] < 0) return true;
        if (d[i] === 2) return true;
      }
      return false;
    };
    // première passe
    var first = [];
    for (var k = 0; k < items.length; k++) {
      var it = items[k], o = (s.items && s.items[it[0]]) || {};
      if (this.isOut(it[0], o)) continue;
      if (s.dropOnly && !isPet(it) && !this.drop[it[0]] && o.state !== 'force') continue;   // Drop seulement : ni craft seul ni autre source
      if (s.bossOnly && !isPet(it) && !this.bossOk(it[0]) && o.state !== 'force') continue;   // Drop de boss seulement
      if (isPet(it) && s.pet === false) continue;      // option « Familier dans les stuffs » décochée : aucun, même forcé
      if (it[5] > lvlMax) { if (o.state === 'force') return { error: '« ' + it[1] + ' » est d’un niveau supérieur à ton personnage.' }; continue; }
      if (it[5] < lvlMin && o.state !== 'force' && !isPet(it)) continue;     // « Objets dès le niveau » ne vise pas les familiers
      var raw = this.itemStats(it, s);
      first.push({ it: it, v: this.eff(raw, s), force: o.state === 'force', pa: this.aleaLin(raw, s, true) });
    }
    // panoplies utiles (au moins 2 pièces candidates et un bonus utile)
    var setCount = {};
    first.forEach(function (c) { if (c.it[6]) setCount[c.it[6]] = (setCount[c.it[6]] || 0) + 1; });
    var setUseful = {};
    for (var sid in setCount) {
      if (setCount[sid] < 2 || !this.data.sets[sid]) continue;
      var b = this.data.sets[sid][1];
      for (var key in b) {
        var bv = this.eff(this.setBonus(sid, +key), s);
        for (var i = 0; i < N; i++) if (d[i] && bv[i] && (d[i] !== -1 ? bv[i] > 0 : bv[i] < 0)) setUseful[sid] = true;
      }
    }
    var keep = first.filter(function (c) { return c.force || setUseful[c.it[6]] || useful(c.v); });
    // élagage par dominance des objets hors panoplie utile, par emplacement
    var relIdx = [], paDim = d[this.idx.Prospecting] === 1;   // la Prospection d'Aléa dépend de la Puissance
    for (var r = 0; r < N; r++) if (d[r]) relIdx.push(r);
    var bySlot = {};
    keep.forEach(function (c) { (bySlot[c.it[2]] = bySlot[c.it[2]] || []).push(c); });
    Object.keys(bySlot).forEach(function (slot) {
      var list = bySlot[slot], need = slot === 'anneau' ? 2 : 1;
      var freeL = list.filter(function (c) { return !c.force && !setUseful[c.it[6]]; });
      var fixedL = list.filter(function (c) { return c.force || setUseful[c.it[6]]; });
      var kept = fixedL.slice();
      freeL.forEach(function (b) {
        var dom = 0;
        for (var a = 0; a < freeL.length && dom < need; a++) {
          var A = freeL[a];
          if (A === b) continue;
          var ge = true, gt = false;
          for (var q = 0; q < relIdx.length; q++) {
            var st = relIdx[q], x = A.v[st], y = b.v[st], dir = d[st];
            if (dir === 1) { if (x < y) { ge = false; break; } if (x > y) gt = true; }
            else if (dir === -1) { if (x > y) { ge = false; break; } if (x < y) gt = true; }
            else if (x !== y) { ge = false; break; }
          }
          if (ge && paDim) { if (A.pa < b.pa - 1e-9) ge = false; else if (A.pa > b.pa + 1e-9) gt = true; }
          if (ge && (gt || A.it[0] < b.it[0])) dom++;
        }
        if (dom < need) kept.push(b);
      });
      kept.forEach(function (c) { pool.push(c); if (c.force) forced.push(c); });
    });
    // contrôle des objets forcés
    var cnt = {};
    forced.forEach(function (c) { cnt[c.it[2]] = (cnt[c.it[2]] || 0) + 1; });
    for (var z = 0; z < SLOTS.length; z++) if ((cnt[SLOTS[z][0]] || 0) > SLOTS[z][1]) return { error: 'Trop d’objets forcés en ' + SLOTS[z][0] + '.' };
    return { pool: pool, sets: setUseful, dir: d };
  };

  function num(x) { var t = (Math.round(x * 1e6) / 1e6).toString(); return t.indexOf('e') >= 0 ? x.toFixed(8) : t; }
  function term(c, name) { return (c < 0 ? ' - ' : ' + ') + num(Math.abs(c)) + ' ' + name; }

  /* Modèle MIP au format LP (CPLEX). cuts : listes d'indices de pool déjà proposés.
     Cibles en deux temps : mode 'targets' = atteindre au mieux les cibles (somme des fractions × priorité) ;
     mode 'weights' = garder ce niveau (fstar) et maximiser les poids. Sans mode : poids seuls. */
  Engine.prototype.buildLP = function (P, s, cuts, mode, fstar) {
    var N = this.N, pool = P.pool, w = s.weights || {}, mins = s.mins || {}, caps = s.caps || {};
    var obj = [], rows = [], bins = [], frees = [], tgt = [];
    var expr = {};      // stat -> termes, pour les stats avec min ou cible
    var capped = this.targets(s), pw = new Float64Array(N), uw = {}, tracked = [], gcap = this.gcap;
    for (var i = 0; i < N; i++) {
      pw[i] = mode === 'targets' || capped[i] ? 0 : (+w[i] || 0);     // une stat avec cible ne rapporte rien au-delà
      if (pw[i] > 0 && isFinite(gcap[i])) { uw[i] = pw[i]; pw[i] = 0; }  // plafond du jeu : compté via u ≤ plafond
      if ((mins[i] != null && mins[i] !== '') || capped[i] || uw[i]) { tracked.push(i); expr[i] = []; }
    }
    var ip = this.idx.Prospecting, ppOn = !!expr[ip] || pw[ip] > 0, qterms = [];   // Prospection d'Aléa
    pool.forEach(function (c, j) {
      var name = 'x' + j, co = 0;
      bins.push(name);
      if (ppOn && c.pa) qterms.push(term(c.pa, name));
      for (var st = 0; st < N; st++) {
        var v = c.v[st];
        if (!v) continue;
        if (pw[st]) co += pw[st] * v;
        if (expr[st]) expr[st].push(term(v, name));
      }
      if (co) obj.push(term(co, name));
    });
    // emplacements
    var self = this;
    SLOTS.forEach(function (sl) {
      var t = [];
      pool.forEach(function (c, j) { if (c.it[2] === sl[0]) t.push(' + x' + j); });
      if (t.length > sl[1]) rows.push('e_' + sl[0] + ':' + t.join('') + ' <= ' + sl[1]);
    });
    // Aléa : bouclier toujours possible avec une arme à deux mains, aucune contrainte
    // panoplies
    var bySet = {};
    pool.forEach(function (c, j) { if (P.sets[c.it[6]]) (bySet[c.it[6]] = bySet[c.it[6]] || []).push(j); });
    /* Bonus multipliés au niveau 200. Pour chaque multiplicateur m des pièces candidates (croissants), une variable
       v « au moins m » : x_j + v ≤ 1 pour chaque pièce de la panoplie en dessous de m, donc v vaut 0 ou 1 dès que les x
       sont entiers ; puis, par palier k, un réel w ≤ y_k, la somme des w ≤ v, qui porte le gain du bonus entre le m
       précédent et m. Le gain ne fait que monter avec m : le solveur prend donc le plus bas multiplicateur des pièces
       choisies, comme le jeu. Pas de variable pour un m qui ne change rien à ce calcul (stats sans poids ni cible, plafond
       déjà atteint) ni pour un palier k sans k pièces candidates à m ou plus. Mesuré le 10/12/2026 : ×1,2 à ×1,4 en temps. */
    Object.keys(bySet).forEach(function (sid) {
      var js = bySet[sid];
      if (js.length < 2) return;
      var one = [], link = [];
      /* ce que rapporte le bonus au palier k et au multiplicateur e dans ce modèle : objectif, stats suivies, Puissance d'Aléa */
      var part = function (k, e) {
        var b0 = self.setBonus(sid, k, e), b = self.eff(b0, s), co = 0, ex = [];
        for (var st = 0; st < N; st++) {
          if (!b[st]) continue;
          if (pw[st]) co += pw[st] * b[st];
          if (expr[st]) ex.push([st, b[st]]);
        }
        return { co: co, ex: ex, qb: ppOn ? self.aleaLin(b0, s, true) : 0 };
      };
      var sig = function (p) { return num(p.co) + '|' + p.ex.join(';') + '|' + num(p.qb); };
      var put = function (v, p, base) {     // termes de p (moins ceux de base) sur la variable v
        var co = p.co - (base ? base.co : 0), qb = p.qb - (base ? base.qb : 0), bx = {};
        if (base) base.ex.forEach(function (x) { bx[x[0]] = x[1]; });
        if (qb) qterms.push(term(qb, v));
        p.ex.forEach(function (x) { var dv = x[1] - (bx[x[0]] || 0); if (dv) expr[x[0]].push(term(dv, v)); });
        if (co) obj.push(term(co, v));
      };
      var prev = [];
      for (var k = 0; k <= js.length; k++) {
        var y = 'y' + sid + '_' + k, p0 = part(k, 1000);
        bins.push(y); one.push(' + ' + y);
        if (k) link.push(term(k, y));
        put(y, p0); prev[k] = p0;
      }
      var ej = js.map(function (j) { return Math.round(self.mult(pool[j].it, s) * 1000); }), lastV = null;
      ej.filter(function (e, q) { return e > 1000 && ej.indexOf(e) === q; }).sort(function (a, b) { return a - b; }).forEach(function (e, li) {
        var v = 'v' + sid + 'm' + li, ws = [], wk = [], avail = ej.filter(function (x) { return x >= e; }).length;
        for (var k = 2; k <= avail; k++) {     // il faut au moins k pièces candidates à m ou plus
          var p1 = part(k, e);
          if (sig(p1) === sig(prev[k])) continue;
          var w = 'w' + sid + '_' + k + 'm' + li;
          rows.push('q' + sid + '_' + k + 'm' + li + ': ' + w + ' - y' + sid + '_' + k + ' <= 0');
          put(w, p1, prev[k]); prev[k] = p1; ws.push(w); wk.push(term(k, w));
        }
        if (!ws.length) return;      // v : réel ; x_j + v ≤ 1 pour chaque pièce sous m le rend entier dès que les x le sont
        // inégalité valide qui resserre la relaxation : le gain au palier k demande k pièces choisies à m ou plus
        rows.push('h' + sid + 'm' + li + ':' + wk.join('') + js.filter(function (j, q) { return ej[q] >= e; }).map(function (j) { return ' - x' + j; }).join('') + ' <= 0');
        rows.push('r' + sid + 'm' + li + ':' + ws.map(function (w) { return ' + ' + w; }).join('') + ' - ' + v + ' <= 0');
        if (lastV) rows.push('o' + sid + 'm' + li + ': ' + v + ' - ' + lastV + ' <= 0');
        var low = js.filter(function (j, q) { return ej[q] < e; });
        low.forEach(function (j) { rows.push('p' + sid + 'm' + li + '_' + j + ': x' + j + ' + ' + v + ' <= 1'); });
        lastV = v;
      });
      rows.push('p' + sid + 'a:' + one.join('') + ' = 1');
      rows.push('p' + sid + 'b:' + link.join('') + js.map(function (j) { return ' - x' + j; }).join('') + ' = 0');
    });
    // Prospection d'Aléa = 100 + 5 × √Puissance + objets : qa = Puissance (base + objets + panoplies), qs ≤ √qa par morceaux
    var base = this.eff(this.baseVec(s), s);
    /* Tacle, Fuite, retraits, esquives : la part de l'Agilité et de la Sagesse est linéaire ici ; floor(x ÷ 10) ≥ x ÷ 10 − 0,9,
       donc une cible tenue ici l'est aussi au point près. */
    for (var dk = 0; dk < DER.length; dk++) base[this.idx[DER[dk]]] -= DER_SLACK;
    if (ppOn) {
      var flip = function (e) { return e.replace(/ \+ /g, ' #P ').replace(/ - /g, ' + ').replace(/ #P /g, ' - '); };
      rows.push('qdef: qa' + flip(qterms.join('')) + ' = ' + num(this.aleaP(this.baseVec(s), s, true)));
      SQ_L.forEach(function (l, q) { rows.push('qs' + q + ': qs' + term(-l[0], 'qa') + ' <= ' + num(l[1])); });
      if (expr[ip]) { expr[ip].push(term(5, 'qs')); base[ip] += PP0 - this.ppNat(s); }
      if (pw[ip] > 0) obj.push(term(5 * pw[ip], 'qs'));
    }
    // stats suivies : minimums et cibles
    tracked.forEach(function (st) {
      var e = expr[st].join('') || ' + 0 x0';
      if (mins[st] != null && mins[st] !== '') rows.push('m' + st + ':' + e + ' >= ' + num(+mins[st] - base[st]));
      if (capped[st]) {
        rows.push('c' + st + ': z' + st + e.replace(/ \+ /g, ' #P ').replace(/ - /g, ' + ').replace(/ #P /g, ' - ') + ' <= ' + num(base[st]));
        var k = capped[st].P / capped[st].C;
        if (mode === 'targets') obj.push(term(k, 'z' + st));
        tgt.push(term(k, 'z' + st));
        frees.push('z' + st + ' <= ' + num(capped[st].C));
      }
    });
    tracked.forEach(function (st) {
      if (!uw[st]) return;
      var e = expr[st].join('') || ' + 0 x0';
      rows.push('g' + st + ': u' + st + e.replace(/ \+ /g, ' #P ').replace(/ - /g, ' + ').replace(/ #P /g, ' - ') + ' <= ' + num(base[st]));
      obj.push(term(uw[st], 'u' + st));
      frees.push('u' + st + ' <= ' + num(gcap[st]));
    });
    if (mode === 'weights' && tgt.length) rows.push('tg:' + tgt.join('') + ' >= ' + num(fstar));
    pool.forEach(function (c, j) { if (c.force) rows.push('f' + j + ': x' + j + ' = 1'); });
    (cuts || []).forEach(function (cut, q) {
      var free = cut.filter(function (j) { return !pool[j].force; });
      var dmin = Math.max(1, s.diff || 1);
      // stuff avec moins de pièces libres que l'écart demandé (ex. presque tout forcé) : aucune ne revient
      if (free.length) rows.push('d' + q + ':' + free.map(function (j) { return ' + x' + j; }).join('') + ' <= ' + Math.max(0, free.length - dmin));
    });
    var lp = ['Maximize', ' obj:' + (obj.join('') || ' 0 x0'), 'Subject To'].concat(rows.map(function (r) { return ' ' + r; }));
    lp.push('Bounds');
    frees.forEach(function (f) { lp.push(' -inf <= ' + f); });
    if (ppOn) { lp.push(' qa free'); lp.push(' qs free'); }
    lp.push('Binaries');
    for (var b0 = 0; b0 < bins.length; b0 += 40) lp.push(' ' + bins.slice(b0, b0 + 40).join(' '));
    lp.push('End');
    return lp.join('\n');
  };

  /* Cibles valides : { indice: { P: priorité, C: cible } } */
  Engine.prototype.targets = function (s) {
    var w = s.weights || {}, caps = s.caps || {}, out = {};
    for (var k in caps) {
      var C = +caps[k];
      if (caps[k] === '' || caps[k] == null || !(C > 0)) continue;
      var P = (w[k] === undefined || w[k] === '' || w[k] === null) ? 1 : +w[k];
      C = Math.min(C, this.gcap[+k]);                  // une cible au-dessus du plafond du jeu ne sert à rien
      if (P > 0) out[+k] = { P: P, C: C };
    }
    return out;
  };

  /* La Puissance d'Aléa : score du perso, à ne pas confondre avec la stat Puissance des objets et des cartes.
     Guide du jeu : poids en forgemagie des caractéristiques permanentes (cartes, équipement, parchemins) ;
     Prospection = 100 + 5 × √Puissance + Prospection de l'équipement.
     Poids ci-dessous : runes de forgemagie (Vitalité 0,25 comme pour l'Apogée) ; panoplies, exos et familier comptés.
     Voir aleaP (Puissance) et alea (Prospection, arrondie au plus proche). */
  var ALEA_W = {
    'AP': 100, 'MP': 90, 'Range': 51, 'Summons': 30, 'Critical': 10, 'pods': 0.25,
    '% Neutral Resistance': 6, '% Earth Resistance': 6, '% Fire Resistance': 6, '% Water Resistance': 6, '% Air Resistance': 6,
    '% Ranged Resistance': 15, '% Melee Resistance': 15, '% Spell Damage': 15, '% Weapon Damage': 15, '% Ranged Damage': 15, '% Melee Damage': 15
  };
  for (var rw in RUNE) ALEA_W[rw] = RUNE[rw];
  ALEA_W['Prospecting'] = 0;    // la stat Prospection ne compte pas dans la Puissance (mesuré en jeu, voir alea)
  /* Cartes du Tirage : mêmes poids, sauf l'Initiative, à 0. Sur l'équipement elle compte 0,1 par point : Bilan équipé de
     Karl (26/11/2026), 22 193 = 12 707 de cartes et parchemins + son stuff (site + ses overs Int et Chance +27, Vitalité
     −19, Retrait PA +4, Fuite +2), juste à 0,3 près avec 0,1. Sur les cartes, son 2e Bilan (perso sans stuff, parchemins
     Sagesse + Chance) : +100 Initiative, +69 Int, +54 Vita, +51 Force, +51 Chance, +38 Agi, +7 Dommages aux pièges, +6 Rés.
     poussée, +4 Soins, +4 Rés. critique, +3 % soins prodigués, +1 Retrait PA = 433,5 + 404 = 837,5 → 838 affiché : seule
     lecture qui tombe juste avec les poids vérifiés par le Bilan équipé (Soins 10, Rés. poussée et critique 2, Retrait PA 7),
     avec 12 par point de Dommages aux pièges (XC_W). */
  var CARD_W = { Initiative: 0 };
  /* Puissance d'Aléa d'un stuff (t : totaux bruts : Ton perso, exos, overs, objets, panoplies).
     - Avec « Puissance sans équipement » (Ton perso, lue en jeu : l'éclair ou le Bilan de l'incarnation) : elle, plus le
       poids de rune de l'équipement (objets, panoplies, exos, overs). Poids de l'équipement vérifiés le 24/11/2026 sur un
       Iop, 6 captures exactes (Prospection 532 à nu ; 589 Anneau Possédé exo PM + Ceinture Gence ; avec un familier
       +120 Prospection : anneau 669, sans l'exo 667, ceinture 693, Gelano 655) : exo compté comme la stat, Prospection
       hors Puissance.
     - Sans : estimée avec la Base de Ton perso, moins ce que le jeu donne sans les cartes (sa page « Base » le contient) :
       PA et PM de départ, 1 invocation, pods (Initiative, et Tacle, Fuite, retraits, esquives d'avant sv 2 : ignorés dès
       fromUI ; depuis sv 2, ces quatre-là sont des cartes). Crâ de Karl, 26/11/2026 :
       ses 245 cartes + full parcho font 12 607 avec ces poids, 12 707 en jeu ; les 100 d'écart viennent d'une carte
       « +5 % » (croix rouge, 20 par point) que le site n'a pas. Les cartes de Tacle, Fuite, retraits ou esquives sont
       alors oubliées : rares, aucune dans ses 245 cartes.
     lin : sans le plancher à 0 de chaque stat (modèle LP, linéaire). */
  Engine.prototype.aleaP = function (t, s, lin) {
    var I = this.idx, p = 0, k, x, c;
    if (s.pnu != null) {
      c = this.cardsVec(s);
      p = +s.pnu;
      for (k in ALEA_W) if (I[k] != null && ALEA_W[k]) p += (t[I[k]] - c[I[k]]) * ALEA_W[k];
      return p;
    }
    c = this.natVec(s); x = this.cardsVec(s);   // cartes et parchemins (poids des cartes), puis le reste (poids des objets)
    for (k in ALEA_W) {
      var wi = ALEA_W[k], wc = k in CARD_W ? CARD_W[k] : wi, j = I[k];
      if (j == null || (!wi && !wc)) continue;
      var v = (x[j] - c[j]) * wc + (t[j] - x[j]) * wi;
      if (lin || v > 0) p += v;
    }
    for (k in (s.xc || {})) p += (+s.xc[k] || 0) * (XC_W[k] || 0);   // cartes hors site (% soins prodigués…)
    return p;
  };
  /* Cartes du Bilan que le site ne modélise pas : elles ne comptent que dans la Puissance. « % soins prodigués » : 20 par
     point (Bilan de Karl, 26/11/2026 : 12 707 exact avec). « Dommages aux pièges » : 12, déduit de son 2e Bilan (838, voir
     CARD_W) ; le fichier du jeu dit 5, qui ne tombe juste avec aucun jeu de parchemins. L'autre lecture des deux premiers
     Bilans (Vitalité 0,2, % soins 35, pièges 6) est exclue par le Bilan équipé : 316 de moins que les 22 193 du jeu. */
  var XC_W = { heal_percent: 20, damage_trap: 12 };
  /* Ce que la page « Base » du jeu contient sans venir des cartes (estimation de la Puissance sans la tienne). */
  Engine.prototype.natVec = function (s) {
    var I = this.idx, v = new Float64Array(this.N), b = s.base || {}, g = function (k) { return +b[I[k]] || 0; };
    v[I.AP] = (s.level || 200) >= 100 ? 7 : 6;
    v[I.MP] = 3;
    v[I.Summons] = Math.min(1, Math.max(0, g('Summons')));
    v[I.pods] = Math.max(0, g('pods'));
    return v;
  };
  /* Les 100 de Prospection que tout perso a : comptés une fois, même si ta Base les contient (100 recopié du jeu). */
  Engine.prototype.ppNat = function (s) { return Math.min(100, Math.max(0, +((s.base || {})[this.idx.Prospecting]) || 0)); };
  /* Prospection d'Aléa = 100 + 5 × √Puissance arrondi au plus proche (jeu, 26/11/2026 : Puissance 12 707 → bonus 564,
     pas 563) + Prospection des objets, des cartes au-delà de 100, des overs. */
  Engine.prototype.alea = function (t, s) {
    var p = Math.max(0, this.aleaP(t, s, false));
    return { power: p, exact: s.pnu != null,
      prosp: 100 + Math.round(5 * Math.sqrt(p)) + Math.max(0, t[this.idx.Prospecting] - this.ppNat(s)) };
  };
  /* Prospection d'Aléa dans le calcul (« Générer ») : la Puissance y est linéaire (PA/PM naturels retirés, sans le
     plancher à 0 de chaque stat) et √ y est remplacée par l'interpolation entre des points fixes, toujours ≤ √ (écart
     < 0,3 point de Prospection jusqu'à 300 000 de Puissance) : la cible est donc tenue. Mêmes coefficients arrondis ici et
     dans le modèle LP, pour que la phase 2 retrouve exactement le niveau de la phase 1. */
  var SQ_L = (function () {
    var p = [0], x = 100, L = [];
    while (x < 4e6) { p.push(x); x *= 1.06; }
    p.push(x);
    for (var i = 1; i < p.length; i++) {
      var a = p[i - 1], b = p[i], m = +num((Math.sqrt(b) - Math.sqrt(a)) / (b - a));
      L.push([m, Math.floor(Math.min(Math.sqrt(a) - m * a, Math.sqrt(b) - m * b) * 1e6) / 1e6]);   // arrondi vers le bas : reste ≤ √
    }
    return L;
  })();
  function pwlSqrt(P) { var v = Infinity; for (var i = 0; i < SQ_L.length; i++) v = Math.min(v, SQ_L[i][1] + SQ_L[i][0] * P); return v; }
  Engine.prototype.aleaLin = function (t, s, noNat) {
    var I = this.idx, nat = noNat ? {} : { 'AP': (s.level || 200) >= 100 ? 7 : 6, 'MP': 3 }, p = 0;
    for (var k in ALEA_W) if (I[k] != null && ALEA_W[k]) p += (t[I[k]] - (nat[k] || 0)) * ALEA_W[k];
    return p;
  };
  /* 100,5 : le jeu arrondit 5 × √Puissance au plus proche. Le modèle tient la cible T dès que 5 × √P ≥ T − 100,5 − objets,
     et l'arrondi donne alors au moins T. */
  var PP0 = 100.5;
  Engine.prototype.ppLP = function (t, s) { return PP0 + 5 * pwlSqrt(this.aleaP(t, s, true)) + t[this.idx.Prospecting] - this.ppNat(s); };
  /* Totaux comptés pour les cibles et l'affichage : équivalences, et Prospection d'Aléa (100 + 5 × √Puissance + objets,
     comme en jeu). tc : totaux plafonnés ; t : totaux bruts, sur lesquels se calcule la Puissance. */
  Engine.prototype.effT = function (tc, t, s) { var e = this.eff(tc, s, true); e[this.idx.Prospecting] = this.alea(t, s).prosp; return e; };

  /* Aléa : un parchemin de caractéristique donne +101 ; « full parcho » = les six. */
  var PARCHO = ['Vitality', 'Wisdom', 'Strength', 'Intelligence', 'Chance', 'Agility'], PARCHO_VAL = 101;
  /* Ton perso seul : sa Base (cartes) et ses parchemins. */
  Engine.prototype.cardsVec = function (s) {
    var v = new Float64Array(this.N), b = s.base || {};
    for (var k in b) if (b[k] !== '' && b[k] != null) v[+k] += +b[k];
    var pc = s.parcho || {};
    for (var p = 0; p < PARCHO.length; p++) if (pc[PARCHO[p]]) v[this.idx[PARCHO[p]]] += PARCHO_VAL;
    return v;
  };
  /* Ce qui s'ajoute à tout stuff : Ton perso, les overs des pièces gardées (fmb) et les exos voulus. */
  Engine.prototype.baseVec = function (s) {
    var v = this.cardsVec(s), f = s.fmb || {};
    for (var k in f) if (f[k] !== '' && f[k] != null) v[+k] += +f[k];
    var ex = s.exo || {};
    if (ex.AP) v[this.idx.AP] += 1;
    if (ex.MP) v[this.idx.MP] += 1;
    if (ex.Range) v[this.idx.Range] += 1;
    return v;
  };

  /* Totaux d'un stuff (liste d'objets bruts) : base + exos + objets + panoplies. */
  Engine.prototype.totals = function (items, s) {
    var self = this, t = this.baseVec(s), by = {}, sets = [];
    items.forEach(function (it) {
      var v = self.itemStats(it, s);
      for (var i = 0; i < self.N; i++) t[i] += v[i];
      if (it[6]) (by[it[6]] = by[it[6]] || []).push(it);
    });
    Object.keys(by).forEach(function (sid) {
      var n = by[sid].length, m = self.setMult(by[sid], s), b = self.setBonus(sid, n, m), has = false;
      for (var i = 0; i < self.N; i++) if (b[i]) { t[i] += b[i]; has = true; }
      if (has) sets.push({ id: +sid, name: self.data.sets[sid][0], n: n, m: m });
    });
    return { t: t, sets: sets };
  };
  /* Cibles atteintes : somme des fractions atteintes × priorité (rien au-delà de la cible). */
  Engine.prototype.fulfil = function (t, s) {
    var tg = this.targets(s), f = 0;
    t = this.effT(t, t, s);
    for (var k in tg) f += tg[k].P * Math.min(t[+k], tg[k].C) / tg[k].C;
    return f;
  };
  /* Même chose avec les coefficients arrondis du modèle LP, pour que la phase 2 retrouve exactement ce niveau. */
  Engine.prototype.fulfilLP = function (t, s) {
    var tg = this.targets(s), f = 0, ip = this.idx.Prospecting, raw = t;
    t = this.eff(t, s);
    for (var d = 0; d < DER.length; d++) t[this.idx[DER[d]]] -= DER_SLACK;   // comme dans le modèle
    if (tg[ip]) t[ip] = this.ppLP(raw, s);   // comme dans le modèle
    for (var k in tg) f += (+num(tg[k].P / tg[k].C)) * Math.min(t[+k], tg[k].C);
    return f;
  };
  /* Points des poids (stats sans cible). */
  Engine.prototype.wscore = function (t, s) {
    var w = s.weights || {}, tg = this.targets(s), sc = 0;
    t = this.effT(t, t, s);
    for (var k in w) if (!tg[k] && +w[k]) sc += (+w[k]) * (+w[k] > 0 ? Math.min(t[+k], this.gcap[+k]) : t[+k]);
    return sc;
  };
  /* Totaux tels que le jeu les affiche : plafonnés (50 % de rés par élément, 16 PA, 8 PM). */
  Engine.prototype.capT = function (t) {
    var c = new Float64Array(t);
    for (var i = 0; i < this.N; i++) if (c[i] > this.gcap[i]) c[i] = this.gcap[i];
    return c;
  };
  /* Score : chaque cible atteinte vaut 10 000 × poids, puis les autres stats en points × poids. */
  Engine.prototype.score = function (t, s) { return TK * this.fulfil(t, s) + this.wscore(t, s); };

  /* Résolution complète : plusieurs stuffs distincts. solveLP(lp, timeLimit) -> résultat HiGHS. */
  Engine.prototype.run = function (s, solveLP, onProgress, onResult) {
    var P = this.buildPool(s);
    if (P.error) return { error: P.error };
    var out = [], cuts = [], n = Math.max(1, Math.min(5, s.nResults || 3)), hasT = Object.keys(this.targets(s)).length > 0;
    for (var r = 0; r < n; r++) {
      if (onProgress) onProgress(r, n, P.pool.length);
      var t0 = Date.now(), tl = s.timeLimit || 20, self = this, res, st, chosen;
      var pick = function (r) { var cols = r.Columns || {}, ch = []; P.pool.forEach(function (c, j) { var col = cols['x' + j]; if (col && col.Primal > 0.5) ch.push(j); }); return ch; };
      if (hasT) {
        // 1) atteindre au mieux les cibles, 2) à ce niveau, maximiser les poids
        var r1 = solveLP(this.buildLP(P, s, cuts, 'targets'), tl), c1 = pick(r1);
        res = r1; chosen = c1;
        if (c1.length && r1.Status !== 'Infeasible') {
          var f1 = this.fulfilLP(this.totals(c1.map(function (j) { return P.pool[j].it; }), s).t, s);
          var r2 = solveLP(this.buildLP(P, s, cuts, 'weights', f1 - 1e-5), tl), c2 = pick(r2);
          if (c2.length && r2.Status !== 'Infeasible') {
            res = r2; chosen = c2;
            if (r1.Status !== 'Optimal') res = { Status: r1.Status, Columns: r2.Columns };
          }
        }
      } else {
        res = solveLP(this.buildLP(P, s, cuts), tl); chosen = pick(res);
      }
      st = res.Status;
      var key = chosen.slice().sort(function (a, b) { return a - b; }).join();
      if (out.length && cuts.some(function (c) { return c.slice().sort(function (a, b) { return a - b; }).join() === key; })) break;   // jamais deux fois le même stuff
      if (!chosen.length || st === 'Infeasible') {
        if (!out.length) return { error: st === 'Infeasible' ? 'infaisable' : 'Aucun stuff trouvé (' + st + ').', pool: P.pool.length };
        break;
      }
      cuts.push(chosen);
      var items = chosen.map(function (j) { return P.pool[j].it; });
      var T = this.totals(items, s);
      out.push({ ids: items.map(function (it) { return it[0]; }), optimal: st === 'Optimal', status: st,
        score: this.score(T.t, s), wscore: this.wscore(T.t, s), ms: Date.now() - t0 });
      if (onResult) onResult({ results: out.slice(), pool: P.pool.length });   // affichage dès qu'un stuff est trouvé
    }
    return { results: out, pool: P.pool.length };
  };

  /* Valeur max d'une stat (seule à maximiser), avec ou sans les autres minimums. null si impossible. */
  Engine.prototype.maxStat = function (s, st, keepOtherMins, solveLP, tl) {
    var mins = {};
    if (keepOtherMins) for (var k in (s.mins || {})) if (+k !== st) mins[k] = s.mins[k];
    var w = {}; w[st] = 1;
    var s2 = {}; for (var key in s) s2[key] = s[key];
    s2.weights = w; s2.caps = {}; s2.mins = mins;
    var P = this.buildPool(s2);
    if (P.error) return null;
    var res = solveLP(this.buildLP(P, s2, []), tl || 10), cols = res.Columns || {}, items = [];
    if (res.Status === 'Infeasible') return null;
    P.pool.forEach(function (c, j) { var col = cols['x' + j]; if (col && col.Primal > 0.5) items.push(c.it); });
    if (!items.length) return null;
    return this.eff(this.totals(items, s2).t, s2, true)[st];
  };

  /* Quand aucun stuff ne respecte tous les minimums : quel minimum bloque ? */
  Engine.prototype.diagnose = function (s, solveLP, onProgress) {
    var self = this, keys = Object.keys(s.mins || {}).map(Number), out = [];
    keys.forEach(function (st, i) {
      if (onProgress) onProgress(i, keys.length * 2);
      var mx = self.maxStat(s, st, false, solveLP, 8);
      if (mx == null || mx < +s.mins[st]) out.push({ st: st, min: +s.mins[st], max: mx, alone: true });
    });
    if (out.length) return out;
    keys.forEach(function (st, i) {
      if (onProgress) onProgress(keys.length + i, keys.length * 2);
      var mx = self.maxStat(s, st, true, solveLP, 10);
      if (mx == null || mx < +s.mins[st]) out.push({ st: st, min: +s.mins[st], max: mx, alone: false });
    });
    return out;
  };

  /* Réglages de la page (stats par nom) -> réglages du moteur (stats par indice). */
  /* L'Initiative « Base » du jeu = tes caracs × PV actuels / PV max (9 573, 6 019, 1 087… selon les PV du Crâ de Karl),
     plus les cartes d'Initiative. Avant sv 3, Ton perso recopiait cette page : valeur ignorée. Depuis sv 3, Ton perso
     suit le Bilan du run : l'Initiative saisie est celle des cartes (+100 à +500), et le site ajoute les caracs. */
  function noIni(b, I, sv) {
    if (!(sv >= 3)) delete b[I.Initiative];
    /* Avant sv 2, Ton perso recopiait la page « Base » du jeu : Tacle, Fuite, retraits et esquives y contiennent la part de
       l'Agilité et de la Sagesse, calculée maintenant. Ces valeurs-là sont ignorées ; depuis sv 2, ce sont les cartes. */
    if (!(sv >= 2)) for (var k = 0; k < DER.length; k++) delete b[I[DER[k]]];
    return b;
  }
  Engine.prototype.fromUI = function (U) {
    var I = this.idx;
    function m(o, skipZero) {
      var r = {};
      for (var k in (o || {})) {
        var v = o[k];
        if (v === '' || v == null || I[k] == null || isNaN(+v)) continue;
        if (skipZero && +v === 0) continue;
        r[I[k]] = +v;
      }
      return r;
    }
    var q = U.equiv || {}, out = {
      level: +U.level || 200, minItemLevel: +U.minItemLevel || 1, apogee: !!U.apogee,
      tier: +U.tier || 0, base: noIni(m(U.base), I, U.sv), exo: U.exo || {}, fmb: m(U.fmb),
      pnu: U.pnu === '' || U.pnu == null || isNaN(+U.pnu) ? null : Math.max(0, +U.pnu), xc: U.xc || {},
      weights: m(U.weights), mins: m(U.mins), caps: m(U.caps), items: U.items || {},
      nResults: +U.nResults || 3, diff: +U.diff || 2, timeLimit: +U.timeLimit || 30,
      equiv: { pow: !!q.pow, dmg: !!q.dmg, crit: !!q.crit },
      pet: U.pet !== false, dropOnly: !!U.dropOnly, bossOnly: !!U.bossOnly, parcho: U.parcho || {}
    };
    return out;
  };

  var ELEM = {
    'Neutre': { c: 'Strength', d: 'Neutral Damage', col: '#7b7f86' }, 'Terre': { c: 'Strength', d: 'Earth Damage', col: '#94592a' },
    'Feu': { c: 'Intelligence', d: 'Fire Damage', col: '#e0480b' }, 'Eau': { c: 'Chance', d: 'Water Damage', col: '#1a6fc4' },
    'Air': { c: 'Agility', d: 'Air Damage', col: '#2f9a47' }
  };
  var DAMAGE_KEYS = ['Strength', 'Intelligence', 'Chance', 'Agility', 'Power', 'Damage', 'Neutral Damage', 'Earth Damage',
    'Fire Damage', 'Water Damage', 'Air Damage', '% Spell Damage', '% Ranged Damage', '% Melee Damage'];
  /* Poids d'un préréglage : 1 point de carac de l'élément = 1, 1 dommage de l'élément = ratio.
     Puissance et Dommages passent par les équivalences (cochées par défaut), donc pas de poids propre. */
  function presetWeights(elems, ratio, portee) {
    var w = {}, n = elems.length || 1;
    function add(k, v) { w[k] = Math.round(((w[k] || 0) + v) * 1000) / 1000; }
    elems.forEach(function (e) { add(ELEM[e].c, 1 / n); add(ELEM[e].d, ratio / n); });
    w['% Spell Damage'] = 15;
    if (portee === 'distance') w['% Ranged Damage'] = 15;
    if (portee === 'melee') w['% Melee Damage'] = 15;
    return w;
  }
  var MERGED = [['pow', 'Power'], ['dmg', 'Damage'], ['crit', 'Critical Damage']];
  var RES5 = ['% Neutral Resistance', '% Earth Resistance', '% Fire Resistance', '% Water Resistance', '% Air Resistance'];
  function defaults() {
    var w = presetWeights(['Feu'], 2, 'distance');
    var caps = { 'AP': 12, 'MP': 6, 'Range': 4 };
    RES5.forEach(function (r) { caps[r] = 30; });
    return {
      v: 1, elems: ['Feu'], ratio: 2, portee: 'distance', level: 200, minItemLevel: 1, apogee: true, tier: 0,
      exo: { AP: true, MP: true, Range: false }, base: { 'AP': 7, 'MP': 3 }, equiv: { pow: true, dmg: true, crit: false },
      weights: w, mins: {}, caps: caps,
      items: {},
      nResults: 3, diff: 2, timeLimit: 30, pet: true, dropOnly: false, bossOnly: false, parcho: {}
    };
  }

  Engine.TIERS = TIERS; Engine.TIER_NAMES = TIER_NAMES; Engine.SLOTS = SLOTS; Engine.FR = FR; Engine.FV = 13;
  Engine.ELEM = ELEM; Engine.DAMAGE_KEYS = DAMAGE_KEYS; Engine.RES5 = RES5; Engine.MERGED = MERGED; Engine.CARACS = CARACS; Engine.ELDMG = ELDMG;
  /* ---------- codes de partage (un stuff, ou tous ses profils) : JSON → deflate → base62.
     Une adresse d'artefact ne transmet après « # » que lettres, chiffres et tirets : d'où le base62 et le préfixe
     « st- » (stuff) ou « pf- » (profils). Lettre de format : z = compressé, r = brut (navigateur sans compression). ---------- */
  var B62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  function num62(v, w) { var s = ''; for (var k = 0; k < w; k++) { s = B62.charAt(v % 62) + s; v = Math.floor(v / 62); } return s; }
  function b62enc(bytes) {                       // longueur sur 3 caractères, puis 6 caractères par bloc de 4 octets
    var n = bytes.length, s = num62(n, 3);
    for (var i = 0; i < n; i += 4) {
      var v = 0;
      for (var j = 0; j < 4; j++) v = v * 256 + (i + j < n ? bytes[i + j] : 0);
      s += num62(v, 6);
    }
    return s;
  }
  function b62dec(s) {
    function val(a, b) {
      var v = 0;
      for (var k = a; k < b; k++) { var c = B62.indexOf(s.charAt(k)); if (c < 0) throw new Error('code abîmé'); v = v * 62 + c; }
      return v;
    }
    var n = val(0, 3);
    if (s.length < 3 + 6 * Math.ceil(n / 4)) throw new Error('code incomplet');
    var out = new Uint8Array(n);
    for (var i = 0, p = 3; i < n; i += 4, p += 6) {
      var v = val(p, p + 6);
      for (var j = 3; j >= 0; j--) { if (i + j < n) out[i + j] = v % 256; v = Math.floor(v / 256); }
    }
    return out;
  }
  function pipeStream(bytes, Stream) {
    var cs = new Stream('deflate-raw'), w = cs.writable.getWriter();
    w.write(bytes); w.close();
    return new Response(cs.readable).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  Engine.packCode = function (kind, obj) {
    var raw = new TextEncoder().encode(JSON.stringify(obj));
    var z = typeof CompressionStream === 'function'
      ? pipeStream(raw, CompressionStream).then(function (b) { return ['z', b]; }, function () { return ['r', raw]; })
      : Promise.resolve(['r', raw]);
    return z.then(function (x) { return kind + '-' + x[0] + b62enc(x[1]); });
  };
  Engine.unpackCode = function (text, kind) {   // accepte le code seul ou un lien qui le contient
    var m = new RegExp('(?:^|[^0-9A-Za-z])' + kind + '-([zr])([0-9A-Za-z]+)').exec(' ' + String(text || '').trim());
    if (!m) return Promise.reject(new Error('aucun code trouvé'));
    var bytes;
    try { bytes = b62dec(m[2]); } catch (e) { return Promise.reject(e); }
    var p = m[1] === 'r' ? Promise.resolve(bytes)
      : typeof DecompressionStream === 'function' ? pipeStream(bytes, DecompressionStream)
      : Promise.reject(new Error('navigateur trop ancien pour ce code'));
    return p.then(function (b) { return JSON.parse(new TextDecoder().decode(b)); });
  };

  Engine.presetWeights = presetWeights; Engine.defaults = defaults; Engine.isPet = isPet; Engine.PARCHO = PARCHO; Engine.PARCHO_VAL = PARCHO_VAL; Engine.ALEA_W = ALEA_W; Engine.XC_W = XC_W; Engine.CARD_W = CARD_W; Engine.APO_CAP = APO_CAP; Engine.SET_CAP = SET_CAP; Engine.TYPE_POW = TYPE_POW; Engine.GAME_CAP = GAME_CAP;
  if (typeof module === 'object' && module.exports) module.exports = Engine; else root.AleaEngine = Engine;
})(typeof self !== 'undefined' ? self : this);
