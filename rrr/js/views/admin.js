/* =========================================================
   OWNER: Developer 1 · Jhon Matthew Bitangcor (Back-end / API)
   admin.js: admin screens
   Dashboard (sales, occupancy, low stock, feedback) and
   Manage (movies, screenings, F&B & suppliers, promotions,
   membership tiers, staff accounts).
   ========================================================= */

/* ---------- Dashboard ---------- */
V.dashboard = () => {
  const days = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  const max = Math.max(...STATS.week, 1);
  const low = FB_ITEMS.filter(i => i.stock <= CONFIG.reorderLevel);
  return `
  <div class="page-head"><div><div class="eyebrow">Admin</div><h1 class="title">Dashboard</h1></div>
    <div class="meta">${new Date().toLocaleDateString('en-US', {month:'long', day:'numeric', year:'numeric'})}</div></div>
  <div class="kpis">
    <div class="card kpi hl"><div class="k">Ticket sales today</div><div class="v">${peso(STATS.ticketSales)}</div><div class="d">No data yet</div></div>
    <div class="card kpi"><div class="k">Tickets sold</div><div class="v">${STATS.ticketsSold}</div><div class="d">No data yet</div></div>
    <div class="card kpi"><div class="k">Average occupancy</div><div class="v">${STATS.occupancyPct}%</div><div class="d">No data yet</div></div>
    <div class="card kpi"><div class="k">F&amp;B revenue today</div><div class="v">${peso(STATS.fbRevenue)}</div><div class="d">No data yet</div></div>
  </div>
  <div class="dash">
    <div class="card"><h3>Ticket revenue this week (₱)</h3>
      <div class="bars">${STATS.week.map((v, i) => `<div class="bar"><em>${v.toLocaleString()}</em><i style="height:${v / max * 100}%"></i><span>${days[i]}</span></div>`).join('')}</div></div>
    <div class="card"><h3>Low-stock alerts</h3>
      ${low.length ? low.map(i => `<div class="alert"><span style="font-size:20px">${i.ic || '🍿'}</span><span class="n">${i.n}</span>${i.stock ? `<span class="badge warn">${i.stock} left</span>` : '<span class="badge bad">Out</span>'}</div>`).join('')
        : empty('No low-stock items.')}
      <button class="btn ghost sm mt-s" onclick="S.mTab='fb';go('manage')">Record delivery</button></div>
    <div class="card"><h3>Today's screenings</h3>${screeningTable()}</div>
    <div class="card"><h3>Latest feedback</h3>
      ${FEEDBACK.length ? FEEDBACK.slice(0, 3).map(f => `<div class="fb"><span class="fstars">${stars(f.rating)}</span> <b>${byId(f.movieId).title}</b><div class="meta">“${f.comment}”</div></div>`).join('')
        : empty('No feedback yet.')}
      <div class="line mt-s"><span class="meta">Average rating this week</span><b class="mono">${STATS.avgRating} / 5 · ${STATS.reviewCount} reviews</b></div></div>
  </div>`;
};

/* ---------- Manage ---------- */
V.manage = () => `
  <div class="page-head"><div><div class="eyebrow">Admin</div><h1 class="title">Manage</h1></div></div>
  ${tabs('mTab', [['movies','Movies'],['screenings','Screenings'],['fb','F&B & suppliers'],['promos','Promotions'],['staff','Staff accounts']])}
  <div class="card mt">${manageBody()}</div>`;

