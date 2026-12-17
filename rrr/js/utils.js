/* =========================================================
   OWNER: Developer 2 · Paul Justin Santa Rosa (Front-end)
   utils.js: shared helpers used by every view
   (formatting, toast, modal, posters, tabs, form fields,
   QR pattern, price totals, screenings table).
   ========================================================= */
const $ = s => document.querySelector(s);
const peso = n => '₱' + (+n || 0).toLocaleString('en-PH', {minimumFractionDigits:2, maximumFractionDigits:2});
const fmtMins = m => `${Math.floor(m/60)}h ${m%60}m`;
const byId = id => MOVIES.find(m => m.id === +id);
const initials = name => (name || '').split(' ').filter(Boolean).slice(0,2).map(w => w[0]).join('').toUpperCase();
const GENRES = ['All genres', ...new Set(MOVIES.flatMap(m => m.genre))];
const DAYS = [...Array(5)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return d; });
const dayLabel = i => i === 0 ? 'Today' : DAYS[i].toLocaleDateString('en-US', {weekday:'short', month:'short', day:'numeric'});
const price = id => CONFIG.premiumRows.includes(id[0]) ? CONFIG.prices.premium : CONFIG.prices.standard;

function toast(msg, err = false) {
  const t = $('#toast'); t.textContent = msg; t.className = 'show' + (err ? ' err' : '');
  clearTimeout(t._h); t._h = setTimeout(() => t.className = '', 3200);
}
function modal(html) { $('#mbox').innerHTML = html; $('#modal').classList.add('open'); }
function closeModal() { $('#modal').classList.remove('open'); }

function empty(msg, btn = '') { return `<div class="empty">${msg}${btn}</div>`; }

function poster(m, cls = '') {
  return `<div class="poster ${cls}" style="background:${m.g}"><span class="orb"></span><span class="ring"></span><span class="scan"></span>
    <span class="rate">${m.rate}</span><small>Radianite presents</small><b>${m.title}</b></div>`;
}
function tabs(key, items) {
  return `<div class="tabs" role="tablist">${items.map(([v, l]) =>
    `<button role="tab" class="${S[key]===v?'on':''}" onclick="S.${key}='${v}';render()">${l}</button>`).join('')}</div>`;
}
function fld(id, label, type = 'text', ph = '', val = '') {
  return `<div class="field"><label for="${id}">${label}</label>
    <input id="${id}" type="${type}" class="input" placeholder="${ph}" value="${val}"><span class="err" id="${id}-e"></span></div>`;
}
function selOpt(el) { el.parentElement.querySelectorAll('.opt').forEach(o => o.classList.remove('on')); el.classList.add('on'); }
function stars(n) { return '★'.repeat(n) + '☆'.repeat(5 - n); }

/* Decorative QR-style pattern. Replace with the real QR image from the API. */
function qr(seed) {
  let h = 2166136261; for (const c of seed) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  const n = 25, rnd = () => { h ^= h << 13; h >>>= 0; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return h % 100 < 47; };
  let r = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const f = (x < 8 && y < 8) || (x > n-9 && y < 8) || (x < 8 && y > n-9);
    if (!f && rnd()) r += `<rect x="${x}" y="${y}" width="1" height="1" fill="#4A1D96"/>`;
  }
  const fin = (x, y) => `<rect x="${x}" y="${y}" width="7" height="7" fill="#1F1535"/><rect x="${x+1}" y="${y+1}" width="5" height="5" fill="#fff"/><rect x="${x+2}" y="${y+2}" width="3" height="3" fill="#F97316"/>`;
  return `<svg class="qr" viewBox="-1 -1 ${n+2} ${n+2}" shape-rendering="crispEdges" role="img" aria-label="Ticket QR code"><rect x="-1" y="-1" width="${n+2}" height="${n+2}" fill="#fff"/>${r}${fin(0,0)}${fin(n-7,0)}${fin(0,n-7)}</svg>`;
}

/* Price total = seats − membership discount − promo discount (FR-16) */
function totals() {
  const sub = S.sel.reduce((a, id) => a + price(id), 0);
  const mem = Math.round(sub * USER.discountPct) / 100;
  const pro = S.promo ? Math.round((sub - mem) * S.promo.pct) / 100 : 0;
  return {sub, mem, pro, total: sub - mem - pro};
}

/* Table of today's screenings (box office + admin dashboard) */
function screeningTable() {
  const rows = SCREENINGS.map(s => {
    const m = byId(s.movieId), pct = s.cap ? Math.round(s.booked / s.cap * 100) : 0;
    return `<tr><td><div class="tt">${poster(m,'thumb')}${m.title}</div></td><td>${s.aud}</td><td class="mono">${s.time}–${s.end}</td>
      <td><div class="occ"><div class="prog"><i style="width:${pct}%"></i></div><span>${pct}%</span></div></td>
      <td>${pct>=85?'<span class="badge warn">Almost full</span>':'<span class="badge ok">Open</span>'}</td></tr>`;
  }).join('') || `<tr><td colspan="5" class="empty">No screenings scheduled today.</td></tr>`;
  return `<div class="tblwrap"><table class="tbl"><thead><tr><th>Movie</th><th>Cinema</th><th>Time</th><th>Occupancy</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
