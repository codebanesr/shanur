import '@fontsource-variable/figtree';
import './page.css';

const page = document.getElementById('page');
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter(Boolean)); return n; };
const closed = (text) => page.replaceChildren(el('p', { className: 'closed', textContent: text }));

async function open() {
  const key = location.hash.slice(1);
  if (!key) return closed('This page is private. It opens with the full link Shanur sent you.');
  let a;
  try {
    const { iv, data } = await fetch('/family/sealed.json').then((r) => r.json());
    const k = await crypto.subtle.importKey('raw', bytes(key), 'AES-GCM', false, ['decrypt']);
    a = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(iv) }, k, bytes(data))));
  } catch { return closed('This link doesn’t open the page. Part of it may be missing, or Shanur may have made a new one.'); }

  document.title = a.name;
  const [main, ...more] = a.photos || [], first = a.name.split(' ')[0];
  const paras = (list) => list.map((t) => el('p', { textContent: t }));
  const part = (title, ...kids) => (kids.some(Boolean) ? el('section', {}, el('h2', { textContent: title }), el('div', {}, ...kids)) : null);
  const c = a.contact || {}, reach = [];
  if (c.note) reach.push(el('p', { textContent: c.note }));
  if (c.name) reach.push(el('p', { textContent: c.name }));
  if (c.phone) reach.push(el('p', {}, el('a', { href: `tel:${c.phone.replace(/[^\d+]/g, '')}`, textContent: c.phone })));
  if (c.email) reach.push(el('p', {}, el('a', { href: `mailto:${c.email}`, textContent: c.email })));

  page.replaceChildren(...[
    el('header', { className: main ? 'with-photo' : '' },
      el('div', {}, el('h1', { textContent: a.name }), el('p', { textContent: a.line }), el('button', { type: 'button', textContent: 'Save as PDF', onclick: () => print() })),
      main && el('img', { src: main, alt: a.name })),
    part(`About ${first}`, ...paras(a.about || [])),
    a.facts?.length ? part('At a glance', el('dl', {}, ...a.facts.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })]))) : null,
    part('Family', ...paras(a.family || [])),
    part('What I’m hoping for', ...paras(a.hoping || [])),
    more.length ? el('div', { className: 'photos' }, ...more.map((src) => el('img', { src, alt: a.name, loading: 'lazy' }))) : null,
    part('Getting in touch', ...reach),
  ].filter(Boolean));
}
addEventListener('hashchange', open);
open();