function manageBody() {
  const T = (h, rows, msg) => `<div class="tblwrap"><table class="tbl"><thead><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows || `<tr><td colspan="${h.length}" class="empty">${msg}</td></tr>`}</tbody></table></div>`;
  const acts = (a, b = 'Edit') => `<button class="btn sm ghost" onclick="toast('${b}: connect to the API')">${b}</button> <button class="btn sm ghost" onclick="toast('${a}: connect to the API')">${a}</button>`;

  if (S.mTab === 'movies') return `
    <div class="mhead"><h3 style="margin:0">Movies</h3><button class="btn" onclick="addMovie()">+ Add movie</button></div>
    ${T(['Movie','Genre','Runtime','Rating','Status',''], MOVIES.map(m => `<tr><td><div class="tt">${poster(m,'thumb')}${m.title}</div></td><td>${m.genre.join(', ')}</td><td>${fmtMins(m.mins)}</td><td>${m.rate}</td>
      <td>${m.status === 'now' ? '<span class="badge ok">Now showing</span>' : '<span class="badge warn">Upcoming</span>'}</td><td style="white-space:nowrap">${acts('Archive')}</td></tr>`).join(''), 'No movies yet.')}`;

  if (S.mTab === 'screenings') return `
    <div class="mhead"><h3 style="margin:0">Screenings · Today</h3><button class="btn" onclick="addScreening()">+ Add screening</button></div>
    ${T(['Movie','Cinema','Time','Base price','Booked',''], SCREENINGS.map(s => { const m = byId(s.movieId);
      return `<tr><td><div class="tt">${poster(m,'thumb')}${m.title}</div></td><td>${s.aud}</td><td class="mono">${s.time}–${s.end}</td><td>${peso(s.price)}</td><td>${s.booked} / ${s.cap}</td><td style="white-space:nowrap">${acts('Cancel')}</td></tr>`; }).join(''), 'No screenings scheduled yet.')}
    <p class="fine">End time = start time + runtime + 15-minute cleaning buffer. Screenings with bookings can be cancelled but not deleted.</p>`;

  if (S.mTab === 'fb') {
    const rev = STATS.fbMonthRevenue, cogs = STATS.fbMonthCost, margin = rev ? Math.round((rev - cogs) / rev * 100) : 0;
    return `
    <div class="minis">
      <div class="card"><div class="meta">F&amp;B revenue · this month</div><div class="title" style="font-size:24px">${peso(rev)}</div></div>
      <div class="card"><div class="meta">Food cost (COGS)</div><div class="title" style="font-size:24px">${peso(cogs)}</div></div>
      <div class="card"><div class="meta">Gross margin</div><div class="title" style="font-size:24px;color:var(--o3)">${margin}%</div></div>
    </div>
    <div class="mhead"><h3 style="margin:0">F&amp;B items</h3><div class="btnrow"><button class="btn ghost" onclick="recordDelivery()">Record delivery</button><button class="btn" onclick="toast('Add item: connect to the API')">+ Add item</button></div></div>
    ${T(['Item','Category','Price','Unit cost','Margin','Stock','Reorder at',''], FB_ITEMS.map(i => `<tr><td><b>${i.ic || ''} ${i.n}</b></td><td>${i.c}</td><td>${peso(i.p)}</td><td>${peso(i.cost)}</td><td>${Math.round((i.p - i.cost) / i.p * 100)}%</td>
      <td>${!i.stock ? '<span class="badge bad">0</span>' : i.stock <= CONFIG.reorderLevel ? `<span class="badge warn">${i.stock}</span>` : i.stock}</td><td>${CONFIG.reorderLevel}</td><td style="white-space:nowrap">${acts('Deactivate')}</td></tr>`).join(''), 'No F&amp;B items yet.')}
    <div class="mhead mt"><h3 style="margin:0">Suppliers</h3><button class="btn ghost" onclick="toast('Add supplier: connect to the API')">+ Add supplier</button></div>
    ${T(['Supplier','Contact','Supplies',''], SUPPLIERS.map(s => `<tr><td><b>${s.name}</b></td><td>${s.contact}</td><td>${s.supplies}</td><td>${acts('Remove')}</td></tr>`).join(''), 'No suppliers yet.')}`;
  }

  if (S.mTab === 'promos') return `
    <div class="mhead"><h3 style="margin:0">Promotions</h3><button class="btn" onclick="addPromo()">+ New promotion</button></div>
    ${T(['Code','Discount','Valid','Status',''], PROMOS.map(p => `<tr><td class="mono"><b>${p.code}</b></td><td>${p.pct}%</td><td>${p.from} – ${p.to}</td><td>${p.active ? '<span class="badge ok">Active</span>' : '<span class="badge bad">Expired</span>'}</td><td style="white-space:nowrap">${acts('Deactivate')}</td></tr>`).join(''), 'No promotions yet.')}
    <div class="mhead mt"><h3 style="margin:0">Membership tiers</h3><button class="btn ghost" onclick="toast('Add tier: connect to the API')">+ Add tier</button></div>
    ${T(['Tier','Points needed','Ticket discount'], TIERS.map(t => `<tr><td><b>${t.name}</b></td><td>${t.minPoints.toLocaleString()}</td><td>${t.pct}%</td></tr>`).join(''), 'No membership tiers yet.')}`;

  return `
    <div class="mhead"><h3 style="margin:0">Staff accounts</h3><button class="btn" onclick="toast('Add staff: connect to the API')">+ Add staff</button></div>
    ${T(['Name','Email','Role','Status',''], STAFF.map(s => `<tr><td><b>${s.n}</b></td><td>${s.e}</td><td><span class="badge info">${s.r}</span></td><td>${s.s === 'Active' ? '<span class="badge ok">Active</span>' : '<span class="badge bad">Disabled</span>'}</td><td style="white-space:nowrap">${acts(s.s === 'Active' ? 'Disable' : 'Enable', 'Reset password')}</td></tr>`).join(''), 'No staff accounts yet.')}`;
}

