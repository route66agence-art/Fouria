import { mount } from './runtime.js';
import { makeComponent } from './logic.js';
import { api as realApi } from './api-supabase.js';
import { makeDemoApi } from './api-demo.js';

const q = new URLSearchParams(location.search);
const api = (q.has('demo') || window.__FOURIA_DEMO__) ? makeDemoApi({ me: q.get('moi') === 't' ? 't' : 'v', empty: q.get('demo') === 'vide' }) : realApi;
const Component = makeComponent(api);
const comp = new Component({});
window.__fouria = comp;
mount(comp, document.getElementById('tpl').content, document.getElementById('app'));

if ('serviceWorker' in navigator && !q.has('demo') && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
