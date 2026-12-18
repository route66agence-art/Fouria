// Mode démonstration : mêmes fonctions que Supabase, mais tout reste dans la page (rien n'est enregistré).
const V = 'demo-vincent', T = 'demo-tina';
const P = (n) => 'demo/p' + n + '.jpg';
let nextId = 1000;
const wait = (ms = 120) => new Promise((r) => setTimeout(r, ms));

function seed(empty) {
  const db = { profils: [], seances: [], visites: [], soins: [], alimentation: [], ration: [] };
  if (empty) return db;
  db.profils = [{ id: V, code: 'v', prenom: 'Vincent' }, { id: T, code: 't', prenom: 'Tina' }];
  const s = (id, jour, who, activites, humeur, note, photos = [], niv) => db.seances.push({ id, jour, auteur: who === 'v' ? V : T, activites, humeur, note, photos, niveau_debut: niv ? niv[0] : null, niveau_fin: niv ? niv[1] : null });
  s(1, '2026-12-16', 't', [['Pansage', '15 min'], ['Balade', '45 min']], '😊 Content', 'Très calme en extérieur, beau pas allongé.', [P(1), P(3), P(4)]);
  s(2, '2026-12-14', 'v', [['Travail monté', '30 min'], ['TT', '20 min']], '🤩 Joueur', 'Plein d’énergie, bon travail sur les transitions.', [P(2), P(3)], [7, 3]);
  s(3, '2026-12-13', 't', [['Longe', '20 min'], ['Broutage', '30 min']], '😴 Fatigué', 'Un peu mou, séance courte.');
  s(4, '2026-12-11', 'v', [['Soins', '10 min'], ['Pansage', '30 min']], '😌 Calme', 'Pieds curés, crème sur le petit bobo du postérieur gauche.', [P(2)]);
  s(5, '2026-12-09', 't', [['Pansage', '15 min'], ['Travail à pied', '30 min']], '😊 Content', 'Travail en main au carré, très attentive.');
  s(6, '2026-12-09', 'v', [['Broutage', '45 min']], '😌 Calme', 'Passé en fin d’après-midi après Tina, broutage au pré.');
  s(7, '2026-12-07', 't', [['TT', '30 min'], ['Pansage', '15 min']], '😬 Nerveux', 'Vent fort, un peu sur l’œil au début puis mieux.', [P(4)], [8, 4]);
  s(8, '2026-12-06', 'v', [['Balade', '1h15']], '🤩 Joueur', 'Grande balade en forêt, quelques galops.');
  s(9, '2026-12-04', 't', [['Longe', '25 min']], '😤 Têtu', 'Refusait le galop à main gauche.');
  s(10, '2026-12-02', 'v', [['Soins', '45 min'], ['Pansage', '20 min']], '😌 Calme', 'Passage du maréchal, rien à signaler.');
  let z = 7; const rnd = () => { z = (z * 16807) % 2147483647; return z / 2147483647; };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const combos = [[['Pansage', '15 min'], ['Balade', '45 min']], [['Travail monté', '45 min']], [['TT', '25 min'], ['Pansage', '15 min']], [['Longe', '25 min']], [['Broutage', '40 min']], [['Travail à pied', '30 min'], ['Pansage', '10 min']], [['Balade', '1h15']], [['Travail monté', '30 min'], ['TT', '20 min']], [['Soins', '15 min'], ['Pansage', '20 min']], [['Longe', '20 min'], ['Broutage', '30 min']]];
  const moods = ['😌 Calme', '😊 Content', '😊 Content', '🤩 Joueur', '😴 Fatigué', '😬 Nerveux', '😤 Têtu', '😌 Calme', '🤕 Pas en forme'];
  const notes = ['Bonne séance, attentive.', 'Un peu distraite au début.', 'Très bien au pas et au trot.', 'Météo humide, séance courte.', 'Calme et coopérative.', 'A tiré au renard une fois, rien de grave.', 'Belle détente en fin de séance.'];
  let id = 100;
  for (let t = Date.UTC(2026, 8, 1); t <= Date.UTC(2026, 10, 30); t += 864e5) {
    if (rnd() > 0.42) continue;
    const jour = new Date(t).toISOString().slice(0, 10), d = pick(combos).map((x) => [...x]);
    const who = rnd() < 0.5 ? 'v' : 't';
    let niv = null;
    if (d.some(([a]) => a === 'TT')) { const a0 = 5 + Math.floor(rnd() * 5); niv = [a0, Math.max(0, a0 - 2 - Math.floor(rnd() * 3))]; }
    s(id++, jour, who, d, pick(moods), pick(notes), [], niv);
  }
  const vis = [['2026-12-18', V], ['2026-12-20', T], ['2026-12-21', V], ['2026-12-23', T], ['2026-12-27', V], ['2026-12-28', T], ['2027-01-03', V], ['2027-01-04', T]];
  db.visites = vis.map(([jour, auteur], i) => ({ id: 500 + i, jour, auteur }));
  const so = (id, type, jour, fait, by, auteur, note = '') => db.soins.push({ id, type, jour, fait, fait_par: by, auteur, note });
  so(1, 'Vermifuge', '2027-01-10', false, null, V);
  so(2, 'Maréchal', '2027-01-24', false, null, T);
  so(3, 'Vaccin grippe-tétanos', '2027-03-03', false, null, V);
  so(4, 'Maréchal', '2026-12-02', true, V, V);
  so(5, 'Dentiste', '2026-11-18', true, T, T);
  so(6, 'Vermifuge', '2026-10-15', true, V, V);
  db.alimentation = [
    { id: 1, jour: '2026-12-15', auteur: V, changement: 'Ajout d’un complément articulations, 1 mesure le matin', note: '' },
    { id: 2, jour: '2026-12-01', auteur: T, changement: 'Passage au foin de 2e coupe', note: '' },
    { id: 3, jour: '2026-11-15', auteur: V, changement: 'Granulés : 1,5 kg / jour → 2 × 1 kg / jour', note: '' }
  ];
  db.ration = [{ element: 'Foin', quantite: 'À volonté', ordre: 1 }, { element: 'Granulés', quantite: '2 × 1 kg / jour', ordre: 2 }, { element: 'Complément articulations', quantite: '1 mesure le matin', ordre: 3 }];
  return db;
}

