import { DCLogic } from './runtime.js';
import { buildXlsx } from './xlsx.js';

const pad = (n) => String(n).padStart(2, '0');
const keyOf = (dt) => dt.getFullYear() + '-' + pad(dt.getMonth() + 1) + '-' + pad(dt.getDate());
const todayK = () => keyOf(new Date());
const addDays = (k, n) => { const [y, m, d] = k.split('-').map(Number); return keyOf(new Date(y, m - 1, d + n)); };
const toFr = (k) => k.split('-').reverse().join('/');
const fourMonthsStart = (k) => { const [y, m] = k.split('-').map(Number); return keyOf(new Date(y, m - 4, 1)); };

const WHO = { v: { label: 'Vincent', col: '#3D6AA8' }, t: { label: 'Tina', col: '#3A7558' } };
const actList = ['Travail monté', 'Travail à pied', 'TT', 'Longe', 'Balade', 'Broutage', 'Pansage', 'Soins', 'Autre'];
const moodList = [['😌', 'Calme'], ['😊', 'Content'], ['🤩', 'Joueur'], ['😴', 'Fatigué'], ['😬', 'Nerveux'], ['😤', 'Têtu'], ['🤕', 'Pas en forme']];
const moodName = (m) => String(m || '').split(' ').slice(1).join(' ');

export const parseDur = (raw) => {
  const t = String(raw || '').toLowerCase().replace(/\s+/g, '').replace(/heures?/g, 'h').replace(/minutes?|mins?|mn/g, 'm');
  if (!t) return { empty: true };
  if (/^0+(h|m|h0+m?)?$/.test(t)) return { err: 'La durée ne peut pas être nulle' };
  if (/^\d+$/.test(t)) return { err: 'Précisez min ou h, par exemple ' + t + ' min' };
  let m = t.match(/^(\d+)h(\d{1,2})?m?$/); if (m && Number(m[2] || 0) > 59) return { err: 'Les minutes vont de 0 à 59, par exemple 1h45' }; if (m) return { min: Number(m[1]) * 60 + Number(m[2] || 0) };
  m = t.match(/^(\d+)m$/); if (m) return { min: Number(m[1]) };
  return { err: 'Non compris : écrivez par exemple 15 min, 1 h ou 1h15' };
};
const fmtDur = (n) => (n < 60 ? n + ' min' : Math.floor(n / 60) + ' h' + (n % 60 ? ' ' + pad(n % 60) : ''));

// Réduit une photo avant l'envoi (1600 px maximum, JPEG).
async function shrink(file) {
  const MAX = 1600;
  let src;
  try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) {
    src = await new Promise((res, rej) => { const img = new Image(); img.onload = () => res(img); img.onerror = () => rej(new Error('image')); img.src = URL.createObjectURL(file); });
  }
  const w0 = src.width, h0 = src.height, r = Math.min(1, MAX / Math.max(w0, h0));
  const c = document.createElement('canvas'); c.width = Math.round(w0 * r); c.height = Math.round(h0 * r);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('image'))), 'image/jpeg', 0.82));
}

