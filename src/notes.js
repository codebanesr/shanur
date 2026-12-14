// Notes are Markdown files in content/notes. The section stays hidden until one exists.
const files = import.meta.glob('../content/notes/*.md', { query: '?raw', import: 'default', eager: true });

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = (s) =>
  esc(s)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');

function parse(path, text) {
  const blocks = text.replace(/\r/g, '').trim().split(/\n\s*\n/);
  const note = { title: '', date: path.match(/(\d{4}-\d{2}-\d{2})/)?.[1] || '', html: '' };
  for (const block of blocks) {
    const b = block.trim();
    const meta = b.match(/^# (.+?)(?:\ndate:\s*(\S+))?$/);
    if (meta && !note.title) { note.title = meta[1]; if (meta[2]) note.date = meta[2]; continue; }
    const date = b.match(/^date:\s*(\S+)$/);
    if (date) { note.date = date[1]; continue; }
    if (b.startsWith('## ')) note.html += `<h4>${inline(b.slice(3))}</h4>`;
    else note.html += `<p>${inline(b.replace(/\n/g, ' '))}</p>`;
  }
  return note;
}

export function renderNotes(section) {
  const notes = Object.entries(files).map(([p, t]) => parse(p, t)).sort((a, b) => b.date.localeCompare(a.date));
  if (!section || !notes.length) return;
  const fmt = (d) => {
    const t = new Date(`${d}T00:00:00Z`);
    return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  };
  section.querySelector('.list').innerHTML = notes
    .map((n) => `<article><h3>${inline(n.title || 'Untitled')}</h3>${n.date ? `<time datetime="${esc(n.date)}">${fmt(n.date)}</time>` : ''}${n.html}</article>`)
    .join('');
  section.hidden = false;
}
