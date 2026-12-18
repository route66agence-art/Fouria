// Petit moteur d'affichage : lit le gabarit HTML (sc-if, sc-for, {{trous}}) et le redessine à chaque changement.
export class DCLogic {
  constructor(p) { this.props = p || {}; this.state = {}; }
  setState(o) { Object.assign(this.state, typeof o === 'function' ? o(this.state) : o); this._render && this._render(); }
  forceUpdate() { this._render && this._render(); }
}

const H = /\{\{\s*([^}]+?)\s*\}\}/g;
function look(p, sc) {
  p = p.trim();
  if (p === 'true') return true;
  if (p === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(p)) return +p;
  return p.split('.').reduce((o, k) => (o == null ? undefined : o[k]), sc);
}
const str = (v) => (v == null ? '' : String(v));

function build(n, sc, out) {
  if (n.nodeType === 3) { out.appendChild(document.createTextNode(n.nodeValue.replace(H, (m, p) => str(look(p, sc))))); return; }
  if (n.nodeType !== 1) return;
  const t = n.localName;
  if (t === 'sc-if') { if (look(n.getAttribute('value').replace(H, '$1'), sc)) n.childNodes.forEach((c) => build(c, sc, out)); return; }
  if (t === 'sc-for') {
    const l = look(n.getAttribute('list').replace(H, '$1'), sc) || [];
    const as = n.getAttribute('as');
    l.forEach((it, i) => { const s2 = Object.assign(Object.create(sc), { [as]: it, $index: i }); n.childNodes.forEach((c) => build(c, s2, out)); });
    return;
  }
  const e = document.createElementNS(n.namespaceURI, n.localName);
  for (const a of Array.from(n.attributes)) {
    if (a.name.startsWith('hint-')) continue;
    const whole = a.value.match(/^\{\{\s*([^}]+?)\s*\}\}$/);
    if (/^on[a-z]/i.test(a.name)) { const f = whole && look(whole[1], sc); if (typeof f === 'function') e.addEventListener(a.name.slice(2).toLowerCase(), f); continue; }
    const v = whole ? look(whole[1], sc) : a.value.replace(H, (m, p) => str(look(p, sc)));
    if (v === false || v == null) continue;
    e.setAttribute(a.name, v === true ? '' : String(v));
    if (a.name === 'value') e.value = String(v);
  }
  const holder = e.localName === 'template' ? e.content : e;
  n.childNodes.forEach((c) => build(c, sc, holder));
  out.appendChild(e);
}

export function mount(comp, tpl, root) {
  let queued = false;
  const paint = () => {
    queued = false;
    const ae = document.activeElement;
    const focusName = ae && ae.getAttribute && ae.getAttribute('name');
    let caret = null; try { caret = focusName ? ae.selectionStart : null; } catch (e) { caret = null; }
    const kept = {};
    root.querySelectorAll('[name]').forEach((el) => { if (el.type !== 'file') kept[el.getAttribute('name')] = el.value; });
    const scrollers = () => [...root.querySelectorAll('div')].filter((d) => /overflow-y:\s*auto/.test(d.getAttribute('style') || ''));
    const sc = scrollers().map((d) => d.scrollTop);
    const f = document.createDocumentFragment();
    const vals = comp.renderVals();
    tpl.childNodes.forEach((c) => build(c, vals, f));
    root.replaceChildren(f);
    scrollers().forEach((d, i) => { if (sc[i]) d.scrollTop = sc[i]; });
    root.querySelectorAll('[name]').forEach((el) => { const k = el.getAttribute('name'); if (k in kept && !el.hasAttribute('value') && el.type !== 'file' && el.localName !== 'select') el.value = kept[k]; });
    if (focusName) { const el = root.querySelector('[name="' + focusName + '"]'); if (el) { el.focus({ preventScroll: true }); try { if (caret != null) el.setSelectionRange(caret, caret); } catch (e) { /* champ sans curseur */ } } }
  };
  comp._render = () => { paint(); };
  paint();
  if (comp.componentDidMount) comp.componentDidMount();
}