/* ---------- Admin forms (modals) ---------- */
function addMovie() {   // later: search TMDB through POST /api/v1/movies
  modal(`<h3>Add movie from TMDB</h3><p class="meta">Search by title or TMDB ID. Details and poster are filled in automatically.</p>
    <div class="inline mt-s"><input id="tq" class="input" placeholder="Movie title or TMDB ID"><button class="btn purple" onclick="tmdbSearch()">Search</button></div>
    <div id="tres"></div>
    <p class="fine">TMDB unavailable or no match? <a href="#" onclick="closeModal();toast('Manual movie form: connect to the API');return false">Add the movie manually</a>.</p>
    <div class="mbtns"><button class="btn ghost" onclick="closeModal()">Close</button></div>`);
}
function tmdbSearch() {
  const q = $('#tq').value.trim().toLowerCase();
  const hits = q ? MOVIES.filter(m => m.title.toLowerCase().includes(q)) : [];
  $('#tres').innerHTML = hits.length
    ? hits.map(m => `<div class="res">${poster(m,'thumb')}<div class="rinfo"><b>${m.title}</b><div class="meta">${m.genre.join(', ')} · ${fmtMins(m.mins)}</div></div><button class="btn sm" onclick="closeModal();toast('Import: connect to the API')">Import</button></div>`).join('')
    : `<p class="meta mt-s">No results${q ? ` for “${q}”` : ''}.</p>`;
}
function addScreening() {   // later: POST /api/v1/screenings (server checks overlaps → 409)
  const cinemas = [...new Set(MOVIES.map(m => m.aud))];
  modal(`<h3>Add screening</h3>
    <div class="field"><label>Movie</label><select class="input">${MOVIES.filter(m => m.status === 'now').map(m => `<option>${m.title}</option>`).join('')}</select></div>
    <div class="grid2"><div class="field"><label>Cinema</label><select id="sa" class="input">${cinemas.map(c => `<option>${c}</option>`).join('')}</select></div>
    <div class="field"><label>Start time</label><input id="st" class="input" type="time"></div></div>
    <div class="grid2"><div class="field"><label>Date</label><input class="input" type="date"></div><div class="field"><label>Base price (₱)</label><input class="input" type="number" placeholder="0.00"></div></div>
    <div id="se"></div>
    <div class="mbtns"><button class="btn ghost" onclick="closeModal()">Cancel</button><button class="btn" onclick="saveScreening()">Save screening</button></div>`);
}
function saveScreening() {
  const aud = $('#sa').value, time = $('#st').value;
  if (!time) { $('#se').innerHTML = `<div class="callout">Please choose a start time.</div>`; return; }
  const clash = SCREENINGS.find(s => s.aud === aud && s.time <= time && time < s.end);
  if (clash) { $('#se').innerHTML = `<div class="callout">This overlaps with <b>${byId(clash.movieId).title}</b> in ${aud} (${clash.time}–${clash.end}). Choose another time or cinema.</div>`; return; }
  closeModal(); toast('Save screening: connect to the API');
}
function recordDelivery() {   // later: POST /api/v1/deliveries
  const opt = (list, f, none) => list.length ? list.map(x => `<option>${f(x)}</option>`).join('') : `<option disabled selected>${none}</option>`;
  modal(`<h3>Record supplier delivery</h3>
    <div class="field"><label>Supplier</label><select class="input">${opt(SUPPLIERS, s => s.name, 'No suppliers yet')}</select></div>
    <div class="field"><label>Item</label><select class="input">${opt(FB_ITEMS, i => i.n, 'No F&B items yet')}</select></div>
    <div class="grid2"><div class="field"><label>Quantity</label><input class="input" type="number" placeholder="0"></div><div class="field"><label>Unit cost (₱)</label><input class="input" type="number" placeholder="0.00"></div></div>
    <div class="mbtns"><button class="btn ghost" onclick="closeModal()">Cancel</button><button class="btn" onclick="closeModal();toast('Save delivery: connect to the API')">Save delivery</button></div>`);
}
function addPromo() {   // later: POST /api/v1/promotions
  modal(`<h3>New promotion</h3>
    <div class="grid2"><div class="field"><label>Code</label><input class="input mono" placeholder="e.g. XMAS25"></div><div class="field"><label>Discount (%)</label><input class="input" type="number" placeholder="0"></div></div>
    <div class="grid2"><div class="field"><label>Valid from</label><input class="input" type="date"></div><div class="field"><label>Valid to</label><input class="input" type="date"></div></div>
    <div class="mbtns"><button class="btn ghost" onclick="closeModal()">Cancel</button><button class="btn" onclick="closeModal();toast('Create promotion: connect to the API')">Create</button></div>`);
}
