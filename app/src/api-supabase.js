import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'fouria-auth' }
});
const ok = ({ data, error }) => { if (error) throw error; return data; };
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export const api = {
  demo: false,
  async session() { return ok(await sb.auth.getSession()).session; },
  async login(email, password) { return ok(await sb.auth.signInWithPassword({ email, password })).session; },
  async logout() { await sb.auth.signOut(); },
  onAuth(cb) { sb.auth.onAuthStateChange((ev, s) => cb(ev, s)); },
  async loadAll() {
    const [profils, seances, visites, soins, alimentation, ration] = await Promise.all([
      sb.from('profils').select('id, code, prenom'),
      sb.from('seances').select('*').order('jour', { ascending: false }),
      sb.from('visites').select('*'),
      sb.from('soins').select('*'),
      sb.from('alimentation').select('*').order('jour', { ascending: false }),
      sb.from('ration').select('*').order('ordre')
    ].map((q) => q.then(ok)));
    return { profils, seances, visites, soins, alimentation, ration };
  },
  async setProfile(code, prenom) { ok(await sb.from('profils').insert({ code, prenom })); },
  async insertSeance(row) { return ok(await sb.from('seances').insert(row).select('id').single()).id; },
  async updateSeance(id, row) { ok(await sb.from('seances').update({ ...row, modifie_le: new Date().toISOString() }).eq('id', id)); },
  async deleteSeance(id) { ok(await sb.from('seances').delete().eq('id', id)); },
  async uploadPhoto(blob, uid) {
    const path = uid + '/' + uuid() + '.jpg';
    ok(await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg', upsert: false }));
    return path;
  },
  async removePhotos(paths) { if (paths.length) await sb.storage.from('photos').remove(paths); },
  async signUrls(paths) {
    if (!paths.length) return {};
    const out = {};
    for (let i = 0; i < paths.length; i += 100) {
      const res = ok(await sb.storage.from('photos').createSignedUrls(paths.slice(i, i + 100), 60 * 60 * 24));
      res.forEach((r) => { if (r.signedUrl) out[r.path] = r.signedUrl; });
    }
    return out;
  },
  async addVisit(jour) { ok(await sb.from('visites').insert({ jour })); },
  async removeVisit(jour, uid) { ok(await sb.from('visites').delete().eq('jour', jour).eq('auteur', uid)); },
  async addSoin(row) { ok(await sb.from('soins').insert(row)); },
  async markSoinDone(id, jour, uid) { ok(await sb.from('soins').update({ fait: true, fait_par: uid, jour }).eq('id', id)); },
  async deleteSoin(id) { ok(await sb.from('soins').delete().eq('id', id)); },
  async addAlim(row, element, quantite, ordre) {
    ok(await sb.from('ration').upsert({ element, quantite, ordre, modifie_le: new Date().toISOString() }, { onConflict: 'element' }));
    ok(await sb.from('alimentation').insert(row));
  },
  async deleteAlim(id) { ok(await sb.from('alimentation').delete().eq('id', id)); },
  subscribe(cb) {
    const ch = sb.channel('fouria-direct');
    ['seances', 'visites', 'soins', 'alimentation', 'ration', 'profils'].forEach((table) => ch.on('postgres_changes', { event: '*', schema: 'public', table }, cb));
    ch.subscribe();
    return ch;
  }
};
