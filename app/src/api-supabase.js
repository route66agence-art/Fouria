import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

let client = null;
// Le client n'est créé qu'au premier usage (le mode démo n'en a pas besoin).
const sbc = () => client || (client = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'fouria-auth' }
}));
const ok = ({ data, error }) => { if (error) throw error; return data; };
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export const api = {
  demo: false,
  async session() { return ok(await sbc().auth.getSession()).session; },
  async login(email, password) { return ok(await sbc().auth.signInWithPassword({ email, password })).session; },
  async logout() { await sbc().auth.signOut(); },
  onAuth(cb) { sbc().auth.onAuthStateChange((ev, s) => cb(ev, s)); },
  async loadAll() {
    const [profils, seances, visites, soins, alimentation, ration] = await Promise.all([
      sbc().from('profils').select('id, code, prenom'),
      sbc().from('seances').select('*').order('jour', { ascending: false }),
      sbc().from('visites').select('*'),
      sbc().from('soins').select('*'),
      sbc().from('alimentation').select('*').order('jour', { ascending: false }),
      sbc().from('ration').select('*').order('ordre')
    ].map((q) => q.then(ok)));
    return { profils, seances, visites, soins, alimentation, ration };
  },
  async setProfile(code, prenom) { ok(await sbc().from('profils').insert({ code, prenom })); },
  async insertSeance(row) { return ok(await sbc().from('seances').insert(row).select('id').single()).id; },
  async updateSeance(id, row) { ok(await sbc().from('seances').update({ ...row, modifie_le: new Date().toISOString() }).eq('id', id)); },
  async deleteSeance(id) { ok(await sbc().from('seances').delete().eq('id', id)); },
  async uploadPhoto(blob, uid) {
    const path = uid + '/' + uuid() + '.jpg';
    ok(await sbc().storage.from('photos').upload(path, blob, { contentType: 'image/jpeg', upsert: false }));
    return path;
  },
  async removePhotos(paths) { if (paths.length) await sbc().storage.from('photos').remove(paths); },
  async signUrls(paths) {
    if (!paths.length) return {};
    const out = {};
    for (let i = 0; i < paths.length; i += 100) {
      const res = ok(await sbc().storage.from('photos').createSignedUrls(paths.slice(i, i + 100), 60 * 60 * 24));
      res.forEach((r) => { if (r.signedUrl) out[r.path] = r.signedUrl; });
    }
    return out;
  },
  async addVisit(jour) { ok(await sbc().from('visites').insert({ jour })); },
  async removeVisit(jour, uid) { ok(await sbc().from('visites').delete().eq('jour', jour).eq('auteur', uid)); },
  async addSoin(row) { ok(await sbc().from('soins').insert(row)); },
  async markSoinDone(id, jour, uid) { ok(await sbc().from('soins').update({ fait: true, fait_par: uid, jour }).eq('id', id)); },
  async deleteSoin(id) { ok(await sbc().from('soins').delete().eq('id', id)); },
  async addAlim(row, element, quantite, ordre) {
    ok(await sbc().from('ration').upsert({ element, quantite, ordre, modifie_le: new Date().toISOString() }, { onConflict: 'element' }));
    ok(await sbc().from('alimentation').insert(row));
  },
  async deleteAlim(id) { ok(await sbc().from('alimentation').delete().eq('id', id)); },
  subscribe(cb) {
    const ch = sbc().channel('fouria-direct');
    ['seances', 'visites', 'soins', 'alimentation', 'ration', 'profils'].forEach((table) => ch.on('postgres_changes', { event: '*', schema: 'public', table }, cb));
    ch.subscribe();
    return ch;
  }
};