export function makeDemoApi(opts) {
  const db = seed(opts.empty);
  let uid = opts.me === 't' ? T : V;
  let session = null;
  const listeners = [];
  const changed = () => setTimeout(() => listeners.forEach((f) => f()), 50);
  const fail = () => { if (window.__fouriaFail) throw new Error('Réseau indisponible (simulation)'); };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  return {
    demo: true,
    async session() { await wait(200); return session; },
    async login(email, password) {
      await wait(300);
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !password) { const e = new Error('Invalid login credentials'); e.status = 400; throw e; }
      if (opts.empty) uid = 'demo-nouveau';
      session = { user: { id: uid, email } };
      return session;
    },
    async logout() { session = null; },
    onAuth() {},
    async loadAll() { await wait(); fail(); return clone(db); },
    async setProfile(code, prenom) { await wait(); fail(); if (db.profils.some((p) => p.code === code)) throw new Error('duplicate key'); db.profils.push({ id: uid, code, prenom }); changed(); },
    async insertSeance(row) { await wait(); fail(); const id = nextId++; db.seances.push({ id, auteur: uid, ...clone(row) }); changed(); return id; },
    async updateSeance(id, row) { await wait(); fail(); const s = db.seances.find((x) => x.id === id); if (!s || s.auteur !== uid) throw new Error('refusé'); Object.assign(s, clone(row)); changed(); },
    async deleteSeance(id) { await wait(); fail(); db.seances = db.seances.filter((x) => !(x.id === id && x.auteur === uid)); changed(); },
    async uploadPhoto(blob) {
      await wait(); fail();
      return await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
    },
    async removePhotos() {},
    async signUrls(paths) { const m = window.__FOURIA_PICS__ || {}; return Object.fromEntries(paths.map((p) => [p, m[p] || p])); },
    async addVisit(jour) { await wait(60); fail(); db.visites.push({ id: nextId++, jour, auteur: uid }); changed(); },
    async removeVisit(jour) { await wait(60); fail(); db.visites = db.visites.filter((x) => !(x.jour === jour && x.auteur === uid)); changed(); },
    async addSoin(row) { await wait(); fail(); db.soins.push({ id: nextId++, auteur: uid, ...clone(row) }); changed(); },
    async markSoinDone(id, jour) { await wait(); fail(); const s = db.soins.find((x) => x.id === id); Object.assign(s, { fait: true, fait_par: uid, jour }); changed(); },
    async deleteSoin(id) { await wait(); fail(); db.soins = db.soins.filter((x) => !(x.id === id && x.auteur === uid)); changed(); },
    async addAlim(row, element, quantite, ordre) {
      await wait(); fail();
      const r = db.ration.find((x) => x.element === element);
      if (r) r.quantite = quantite; else db.ration.push({ element, quantite, ordre });
      db.alimentation.push({ id: nextId++, auteur: uid, ...clone(row) }); changed();
    },
    async deleteAlim(id) { await wait(); fail(); db.alimentation = db.alimentation.filter((x) => !(x.id === id && x.auteur === uid)); changed(); },
    subscribe(cb) { listeners.push(cb); return {}; }
  };
}
