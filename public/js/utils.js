/* =========================================================
   OWNER: Developer 2 · Paul Justin Santa Rosa (Front-end)
   utils.js: shared helpers used by every view
   (escaping, formatting in cinema time, toast, modal, posters,
   tabs, form fields, screenings table).
   ========================================================= */
const $ = (s) => document.querySelector(s);

// Escape text from the database before putting it in HTML (stops script injection).
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const peso = (n) => '₱' + (+n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtMins = (m) => `${Math.floor(m / 60)}h ${m % 60}m`;
const fmtTime = (iso) => new Date(iso).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit', timeZone: CONFIG.timeZone });
const fmtDate = (iso) => new Date(iso).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', timeZone: CONFIG.timeZone });
const fmtDateTime = (iso) => `${fmtDate(iso)} · ${fmtTime(iso)}`;
const dayKey = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: CONFIG.timeZone });   // "2026-12-18"
const initials = (name) => (name || '').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

// today + the next 4 days, as "YYYY-MM-DD" in cinema time
const DAYS = [...Array(5)].map((_, i) => dayKey(Date.now() + i * 86400000));
const dayLabel = (key) => key === DAYS[0] ? 'Today'
    : new Date(`${key}T12:00:00+08:00`).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', timeZone: CONFIG.timeZone });
function daysHTML(onPick) {
    return `<div class="days">${DAYS.map((k, i) => {
        const d = new Date(`${k}T12:00:00+08:00`);
        return `<button class="day ${S.day === k ? 'on' : ''}" onclick="S.day='${k}';${onPick}">${i === 0 ? 'Today' : d.toLocaleDateString('en-PH', { weekday: 'short', timeZone: CONFIG.timeZone })}<b>${d.toLocaleDateString('en-PH', { day: 'numeric', timeZone: CONFIG.timeZone })}</b></button>`;
    }).join('')}</div>`;
}

function toast(msg, err = false) {
    const t = $('#toast'); t.textContent = msg; t.className = 'show' + (err ? ' err' : '');
    clearTimeout(t._h); t._h = setTimeout(() => (t.className = ''), 3600);
}
function modal(html) { $('#mbox').innerHTML = html; $('#modal').classList.add('open'); }
function closeModal() { $('#modal').classList.remove('open'); }
function empty(msg, btn = '') { return `<div class="empty">${msg}${btn}</div>`; }
function loadingHTML() { return `<div class="empty"><div class="spinner"></div>Loading…</div>`; }

// Movie poster: the TMDB image when there is one, otherwise a coloured design.
const POSTER_COLOURS = [
    'linear-gradient(160deg,#2A0F5C,#7C3AED 55%,#F97316)', 'linear-gradient(160deg,#7C2D12,#EA580C 50%,#FDBA74)',
    'linear-gradient(160deg,#1F1535,#9A3412 55%,#F97316)', 'linear-gradient(160deg,#6D28D9,#A78BFA 55%,#FED7AA)',
    'linear-gradient(160deg,#0F0A1F,#4A1D96 50%,#C2410C)', 'linear-gradient(160deg,#4C1D95,#F97316 70%,#FFEDD5)',
    'linear-gradient(160deg,#312E81,#7C3AED 50%,#FB923C)', 'linear-gradient(160deg,#1E1B4B,#6D28D9 60%,#FDBA74)',
];
function poster(m, cls = '') {
    if (m.poster_url) {
        return `<div class="poster img ${cls}" style="background:#2A0F5C url('${esc(m.poster_url)}') center/cover"><span class="rate">${esc(m.age_rating)}</span></div>`;
    }
    return `<div class="poster ${cls}" style="background:${POSTER_COLOURS[(m.movie_id || 0) % POSTER_COLOURS.length]}"><span class="orb"></span><span class="ring"></span><span class="scan"></span>
    <span class="rate">${esc(m.age_rating)}</span><small>Radianite presents</small><b>${esc(m.title)}</b></div>`;
}

function tabs(key, items, onChange = 'render()') {
    return `<div class="tabs" role="tablist">${items.map(([v, l]) =>
        `<button role="tab" class="${S[key] === v ? 'on' : ''}" onclick="S.${key}='${v}';${onChange}">${l}</button>`).join('')}</div>`;
}
function fld(id, label, type = 'text', ph = '', val = '', extra = '') {
    return `<div class="field"><label for="${id}">${label}</label>
    <input id="${id}" type="${type}" class="input" placeholder="${ph}" value="${esc(val)}" ${extra}><span class="err" id="${id}-e"></span></div>`;
}
function val(id) { return ($('#' + id)?.value || '').trim(); }
function selOpt(el) { el.parentElement.querySelectorAll('.opt').forEach((o) => o.classList.remove('on')); el.classList.add('on'); }
function stars(n) { return '★'.repeat(n) + '☆'.repeat(5 - n); }

// Shows an API error under a form field when the API names one, otherwise as a toast.
function showError(err, fieldId) {
    if (fieldId && $('#' + fieldId + '-e')) {
        $('#' + fieldId + '-e').textContent = err.message;
        $('#' + fieldId)?.classList.add('bad');
    } else {
        toast(err.message, true);
    }
}

// Disables a button while a request runs, so it can't be clicked twice.
async function busy(btn, work) {
    if (btn) { btn.disabled = true; btn.dataset.label = btn.innerHTML; btn.innerHTML = 'Please wait…'; }
    try { return await work(); } finally {
        if (btn && document.body.contains(btn)) { btn.disabled = false; btn.innerHTML = btn.dataset.label; }
    }
}

/* Table of screenings with occupancy (box office + admin dashboard) */
function screeningTable(list) {
    const rows = list.map((s) => {
        const pct = s.capacity ? Math.round(s.booked / s.capacity * 100) : 0;
        return `<tr><td><div class="tt">${poster(s, 'thumb')}${esc(s.title)}</div></td><td>${esc(s.auditorium)}</td>
      <td class="mono">${fmtTime(s.start_time)}–${fmtTime(s.end_time)}</td>
      <td><div class="occ"><div class="prog"><i style="width:${pct}%"></i></div><span>${pct}%</span></div></td>
      <td>${new Date(s.start_time) < new Date() ? '<span class="badge info">Started</span>' : pct >= 85 ? '<span class="badge warn">Almost full</span>' : '<span class="badge ok">Open</span>'}</td></tr>`;
    }).join('') || `<tr><td colspan="5" class="empty">No screenings scheduled today.</td></tr>`;
    return `<div class="tblwrap"><table class="tbl"><thead><tr><th>Movie</th><th>Cinema</th><th>Time</th><th>Occupancy</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