export function makeComponent(api) {
  return class Component extends DCLogic {
    constructor(p) {
      super(p);
      const today = todayK(), [ty, tm] = today.split('-').map(Number);
      this.uid = null; this.profils = []; this.urlCache = {}; this.urlTime = 0; this.f = {};
      this.state = {
        phase: 'loading', home: true, loadErr: false, loginErr: '', loginBusy: false, whoErr: '', toast: '', busy: '', ask: null,
        sList: [], soinList: [], alimHist: [], ration: [], visList: [],
        confirmDel: false, tab: 'plan', who: 'all', sante: 'todo', form: null, acts: [], mood: 'Content', day: today, soinMode: 'plan', stats: false,
        period: '4m', pick: null, fromK: fourMonthsStart(today), toK: today, pkY: ty, pkM: tm, monthOff: 0, act: 'all', menu: false, dates: {}, dp: null,
        detail: null, zoom: null, fPhotos: [], editing: false, durs: {}, touched: {}, tt: [0, 0], fNote: '', soinType: 'Vermifuge', dpY: ty, dpM: tm, alimItem: 'Granulés'
      };
    }

    componentDidMount() {
      this._rs = () => this.forceUpdate();
      window.addEventListener('resize', this._rs);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && this.state.phase === 'app') { this.forceUpdate(); this.scheduleReload(); } });
      api.onAuth((ev) => { if (ev === 'SIGNED_OUT' && this.state.phase === 'app') this.setState({ phase: 'login' }); });
      this.start();
    }

    // ---------- chargement et connexion ----------
    async start() {
      this.setState({ phase: 'loading', loadErr: false });
      try {
        const ses = await api.session();
        if (!ses) return this.setState({ phase: 'login' });
        this.uid = ses.user.id;
        await this.enter();
      } catch (e) {
        this.setState({ phase: 'loading', loadErr: true });
      }
    }
    async enter() {
      await this.reload();
      if (!this.profils.find((p) => p.id === this.uid)) return this.setState({ phase: 'who' });
      this.setState({ phase: 'app' });
      if (!this._sub) this._sub = api.subscribe(() => this.scheduleReload());
    }
    scheduleReload() { clearTimeout(this._rt); this._rt = setTimeout(() => this.reload().catch(() => {}), 250); }
    async reload() {
      const raw = await api.loadAll();
      this.profils = raw.profils;
      const prof = (id) => raw.profils.find((p) => p.id === id) || {};
      if (Date.now() - this.urlTime > 12 * 3600e3) { this.urlCache = {}; this.urlTime = Date.now(); }
      const need = [...new Set(raw.seances.flatMap((r) => r.photos || []))].filter((p) => !this.urlCache[p]);
      if (need.length) { try { Object.assign(this.urlCache, await api.signUrls(need)); } catch (e) { /* photos indisponibles */ } }
      const sList = raw.seances.map((r) => ({
        id: r.id, k: r.jour, c: prof(r.auteur).code || '?', mine: r.auteur === this.uid, d: Array.isArray(r.activites) ? r.activites : [],
        ...(r.niveau_debut != null && r.niveau_fin != null ? { niv: [r.niveau_debut, r.niveau_fin] } : {}),
        mood: r.humeur || '', note: r.note || '', paths: r.photos || [], pics: (r.photos || []).map((p) => this.urlCache[p]).filter(Boolean)
      }));
      const soinList = raw.soins.map((r) => ({ id: r.id, t: r.type, k: r.jour, done: r.fait, who: prof(r.fait_par).prenom || '?', n: r.note || '', mine: r.auteur === this.uid }));
      const alimHist = raw.alimentation.map((r) => ({ id: r.id, k: r.jour, who: prof(r.auteur).prenom || '?', t: r.changement, n: r.note || '', mine: r.auteur === this.uid }));
      const ration = raw.ration.slice().sort((a, b) => (a.ordre - b.ordre) || (a.element < b.element ? -1 : 1)).map((r) => [r.element, r.quantite, r.ordre]);
      const visList = raw.visites.map((r) => ({ k: r.jour, c: prof(r.auteur).code || '?', mine: r.auteur === this.uid }));
      const st = { sList, soinList, alimHist, ration, visList };
      if (this.state.detail != null && !sList.some((x) => x.id === this.state.detail)) Object.assign(st, { detail: null, zoom: null, confirmDel: false });
      this.setState(st);
    }
    me() { return this.profils.find((p) => p.id === this.uid) || {}; }
    async login(e) {
      if (e && e.preventDefault) e.preventDefault();
      if (this.state.loginBusy) return;
      const email = (this.f.email || '').trim(), pass = this.f.pass || '';
      if (!email || !pass) return this.setState({ loginErr: 'Indiquez votre e-mail et votre mot de passe.' });
      this.setState({ loginBusy: true, loginErr: '' });
      try {
        const ses = await api.login(email, pass);
        this.uid = ses.user.id; this.f = {};
        this.setState({ loginBusy: false, phase: 'loading', loadErr: false });
        await this.enter();
      } catch (err) {
        const bad = /invalid|credentials/i.test(String(err && err.message)) || (err && err.status === 400);
        if (!bad && this.uid) return this.setState({ loginBusy: false, phase: 'loading', loadErr: true });
        this.setState({ loginBusy: false, phase: 'login', loginErr: bad ? 'E-mail ou mot de passe incorrect.' : 'Connexion impossible pour l’instant. Vérifiez la connexion et réessayez.' });
      }
    }
    async logout() {
      try { await api.logout(); } catch (e) { /* déjà déconnecté */ }
      this.uid = null; this.profils = []; this.f = {};
      this.setState({ phase: 'login', home: true, stats: false, form: null, detail: null, sList: [], soinList: [], alimHist: [], ration: [], visList: [], loginErr: '', tab: 'plan' });
    }
    async chooseWho(code) {
      try { await api.setProfile(code, WHO[code].label); await this.enter(); } catch (e) {
        await this.reload().catch(() => {});
        this.setState({ whoErr: /duplicate|unique/i.test(String(e && e.message)) ? 'Ce prénom est déjà utilisé par l’autre compte.' : 'Enregistrement impossible. Vérifiez la connexion et réessayez.' });
      }
    }

    // Exécute un enregistrement : message d'attente, puis rechargement ; en cas d'échec, message clair.
    async run(label, fn) {
      if (this.state.busy) return false;
      this.setState({ busy: label });
      try { await fn(); await this.reload(); this.setState({ busy: '' }); return true; } catch (e) {
        console.error(e);
        this.setState({ busy: '' });
        this.toast('Échec de l’enregistrement. Vérifiez la connexion et réessayez.');
        return false;
      }
    }
    toast(msg) { clearTimeout(this._tt); this.setState({ toast: msg }); this._tt = setTimeout(() => this.setState({ toast: '' }), 5000); }
    vd(raw) {
      const m = String(raw || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (!m) return null;
      const d = Number(m[1]), mo = Number(m[2]), y = Number(m[3]); const t = new Date(Date.UTC(y, mo - 1, d));
      if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
      return y + '-' + pad(mo) + '-' + pad(d);
    }
    async pickPhotos(e) {
      const files = [...(e.target.files || [])]; e.target.value = '';
      if (!files.length) return;
      const room = 10 - this.state.fPhotos.length;
      if (room <= 0) return this.toast('10 photos au maximum par séance.');
      this.setState({ busy: 'Préparation des photos…' });
      const added = []; let failed = 0;
      for (const f of files.slice(0, room)) {
        try { const blob = await shrink(f); added.push({ src: URL.createObjectURL(blob), blob }); } catch (err) { failed++; }
      }
      this.setState({ busy: '', fPhotos: [...this.state.fPhotos, ...added] });
      if (failed) this.toast(failed > 1 ? failed + ' photos n’ont pas pu être lues.' : 'Une photo n’a pas pu être lue.');
      else if (files.length > room) this.toast('10 photos au maximum par séance.');
    }

    renderVals() {
      const s = this.state, set = (o) => () => this.setState(o);
      const today = todayK(), [curY, curM] = today.split('-').map(Number);
      const phase = s.phase;
      const base = {
        screenLoading: phase === 'loading', screenLogin: phase === 'login', screenWho: phase === 'who', screenApp: phase === 'app', isDemo: !!api.demo,
        loadingTxt: s.loadErr ? 'Impossible de joindre le serveur. Vérifiez la connexion.' : 'Chargement…', hasLoadErr: !!s.loadErr, retryLoad: () => this.start(),
        inEmail: (e) => { this.f.email = e.target.value; }, inPass: (e) => { this.f.pass = e.target.value; }, doLogin: (e) => this.login(e),
        hasLoginErr: !!s.loginErr, loginErr: s.loginErr, loginBtn: s.loginBusy ? 'Connexion…' : 'Se connecter',
        whoList: ['v', 't'].map((c) => { const taken = this.profils.some((p) => p.code === c && p.id !== this.uid); return { label: WHO[c].label, col: WHO[c].col, free: !taken, taken, pick: () => this.chooseWho(c) }; }),
        hasWhoErr: !!s.whoErr, whoErr: s.whoErr, doLogout: () => this.logout(),
        hasToast: !!s.toast, toast: s.toast, closeToast: set({ toast: '' }), busy: !!s.busy, busyTxt: s.busy,
        askOpen: !!s.ask, askTitle: s.ask ? s.ask.title : '', askText: s.ask ? s.ask.text : '', askBtn: s.ask ? s.ask.btn : '', askNo: set({ ask: null }),
        askYes: () => { const a = this.state.ask; this.setState({ ask: null }); if (a) a.run(); }
      };
      if (phase !== 'app') return base;

      const meCode = this.me().code;
      const WD = ['Dim.', 'Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.'], MNc = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
      const all = s.sList.map((x) => { const [y, m, d] = x.k.split('-').map(Number); const wd = new Date(y, m - 1, d).getDay(); return { ...x, date: WD[wd] + ' ' + (d === 1 ? '1er' : d) + ' ' + MNc[m - 1] + (y !== curY ? ' ' + y : ''), iso: pad(d) + '/' + pad(m) + '/' + y, acts: x.d.map(([a]) => a).join(' + '), photos: x.paths.length ? x.paths.length + (x.paths.length > 1 ? ' photos' : ' photo') : '' }; }).sort((a, b) => (a.k < b.k ? 1 : a.k > b.k ? -1 : (a.id < b.id ? 1 : -1)));
      all.forEach((x) => { const tot = x.d.reduce((a, [, v]) => a + (parseDur(v).min || 0), 0); x.duree = fmtDur(tot); x.det = x.d.map(([a, v]) => a + ' ' + fmtDur(parseDur(v).min || 0)).join(' · '); x.hasNiv = !!x.niv; x.nivTxt = x.niv ? x.niv[0] + ' → ' + x.niv[1] : ''; });
      const seances = all.filter((x) => (s.who === 'all' || x.c === s.who) && (s.act === 'all' || x.d.some(([a]) => (s.act === 'Autre' ? a.startsWith('Autre') : a === s.act)))).map((x) => ({ ...x, isV: x.c === 'v', isT: x.c === 't', niv: x.nivTxt, hasNote: !!x.note, hasPhotos: !!x.photos, noPhotos: !x.photos, open: set({ detail: x.id, zoom: null }) }));
      const filters = [['all', 'Toutes'], ['v', 'Vincent'], ['t', 'Tina']].map(([k, label]) => { const on = k === 'all' ? (s.who === 'all' && s.act === 'all') : s.who === k; return { label, on, off: !on, pick: set(k === 'all' ? { who: 'all', act: 'all', menu: false } : { who: k, menu: false }) }; });

      // Calendrier : visites prévues (contour) puis séances faites (plein)
      const visits = {};
      s.visList.filter((x) => x.k >= today).forEach((x) => { const cur = visits[x.k]; const nk = 'p' + x.c; visits[x.k] = !cur ? nk : (cur === nk ? cur : 'pvt'); });
      all.forEach((x) => { const cur = visits[x.k]; visits[x.k] = !cur || cur.startsWith('p') ? x.c : (cur.includes(x.c) ? cur : 'vt'); });
      const iPlanned = s.visList.some((x) => x.k === s.day && x.mine);
      const fem = (t) => /^(consultation|visite|vaccination|radio|échographie|prise de sang|ostéopathie)/i.test(t);
      const sante = {}; s.soinList.forEach((x) => { if (x.done) sante[x.k] = 's'; else if (sante[x.k] !== 's') sante[x.k] = 'sp'; });
      const MNs = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
      const longDate = (k) => { const [y, m, d] = k.split('-'); return (d === '01' ? '1er' : Number(d)) + ' ' + MNs[Number(m) - 1] + (Number(y) !== curY ? ' ' + y : ''); };
      const alim = {}; s.alimHist.forEach((h) => { alim[h.k] = true; });
      const mkMonth = (name, y, m, offset, days) => {
        const cells = [];
        for (let i = 0; i < offset; i++) cells.push({ blank: true });
        for (let d = 1; d <= days; d++) {
          const key = y + '-' + pad(m) + '-' + pad(d);
          const k = visits[key] || 'none';
          cells.push({ pvt: k === 'pvt', n: d, sel: key === s.day, s: sante[key] === 's', sp: sante[key] === 'sp', a: !!alim[key], none: k === 'none', v: k === 'v', t: k === 't', vt: k === 'vt', pv: k === 'pv', pt: k === 'pt', pick: set({ day: key }) });
        }
        return { name, cells };
      };
      const MN = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
      const monthAt = (i) => { const t = curY * 12 + (curM - 1) + s.monthOff + i, y = Math.floor(t / 12), m = t % 12 + 1; const off = (new Date(y, m - 1, 1).getDay() + 6) % 7, days = new Date(y, m, 0).getDate(); return mkMonth(MN[m - 1] + ' ' + y, y, m, off, days); };
      const frameH = window.innerWidth >= 600 ? Math.min(844, window.innerHeight - 24) : window.innerHeight;
      const dayLoad = all.filter((x) => x.k === s.day).length * 60 + (s.soinList.filter((x) => x.k === s.day).length + s.alimHist.filter((h) => h.k === s.day).length) * 22;
      const myDay = s.day <= today ? all.find((x) => x.k === s.day && x.mine) : null;
      const short = frameH - dayLoad < 700;
      const months = short ? [monthAt(0)] : [monthAt(0), monthAt(1)];
      const k = visits[s.day];
      const [yy, mm, dd] = s.day.split('-');
      const dayTitle = (s.day === today ? 'Aujourd’hui, le ' : 'Le ') + (Number(dd) === 1 ? '1er' : Number(dd)) + ' ' + MN[Number(mm) - 1].toLowerCase() + (Number(yy) !== curY ? ' ' + yy : '');
      let dayItems = [];
      s.visList.filter((x) => x.k === s.day && x.k >= today).forEach((x) => dayItems.push(x.mine ? 'Vous prévoyez d’y aller' : (WHO[x.c] ? WHO[x.c].label : '?') + ' prévoit d’y aller'));
      s.soinList.filter((x) => x.k === s.day).forEach((x) => dayItems.push('Santé · ' + x.t + (x.done ? (fem(x.t) ? ' faite par ' : ' fait par ') + x.who : (fem(x.t) ? ' prévue' : ' prévu'))));
      s.alimHist.filter((h) => h.k === s.day).forEach((h) => dayItems.push('Alimentation · ' + h.t + ' (' + h.who + ')'));
      const daySeances = all.filter((x) => x.k === s.day).map((x) => ({ who: WHO[x.c] ? WHO[x.c].label : '?', col: WHO[x.c] ? WHO[x.c].col : '#7A6447', det: x.det, duree: x.duree, mood: x.mood, nivTxt2: x.niv ? ' · TT ' + x.nivTxt : '', note: x.note, noteTxt: x.note ? ' · « ' + x.note + ' »' : '', open: set({ detail: x.id, zoom: null }) }));
      if (!dayItems.length && !daySeances.length) dayItems = ['Rien de noté ce jour-là.'];
      const santeTabs = [['todo', 'À venir'], ['done', 'Faits']].map(([key, label]) => ({ label, on: s.sante === key, off: s.sante !== key, pick: set({ sante: key }) }));
      const soins = s.soinList.filter((x) => (s.sante === 'todo') !== x.done).sort((a, b) => (s.sante === 'todo' ? 1 : -1) * (a.k < b.k ? -1 : a.k > b.k ? 1 : a.id - b.id)).map((x) => ({
        n: x.n || '', hasN: !!x.n, t: x.t, mine: x.mine,
        d: x.done ? (fem(x.t) ? 'Faite le ' : 'Fait le ') + longDate(x.k) + ' par ' + x.who : (fem(x.t) ? 'Prévue le ' : 'Prévu le ') + longDate(x.k), todo: !x.done,
        done: () => this.run('Enregistrement…', () => api.markSoinDone(x.id, today, this.uid)),
        del: () => this.setState({ ask: { title: 'Supprimer ce soin ?', text: x.t + ' · ' + longDate(x.k) + '.', btn: 'Supprimer', run: () => this.run('Suppression…', () => api.deleteSoin(x.id)) } })
      }));
      const soinTypeList = ['Consultation véto', 'Vermifuge', 'Maréchal', 'Vaccin', 'Dentiste', 'Ostéo', 'Autre'];
      const soinTypes = soinTypeList.map((label) => ({ label, on: s.soinType === label, off: s.soinType !== label, pick: set({ soinType: label }) }));
      const titles = { act: 'Activités', plan: 'Planning', sante: 'Santé', alim: 'Alimentation' };
      const tabs = ['plan', 'act', 'sante', 'alim'].map((key) => ({ label: titles[key], iPlan: key === 'plan', iAct: key === 'act', iSante: key === 'sante', iAlim: key === 'alim', color: s.tab === key && !s.home ? '#3E2D17' : '#7A6447', weight: s.tab === key && !s.home ? 800 : 600, pick: set({ home: false, tab: key, form: null, detail: null, zoom: null, stats: false, who: 'all', act: 'all', menu: false }) }));
      const acts = actList.map((label) => { const on = s.acts.includes(label); return { label, on, off: !on, pick: () => this.setState({ saveErr: '', acts: on ? s.acts.filter((a) => a !== label) : [...s.acts, label] }) }; });
      const chosen = s.acts.filter((a) => actList.includes(a));
      const actLines = chosen.map((label) => { const val = s.durs[label] || '', pr = parseDur(val), nm = 'dur' + actList.indexOf(label), shown = !!(pr.err && s.touched[label]); return { label, name: nm, val, ok: !shown, bad: shown, blur: () => setTimeout(() => { const a = document.activeElement; if (a && a.getAttribute && a.getAttribute('name') === nm) return; if (!this.state.touched[label]) this.setState({ touched: { ...this.state.touched, [label]: true } }); }, 0), msg: pr.err || '', isTT: label === 'TT', input: (e) => this.setState({ durs: { ...this.state.durs, [label]: e.target.value }, touched: { ...this.state.touched, [label]: false } }) }; });
      const totalMin = chosen.reduce((a, l) => a + (parseDur(s.durs[l]).min || 0), 0);
      const lvl = (cur) => Array.from({ length: 11 }, (_, v) => ({ v, sel: v === cur, unsel: v !== cur }));
      const moods = moodList.map(([e, label]) => ({ e, label, on: s.mood === label, off: s.mood !== label, pick: set({ mood: label }) }));
      const soinModes = [['plan', 'À planifier'], ['now', 'Fait aujourd’hui']].map(([key, label]) => ({ label, on: s.soinMode === key, off: s.soinMode !== key, pick: set({ soinMode: key, dates: { ...s.dates, Soin: undefined } }) }));

      // Statistiques
      const rng = s.period === 'custom' ? [s.fromK, s.toK] : s.period === 'y' ? [curY + '-01-01', curY + '-12-31'] : [fourMonthsStart(today), today];
      const inR = (k) => k >= rng[0] && k <= rng[1];
      const sel = all.filter((x) => inR(x.k));
      const MNshort = ['Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.'];
      const stMonthsRaw = []; { let [y, m] = rng[0].split('-').map(Number); const [y2, m2] = rng[1].split('-').map(Number); while ((y < y2 || (y === y2 && m <= m2)) && stMonthsRaw.length < 24) { const pre = y + '-' + pad(m); const xs = sel.filter((x) => x.k.startsWith(pre)); stMonthsRaw.push({ label: MNshort[m - 1] + (y !== curY ? ' ' + String(y).slice(2) : ''), v: xs.filter((x) => x.c === 'v').length, t: xs.filter((x) => x.c === 't').length }); m++; if (m > 12) { m = 1; y++; } } }
      const maxM = Math.max(1, ...stMonthsRaw.map((x) => x.v + x.t));
      const stMonths = stMonthsRaw.map((x) => ({ ...x, n: x.v + x.t, wv: Math.round(x.v / maxM * 100), wt: Math.round(x.t / maxM * 100) }));
      const nV = sel.filter((x) => x.c === 'v').length, nT = sel.filter((x) => x.c === 't').length;
      const tmA = {}; sel.forEach((x) => x.d.forEach(([a, v]) => { tmA[a] = (tmA[a] || 0) + (parseDur(v).min || 0); }));
      const maxA = Math.max(1, ...Object.values(tmA));
      const stActs = Object.entries(tmA).sort((a, b) => b[1] - a[1]).map(([label, m]) => ({ label, w: Math.round(m / maxA * 100), t: fmtDur(m) }));
      const moodScore = { Joueur: 5, Content: 5, Calme: 4, 'Têtu': 3, 'Fatigué': 2, Nerveux: 2, 'Pas en forme': 1 };
      const stMoods = moodList.map(([e, label]) => ({ e, label, n: sel.filter((x) => moodName(x.mood) === label).length }));
      const wk = {}; sel.forEach((x) => { const [y, m, d] = x.k.split('-').map(Number); const t = Date.UTC(y, m - 1, d); const mon = t - ((new Date(t).getUTCDay() + 6) % 7) * 864e5; (wk[mon] = wk[mon] || []).push(moodScore[moodName(x.mood)] || 3); });
      const wkKeys = Object.keys(wk).map(Number).sort((a, b) => a - b);
      const wkY = wkKeys.map((t) => { const v = wk[t].reduce((a, b) => a + b, 0) / wk[t].length; return Math.round((v - 1) / 4 * 100); });
      const fw = window.innerWidth >= 600 ? 390 : Math.min(window.innerWidth, 520); const colW = Math.max(4, (fw - 86 - 3 * Math.max(0, wkY.length - 1)) / Math.max(1, wkY.length)) + 3;
      const stWeeks = wkY.map((y, i) => { const n = wkY[i + 1]; const seg = n !== undefined; const h = seg ? 1.2 * Math.sqrt(1 + Math.pow((n - y) / colW, 2)) : 0; return { has: true, y, seg, a1: 100 - y - h, a2: 100 - y + h, b1: seg ? 100 - n - h : 0, b2: seg ? 100 - n + h : 0 }; });
      const fmtD = (k) => { const [y, m, d] = k.split('-').map(Number); return (d === 1 ? '1er' : d) + ' ' + MNc[m - 1] + (y !== curY ? ' ' + y : ''); };
      const wkLbl = (t) => fmtD(new Date(t).toISOString().slice(0, 10));
      const ttS = sel.filter((x) => x.niv).slice().reverse();
      const stTT = ttS.map((x) => { const col = WHO[x.c] ? WHO[x.c].col : '#7A6447'; const [a, b] = x.niv; return { col, a: a * 10, b: b * 10, lo: Math.min(a, b) * 10, h: Math.abs(a - b) * 10 }; });
      const ttAvg = ttS.length ? ttS.reduce((acc, x) => acc + (x.niv[0] - x.niv[1]), 0) / ttS.length : 0;
      const dayDiff = (k) => { const [y, m, d] = k.split('-').map(Number); return Math.round((Date.UTC(curY, curM - 1, Number(today.slice(8))) - Date.UTC(y, m - 1, d)) / 864e5); };
      const lastBy = {}; s.soinList.filter((x) => x.done).forEach((x) => { if (!lastBy[x.t] || lastBy[x.t].k < x.k) lastBy[x.t] = x; });
      const stSoins = Object.values(lastBy).sort((a, b) => (a.k < b.k ? 1 : -1)).map((x) => { const n = dayDiff(x.k); return { t: x.t, d: longDate(x.k), ago: n <= 0 ? 'aujourd’hui' : n === 1 ? 'hier' : 'il y a ' + n + ' jours' }; });
      const ttTxt = ttAvg >= 0 ? '−' + ttAvg.toFixed(1).replace('.', ',') : '+' + (-ttAvg).toFixed(1).replace('.', ',');
      const statVals = { stMonths, stVisitTxt: 'Sur la période : ' + (nV + nT) + ' visite' + (nV + nT > 1 ? 's' : '') + ', Vincent ' + nV + ' et Tina ' + nT + '.', stActs, stNoData: !sel.length, stMoods, stWeeks, stW0: wkKeys.length ? wkLbl(wkKeys[0]) : '', stW1: wkKeys.length ? wkLbl(wkKeys[wkKeys.length - 1]) : '', stPeriodTxt: 'Du ' + fmtD(rng[0]) + ' au ' + fmtD(rng[1]), stTTn: ttS.length + ' séance' + (ttS.length > 1 ? 's' : '') + ' TT', stHasTT: ttS.length > 0, stTT, stTTavg: ttS.length ? ttTxt.replace('−', '') : '', stTT0: ttS.length ? fmtD(ttS[0].k) : '', stTT1: ttS.length ? fmtD(ttS[ttS.length - 1].k) : '', stSoins, noStSoins: !stSoins.length };

      const detailX = all.find((y) => y.id === s.detail);
      const dt = (() => {
        const x = detailX; if (!x) return { lines: [], pics: [] };
        return {
          ...x, hasNote: !!x.note, niv: x.nivTxt, lines: x.d.map(([a, v]) => ({ a, d: fmtDur(parseDur(v).min || 0) })), isV: x.c === 'v', isT: x.c === 't', mine: x.mine, hasPhotos: !!x.pics.length,
          pics: x.pics.map((src) => ({ src, zoom: set({ zoom: src }) })),
          edit: () => {
            this.f = {};
            const fPhotos = x.paths.map((p) => ({ src: this.urlCache[p] || p, path: p }));
            this.setState({ form: 'seance', editing: true, editId: x.id, detail: null, zoom: null, fPhotos, acts: x.d.map(([a]) => (a.startsWith('Autre') ? 'Autre' : a)), durs: Object.fromEntries(x.d.map(([a, v]) => [a.startsWith('Autre') ? 'Autre' : a, v])), autreTxt: ((x.d.find(([a]) => a.startsWith('Autre : ')) || [''])[0]).replace('Autre : ', ''), touched: {}, tt: x.niv ? [...x.niv] : [0, 0], mood: moodName(x.mood) || 'Content', fNote: x.note, dates: { Seance: x.iso }, saveErr: '' });
          }
        };
      })();

      const defSeance = s.tab === 'plan' && s.day <= today ? toFr(s.day) : toFr(today);
      const newSeance = { form: 'seance', editing: false, dates: {}, fPhotos: [], durs: {}, touched: {}, tt: [0, 0], fNote: '', autreTxt: '', saveErr: '', acts: [], mood: 'Content' };

      return {
        ...base, ...statVals,
        tabTitle: titles[s.tab], showStats: s.stats, customPeriod: s.period === 'custom', fromVal: s.fromTxt ?? toFr(s.fromK), toVal: s.toTxt ?? toFr(s.toK),
        openFrom: () => { const [y, m] = this.state.fromK.split('-').map(Number); this.setState({ pick: this.state.pick === 'from' ? null : 'from', pkY: y, pkM: m }); },
        openTo: () => { const [y, m] = this.state.toK.split('-').map(Number); this.setState({ pick: this.state.pick === 'to' ? null : 'to', pkY: y, pkM: m }); },
        pickOpen: !!s.pick, pickTitle: MN[s.pkM - 1] + ' ' + s.pkY + (s.pick === 'from' ? ' · début' : ' · fin'),
        pkPrev: () => this.setState(this.state.pkM === 1 ? { pkM: 12, pkY: this.state.pkY - 1 } : { pkM: this.state.pkM - 1 }),
        pkNext: () => this.setState(this.state.pkM === 12 ? { pkM: 1, pkY: this.state.pkY + 1 } : { pkM: this.state.pkM + 1 }),
        pickCells: (() => { const off = (new Date(s.pkY, s.pkM - 1, 1).getDay() + 6) % 7, days = new Date(s.pkY, s.pkM, 0).getDate(), cur = s.pick === 'from' ? s.fromK : s.toK, out = []; for (let i = 0; i < off; i++) out.push({ blank: true }); for (let d = 1; d <= days; d++) { const key = s.pkY + '-' + pad(s.pkM) + '-' + pad(d); out.push({ n: d, sel: key === cur, plain: key !== cur, pick: () => this.setState(this.state.pick === 'from' ? { fromK: key, fromTxt: undefined, pick: null, rangeErr: '' } : { toK: key, toTxt: undefined, pick: null, rangeErr: '' }) }); } return out; })(),
        periods: [['4m', '4 derniers mois'], ['y', 'Année'], ['custom', 'Choisir les dates']].map(([kk, label]) => ({ label, on: s.period === kk, off: s.period !== kk, pick: set({ period: kk, exportMsg: '', rangeErr: '' }) })),
        openStats: set({ stats: true, exportMsg: '' }), closeStats: set({ stats: false, pick: null }), isAct: s.tab === 'act', isPlan: s.tab === 'plan', hasDetail: !!detailX, daySeances, backLbl: s.tab === 'plan' ? 'Planning' : 'Activités',
        closeDetail: set({ detail: null, zoom: null }), hasZoom: !!s.zoom, zoomSrc: s.zoom || '', closeZoom: set({ zoom: null }), dt,
        fNote: s.fNote, hasActs: chosen.length > 0, actLines, totalTxt: totalMin ? fmtDur(totalMin) : '—',
        ttS: Object.fromEntries(Array.from({ length: 11 }, (_, v) => ['s' + v, v === s.tt[0]])), ttE: Object.fromEntries(Array.from({ length: 11 }, (_, v) => ['s' + v, v === s.tt[1]])), ttStartPick: (e) => this.setState({ tt: [Number(e.target.value), this.state.tt[1]] }), ttEndPick: (e) => this.setState({ tt: [this.state.tt[0], Number(e.target.value)] }),
        confirmDel: s.confirmDel && !!detailX, askDel: set({ confirmDel: true }), cancelDel: set({ confirmDel: false }),
        doDel: async () => { const x = detailX; if (!x) return; this.setState({ confirmDel: false }); const ok = await this.run('Suppression…', () => api.deleteSeance(x.id)); if (ok) { this.setState({ detail: null, zoom: null }); api.removePhotos(x.paths).catch(() => {}); } },
        chFrom: (e) => { const kk = this.vd(e.target.value); this.setState(kk ? { fromK: kk, fromTxt: undefined, rangeErr: '' } : { fromTxt: e.target.value, rangeErr: 'Date de début non valide (jj/mm/aaaa).' }); },
        chTo: (e) => { const kk = this.vd(e.target.value); this.setState(kk ? { toK: kk, toTxt: undefined, rangeErr: '' } : { toTxt: e.target.value, rangeErr: 'Date de fin non valide (jj/mm/aaaa).' }); },
        hasRangeErr: !!(s.rangeErr || (s.period === 'custom' && s.fromK > s.toK)), rangeErr: s.rangeErr || 'La date de début est après la date de fin.',
        hasExportMsg: !!s.exportMsg, exportMsg: s.exportMsg || '', meTxt: 'Connecté : ' + (this.me().prenom || '?'),
        exportXl: () => {
          if (s.period === 'custom' && (s.fromK > s.toK || s.rangeErr)) return this.setState({ exportMsg: 'Corrigez d’abord les dates de la période.' });
          const rowsS = [['Date', 'Cavalier', 'Activité', 'Durée', 'Durée séance', 'Humeur', 'TT début', 'TT fin', 'TT baisse', 'Notes', 'Photos']];
          sel.slice().reverse().forEach((x) => { const tot = x.d.reduce((a, [, v]) => a + (parseDur(v).min || 0), 0); x.d.forEach(([a, v]) => { const tt = a === 'TT' && x.niv; rowsS.push([x.k, WHO[x.c] ? WHO[x.c].label : '?', a, parseDur(v).min || 0, tot, moodName(x.mood), tt ? x.niv[0] : '', tt ? x.niv[1] : '', tt ? x.niv[0] - x.niv[1] : '', x.note, x.paths.length]); }); });
          const rowsH = [['Date', 'Soin', 'Statut', 'Fait par', 'Notes']];
          s.soinList.filter((x) => inR(x.k) || !x.done).slice().sort((a, b) => (a.k < b.k ? -1 : 1)).forEach((x) => rowsH.push([x.k, x.t, x.done ? 'Fait' : 'Prévu', x.done ? x.who : '', x.n || '']));
          const rowsA = [['Date', 'Par', 'Changement', 'Notes']];
          s.alimHist.filter((h) => inR(h.k)).slice().sort((a, b) => (a.k < b.k ? -1 : 1)).forEach((h) => rowsA.push([h.k, h.who, h.t, h.n || '']));
          const rowsR = [['Activité', 'Temps']]; const tm = {};
          rowsS.slice(1).forEach((r) => { tm[r[2]] = (tm[r[2]] || 0) + r[3]; });
          Object.entries(tm).sort((a, b) => b[1] - a[1]).forEach(([a, m]) => rowsR.push([a, m]));
          const blob = buildXlsx([
            { name: 'Séances', rows: rowsS, types: ['date', null, null, 'dur', 'dur'], widths: [13, 13, 18, 10, 15, 13, 12, 10, 13, 60, 10] },
            { name: 'Santé', rows: rowsH, types: ['date'], widths: [13, 26, 12, 14, 40] },
            { name: 'Alimentation', rows: rowsA, types: ['date'], widths: [13, 12, 60, 40] },
            { name: 'Résumé', rows: rowsR, types: [null, 'dur'], widths: [24, 14] }
          ]);
          const name = 'fouria-export-' + rng[0] + '-au-' + rng[1] + '.xlsx';
          try { const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000); this.setState({ exportMsg: 'Fichier Excel téléchargé.' }); } catch (e) { this.setState({ exportMsg: 'Le téléchargement est bloqué ici.' }); }
        },
        hasSaveErr: !!s.saveErr, saveErr: s.saveErr || '',
        saveSeance: async () => {
          const st = this.state, raw = (st.dates.Seance ?? defSeance).trim();
          const kk = this.vd(raw);
          const chosenNow = st.acts.filter((a) => actList.includes(a));
          if (!kk) return this.setState({ saveErr: 'La date n’est pas valide (jj/mm/aaaa).' });
          if (!chosenNow.length) return this.setState({ saveErr: 'Cochez au moins une activité.' });
          const bad = chosenNow.filter((a) => !parseDur(st.durs[a]).min);
          if (bad.length) return this.setState({ saveErr: 'Indiquez une durée valide pour : ' + bad.map((a) => (a === 'Autre' && (st.autreTxt || '').trim() ? st.autreTxt.trim() : a)).join(', ') + '.', touched: Object.fromEntries(chosenNow.map((a) => [a, true])) });
          const old0 = st.editing ? st.sList.find((y) => y.id === st.editId) : null;
          if (kk > todayK()) return this.setState({ saveErr: 'Une séance ne peut pas être notée dans le futur. Utilisez « J’y vais ce jour-là » dans le planning.' });
          const dup = st.sList.find((y) => y.mine && y.k === kk && !(old0 && y.id === old0.id));
          if (dup) return this.setState({ saveErr: 'Vous avez déjà noté une séance ce jour-là. Ouvrez-la et utilisez « Modifier » pour la compléter.' });
          const moodE = (moodList.find(([, l]) => l === st.mood) || ['😊'])[0];
          const old = st.editing ? st.sList.find((y) => y.id === st.editId) : null;
          let newId = old ? old.id : null; let paths = [];
          const ok = await this.run('Enregistrement…', async () => {
            for (const ph of st.fPhotos) paths.push(ph.path || await api.uploadPhoto(ph.blob, this.uid));
            const row = { jour: kk, activites: chosenNow.map((a) => [a === 'Autre' && (st.autreTxt || '').trim() ? 'Autre : ' + st.autreTxt.trim() : a, st.durs[a].trim()]), humeur: moodE + ' ' + st.mood, note: (st.fNote || '').trim(), photos: paths, niveau_debut: chosenNow.includes('TT') ? st.tt[0] : null, niveau_fin: chosenNow.includes('TT') ? st.tt[1] : null };
            if (old) await api.updateSeance(old.id, row); else newId = await api.insertSeance(row);
          });
          if (!ok) return;
          if (old) api.removePhotos(old.paths.filter((p) => !paths.includes(p))).catch(() => {});
          this.setState({ form: null, editing: false, saveErr: '', detail: old ? old.id : null, day: st.tab === 'plan' ? kk : st.day });
        },
        autreTxt: s.autreTxt || '', inAutre: (e) => this.setState({ autreTxt: e.target.value }),
        seanceTitle: s.editing ? 'Modifier la séance' : 'Nouvelle séance', inNote2: (e) => this.setState({ fNote: e.target.value }),
        formPhotos: s.fPhotos.map((ph, i) => ({ src: ph.src, remove: () => this.setState({ fPhotos: this.state.fPhotos.filter((_, j) => j !== i) }) })),
        pickPhotos: (e) => this.pickPhotos(e),
        ...(() => {
          const def = { Seance: defSeance, Soin: s.soinMode === 'plan' ? toFr(addDays(today, 7)) : toFr(today), Alim: toFr(today) };
          const val = (F) => s.dates[F] ?? def[F];
          const o = {};
          ['Seance', 'Soin', 'Alim'].forEach((F) => {
            o['d' + F] = val(F);
            o['t' + F] = (e) => this.setState({ dates: { ...this.state.dates, [F]: e.target.value } });
            o['o' + F] = () => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(val(F).trim()); this.setState({ dp: F, dpY: m ? +m[3] : curY, dpM: m && +m[2] >= 1 && +m[2] <= 12 ? +m[2] : curM }); };
          });
          o.dpOpen = !!s.dp; o.dpTitle = MN[s.dpM - 1] + ' ' + s.dpY;
          o.dpPrev = () => this.setState(s.dpM === 1 ? { dpM: 12, dpY: s.dpY - 1 } : { dpM: s.dpM - 1 });
          o.dpNext = () => this.setState(s.dpM === 12 ? { dpM: 1, dpY: s.dpY + 1 } : { dpM: s.dpM + 1 });
          o.dpClose = set({ dp: null });
          const cur = s.dp ? val(s.dp) : '';
          const off = (new Date(s.dpY, s.dpM - 1, 1).getDay() + 6) % 7, nd = new Date(s.dpY, s.dpM, 0).getDate(), cells = [];
          for (let i = 0; i < off; i++) cells.push({ blank: true });
          for (let d = 1; d <= nd; d++) { const txt = pad(d) + '/' + pad(s.dpM) + '/' + s.dpY; cells.push({ n: d, sel: txt === cur, plain: txt !== cur, pick: () => this.setState({ dates: { ...this.state.dates, [s.dp]: txt }, dp: null }) }); }
          o.dpCells = cells;
          return o;
        })(),
        hasAlimErr: !!s.alimErr, alimErr: s.alimErr || '', ration: s.ration.map(([kk, v]) => ({ k: kk, v })), noRation: !s.ration.length,
        alimHist: s.alimHist.slice().sort((a, b) => (a.k < b.k ? 1 : a.k > b.k ? -1 : b.id - a.id)).map((h) => ({ ...h, d: longDate(h.k) + ' · ' + h.who, hasNote: !!h.n, del: () => this.setState({ ask: { title: 'Supprimer ce changement ?', text: 'Il disparaîtra de l’historique. La ration actuelle ne change pas.', btn: 'Supprimer', run: () => this.run('Suppression…', () => api.deleteAlim(h.id)) } }) })),
        noAlim: !s.alimHist.length,
        alimItems: ['Foin', 'Granulés', 'Complément', 'Autre'].map((label) => ({ label, on: s.alimItem === label, off: s.alimItem !== label, pick: set({ alimItem: label }) })),
        alimOther: s.alimItem === 'Autre',
        alimBefore: (() => { const r = s.alimItem !== 'Autre' && (s.ration.find(([kk]) => kk === s.alimItem) || s.ration.find(([kk]) => kk.startsWith(s.alimItem))); return r ? r[1] : 'rien pour l’instant'; })(),
        inQty: (e) => { this.f.qty = e.target.value; }, inNote: (e) => { this.f.note = e.target.value; }, inOther: (e) => { this.f.other = e.target.value; },
        saveAlim: async () => {
          const st = this.state;
          const key = st.alimItem === 'Autre' ? (this.f.other || '').trim() : st.alimItem;
          const dk = this.vd(st.dates.Alim ?? toFr(today));
          if (!dk) return this.setState({ alimErr: 'La date n’est pas valide (jj/mm/aaaa).' });
          if (dk > todayK()) return this.setState({ alimErr: 'Un changement de ration ne peut pas être daté dans le futur.' });
          if (st.alimItem === 'Autre' && !key) return this.setState({ alimErr: 'Indiquez l’aliment concerné.' });
          const qty = (this.f.qty || '').trim();
          if (!qty) return this.setState({ alimErr: 'Indiquez la nouvelle quantité.' });
          const old = st.ration.find(([kk]) => kk.toLowerCase() === key.toLowerCase()) || (st.alimItem === 'Complément' ? st.ration.find(([kk]) => kk.startsWith('Complément')) : null);
          const element = old ? old[0] : key;
          const t = old ? element + ' : ' + old[1] + ' → ' + qty : 'Ajout : ' + element + ', ' + qty;
          const ordre = old ? old[2] : Math.max(0, ...st.ration.map((r) => r[2] || 0)) + 1;
          const n = (this.f.note || '').trim();
          const ok = await this.run('Enregistrement…', () => api.addAlim({ jour: dk, changement: t, note: n }, element, qty, ordre));
          if (!ok) return;
          this.f = {};
          this.setState({ dates: {}, form: null, alimErr: '', alimItem: 'Granulés' });
        },
        swipeStart: (e) => { this._sx = e.clientX; },
        swipeEnd: (e) => { if (this._sx == null) return; const dx = e.clientX - this._sx; this._sx = null; if (Math.abs(dx) > 40) this.setState({ monthOff: this.state.monthOff + (dx < 0 ? 1 : -1) }); },
        menuOpen: s.menu, toggleMenu: set({ menu: !s.menu }), actOn: s.act !== 'all', actOff: s.act === 'all', actLabel: s.act,
        actMenu: ['Toutes les activités', ...actList].map((label, i) => { const kk = i === 0 ? 'all' : label; return { label, on: s.act === kk, off: s.act !== kk, pick: set({ act: kk, menu: false }) }; }),
        noSeance: seances.length === 0, noSeanceTxt: all.length ? 'Aucune séance pour ce filtre.' : 'Aucune séance notée pour l’instant. Touchez + pour en ajouter une.',
        dayBtn: myDay ? 'Voir ma séance' : s.day <= today ? 'Noter la séance' : (iPlanned ? 'Annuler ma visite' : 'J’y vais ce jour-là'),
        dayAction: myDay ? set({ detail: myDay.id, zoom: null }) : s.day <= today ? set(newSeance) : () => {
          const day = this.state.day, on = !this.state.visList.some((x) => x.k === day && x.mine);
          const before = this.state.visList;
          this.setState({ visList: on ? [...this.state.visList, { k: day, c: meCode, mine: true }] : this.state.visList.filter((x) => !(x.k === day && x.mine)) });
          (on ? api.addVisit(day) : api.removeVisit(day, this.uid)).then(() => this.scheduleReload()).catch(() => { this.setState({ visList: before }); this.toast('Échec de l’enregistrement. Vérifiez la connexion et réessayez.'); });
        },
        seanceDate: defSeance, notPlan: s.tab !== 'plan', isSante: s.tab === 'sante', isAlim: s.tab === 'alim',
        showFab: !s.form && s.tab !== 'plan', autreOn: s.acts.includes('Autre'), formAlim: s.form === 'alim',
        openForm: () => { this.f = {}; this.soinNote = ''; this.soinOther = ''; this.setState({ ...newSeance, soinErr: '', alimErr: '', soinType: 'Vermifuge', soinMode: 'plan', alimItem: 'Granulés', form: s.tab === 'sante' ? 'soin' : s.tab === 'alim' ? 'alim' : 'seance' }); },
        closeForm: set({ form: null, saveErr: '', dp: null, detail: s.editing ? s.editId : s.detail, editing: false }),
        formSeance: s.form === 'seance', formSoin: s.form === 'soin',
        showHome: !!s.home, leaveHome: set({ home: false, tab: 'plan' }), homeDate: (() => { const j = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'], d = new Date(); return j[d.getDay()] + ' ' + (d.getDate() === 1 ? '1er' : d.getDate()) + ' ' + MNs[d.getMonth()]; })(),
        seances, filters, months, dayTitle, dayItems, santeTabs, soins, noSoin: !soins.length, noSoinTxt: s.sante === 'todo' ? 'Aucun soin prévu.' : 'Aucun soin fait pour l’instant.', tabs, acts, moods, soinModes,
        soinDateLabel: s.soinMode === 'plan' ? 'Date prévue' : 'Date du soin', hasSoinErr: !!s.soinErr, soinErr: s.soinErr || '', inSoinNote: (e) => { this.soinNote = e.target.value; }, soinTypes, soinAutre: s.soinType === 'Autre', inSoinOther: (e) => { this.soinOther = e.target.value; },
        saveSoin: async () => {
          const st = this.state;
          const raw = (st.dates.Soin ?? (st.soinMode === 'plan' ? toFr(addDays(today, 7)) : toFr(today))).trim();
          const kk = this.vd(raw);
          if (!kk) return this.setState({ soinErr: 'La date n’est pas valide (jj/mm/aaaa).' });
          if (st.soinMode !== 'plan' && kk > todayK()) return this.setState({ soinErr: 'Un soin fait ne peut pas être daté dans le futur.' });
          if (st.soinMode === 'plan' && kk < todayK()) return this.setState({ soinErr: 'Un soin à planifier doit avoir une date à venir. Pour un soin passé, choisissez « Fait aujourd’hui » et changez la date.' });
          if (st.soinType === 'Autre' && !(this.soinOther || '').trim()) return this.setState({ soinErr: 'Précisez le soin.' });
          const t = st.soinType === 'Autre' ? this.soinOther.trim() : st.soinType;
          const done = st.soinMode !== 'plan';
          const n = (this.soinNote || '').trim();
          const ok = await this.run('Enregistrement…', () => api.addSoin({ type: t, jour: kk, fait: done, fait_par: done ? this.uid : null, note: n }));
          if (!ok) return;
          this.soinOther = ''; this.soinNote = '';
          this.setState({ form: null, soinErr: '', dates: {}, sante: done ? 'done' : 'todo' });
        },
        soinOtherVal: this.soinOther || '', soinNoteVal: this.soinNote || '', alimQtyVal: this.f.qty || '', alimNoteVal: this.f.note || '', alimOtherVal: this.f.other || '',
        soinDate: s.soinMode === 'plan' ? toFr(addDays(today, 7)) : toFr(today)
      };
    }
  };
}
