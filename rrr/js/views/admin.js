/* =========================================================
   OWNER: Developer 1 · Jhon Matthew Bitangcor (Back-end / API)
   admin.js: admin screens
   Dashboard (sales, occupancy, low stock, feedback) and Manage:
   movies (TMDB import), screenings, cinemas and seats, F&B,
   suppliers and deliveries, promotions and tiers, staff, reports.
   ========================================================= */

const btn = (label, onclick, cls = 'ghost') => `<button class="btn sm ${cls}" onclick="${onclick}">${label}</button>`;
const table = (heads, rows, emptyMsg) => `<div class="tblwrap"><table class="tbl"><thead><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows || `<tr><td colspan="${heads.length}" class="empty">${emptyMsg}</td></tr>`}</tbody></table></div>`;

// A modal with a form. saveFn is the name of a function that reads the fields and calls the API.
function formModal(title, body, saveFn, saveLabel = 'Save') {
    modal(`<h3>${title}</h3>${body}<div id="merr" class="err"></div>
    <div class="mbtns"><button class="btn ghost" onclick="closeModal()">Cancel</button><button class="btn" onclick="${saveFn}(this)">${saveLabel}</button></div>`);
}
async function saveWith(button, work, okMsg) {
    await busy(button, async () => {
        try {
            await work();
            closeModal();
            if (okMsg) toast(okMsg);
            render();
        } catch (err) { $('#merr').textContent = err.message; }
    });
}
const select = (id, options, chosen) => `<select id="${id}" class="input">${options.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(chosen) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
const fieldWrap = (label, inner) => `<div class="field"><label>${label}</label>${inner}</div>`;

/* =========================================================
   Dashboard (FR-27, FR-40, FR-41)
   ========================================================= */
V.dashboard = () => {
    const d = S.data.dash;
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const max = Math.max(...d.week.map((w) => w.revenue), 1);
    const todayKey = DAYS[0];
    return `
  <div class="page-head"><div><div class="eyebrow">Admin</div><h1 class="title">Dashboard</h1></div>
    <div class="meta">${new Date().toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric', timeZone: CONFIG.timeZone })} · ${btn('Refresh', 'render()')}</div></div>
  <div class="kpis">
    <div class="card kpi hl"><div class="k">Ticket sales today</div><div class="v">${peso(d.today.ticket_sales)}</div><div class="d">Confirmed bookings</div></div>
    <div class="card kpi"><div class="k">Tickets sold today</div><div class="v">${d.today.tickets_sold}</div><div class="d">Seats</div></div>
    <div class="card kpi"><div class="k">Occupancy today</div><div class="v">${d.today.occupancy_pct}%</div><div class="d">${d.screenings.length} screenings</div></div>
    <div class="card kpi"><div class="k">F&amp;B revenue today</div><div class="v">${peso(d.today.fb_revenue)}</div><div class="d">Counter sales</div></div>
  </div>
  <div class="dash">
    <div class="card"><h3>Ticket revenue this week (₱)</h3>
      <div class="bars">${d.week.map((w, i) => `<div class="bar ${w.day === todayKey ? 'hi' : ''}"><em>${Math.round(w.revenue).toLocaleString()}</em><i style="height:${w.revenue / max * 100}%"></i><span>${days[i]}</span></div>`).join('')}</div></div>
    <div class="card"><h3>Low-stock alerts</h3>
      ${d.low_stock.length ? d.low_stock.map((i) => `<div class="alert"><span style="font-size:20px">${esc(i.icon)}</span><span class="n">${esc(i.name)}</span>${i.stock_qty ? `<span class="badge warn">${i.stock_qty} left</span>` : '<span class="badge bad">Out</span>'}</div>`).join('')
        : empty('No low-stock items.')}
      ${btn('Record delivery', "S.mTab='fb';go('manage')")}</div>
    <div class="card"><h3>Today's screenings</h3>${screeningTable(d.screenings)}</div>
    <div class="card"><h3>Latest feedback</h3>
      ${d.latest_feedback.length ? d.latest_feedback.map((f) => `<div class="fb"><span class="fstars">${stars(f.rating)}</span> <b>${esc(f.title)}</b>${f.comment ? `<div class="meta">“${esc(f.comment)}”</div>` : ''}</div>`).join('')
        : empty('No feedback yet.')}
      <div class="line mt-s"><span class="meta">Average rating (last 7 days)</span><b class="mono">${d.ratings.avg_rating} / 5 · ${d.ratings.review_count} reviews</b></div></div>
  </div>`;
};
V.dashboard.access = 'admin';
V.dashboard.load = async () => { S.data.dash = (await API.get('/reports/dashboard')).data; };

/* =========================================================
   Manage
   ========================================================= */
const MANAGE_TABS = [['movies', 'Movies'], ['screenings', 'Screenings'], ['cinemas', 'Cinemas'], ['fb', 'F&B & suppliers'],
    ['promos', 'Promotions & tiers'], ['staff', 'Staff accounts'], ['reports', 'Reports']];

V.manage = () => `
  <div class="page-head"><div><div class="eyebrow">Admin</div><h1 class="title">Manage</h1></div></div>
  ${tabs('mTab', MANAGE_TABS)}
  <div class="card mt">${({ movies: moviesTab, screenings: screeningsTab, cinemas: cinemasTab, fb: fbTab,
    promos: promosTab, staff: staffTab, reports: reportsTab })[S.mTab]()}</div>`;
V.manage.access = 'admin';
V.manage.load = async () => {
    const get = async (p) => (await API.get(p)).data;
    switch (S.mTab) {
    case 'movies': S.data.movies = await get('/movies?status=all&limit=100'); break;
    case 'screenings':
        S.mDate ||= DAYS[0];
        [S.data.screenings, S.data.movies, S.data.auds] = await Promise.all([
            get(`/screenings?date=${S.mDate}&include_cancelled=true&limit=100`), get('/movies?limit=100'), get('/auditoriums')]);
        break;
    case 'cinemas': S.data.auds = await get('/auditoriums'); break;
    case 'fb':
        [S.data.items, S.data.suppliers, S.data.foodCost] = await Promise.all([
            get('/fb-items?include_inactive=true'), get('/suppliers'), get('/reports/food-cost')]);
        break;
    case 'promos': [S.data.promos, S.data.tiers] = await Promise.all([get('/promotions?all=true'), get('/membership-tiers')]); break;
    case 'staff': S.data.staff = await get('/staff'); break;
    case 'reports':
        S.rFrom ||= dayKey(Date.now() - 6 * 86400000); S.rTo ||= DAYS[0];
        [S.data.sales, S.data.feedback] = await Promise.all([
            get(`/reports/sales?from=${S.rFrom}&to=${S.rTo}`), get(`/reports/feedback?from=${S.rFrom}&to=${S.rTo}`)]);
        break;
    default: break;
    }
};

/* ---------- Movies (FR-01, FR-02, FR-03) ---------- */
const STATUS_LABEL = { now_showing: ['ok', 'Now showing'], coming_soon: ['warn', 'Coming soon'], archived: ['bad', 'Archived'] };

function moviesTab() {
    const rows = S.data.movies.map((m) => `<tr><td><div class="tt">${poster(m, 'thumb')}${esc(m.title)}</div></td>
      <td>${esc(m.genres.join(', '))}</td><td>${fmtMins(m.duration_min)}</td><td>${esc(m.age_rating)}</td>
      <td><span class="badge info">${m.source === 'tmdb' ? 'TMDB' : 'Manual'}</span></td>
      <td><span class="badge ${STATUS_LABEL[m.status][0]}">${STATUS_LABEL[m.status][1]}</span></td>
      <td style="white-space:nowrap">${btn('Edit', `movieForm(${m.movie_id})`)} ${m.status === 'archived'
        ? btn('Restore', `setMovieStatus(${m.movie_id},'now_showing')`) : btn('Archive', `setMovieStatus(${m.movie_id},'archived')`)}</td></tr>`).join('');
    return `<div class="mhead"><h3 style="margin:0">Movies</h3><div class="btnrow">${btn('Add manually', 'movieForm()')}${btn('+ Add from TMDB', 'tmdbSearchModal()', '')}</div></div>
    ${table(['Movie', 'Genre', 'Runtime', 'Rating', 'Source', 'Status', ''], rows, 'No movies yet.')}
    <p class="fine">Archived movies are hidden from customers but stay in booking history. Editing a TMDB movie marks it as manual, so TMDB data never overwrites your edits.</p>`;
}

function tmdbSearchModal() {
    modal(`<h3>Add movie from TMDB</h3><p class="meta">Search by title or TMDB ID. Details and poster are filled in automatically.</p>
    <div class="inline mt-s"><input id="tq" class="input" placeholder="Movie title or TMDB ID" onkeydown="if(event.key==='Enter')tmdbSearch()"><button class="btn purple" onclick="tmdbSearch(this)">Search</button></div>
    <div id="tres"></div>
    <div class="mbtns"><button class="btn ghost" onclick="movieForm()">Add manually instead</button><button class="btn ghost" onclick="closeModal()">Close</button></div>`);
    $('#tq').focus();
}
async function tmdbSearch(button) {
    const q = val('tq');
    if (!q) return;
    await busy(button, async () => {
        try {
            const results = (await API.get(`/movies/search-tmdb?q=${encodeURIComponent(q)}`)).data;
            $('#tres').innerHTML = results.length ? results.map((r) => `<div class="res">
          ${r.poster_url ? `<div class="poster img thumb" style="background:#2A0F5C url('${esc(r.poster_url)}') center/cover"></div>` : '<div class="poster thumb" style="background:#4A1D96"></div>'}
          <div class="rinfo"><b>${esc(r.title)}</b><div class="meta">${esc(r.release_date || 'No date')} · TMDB ${r.tmdb_id}</div></div>
          ${r.already_added ? '<span class="badge info">Added</span>' : btn('Import', `importMovie(this, ${r.tmdb_id})`, '')}</div>`).join('')
                : `<p class="meta mt-s">No results for “${esc(q)}”.</p>`;
        } catch (err) {
            $('#tres').innerHTML = `<div class="callout">${esc(err.message)}</div>`;
        }
    });
}
async function importMovie(button, tmdbId) {
    await busy(button, async () => {
        try {
            const m = (await API.post('/movies', { tmdb_id: tmdbId })).data;
            closeModal(); toast(`${m.title} was added.`); render();
        } catch (err) { toast(err.message, true); }
    });
}

function movieForm(id) {
    const m = id ? S.data.movies.find((x) => x.movie_id === id) : { title: '', duration_min: '', genres: [], age_rating: 'G', synopsis: '', poster_url: '', release_date: '', status: 'now_showing' };
    formModal(id ? 'Edit movie' : 'Add movie manually', `
    ${fld('mt', 'Title', 'text', 'Movie title', m.title)}
    <div class="grid2">${fld('mr', 'Runtime (minutes)', 'number', '120', m.duration_min)}
      ${fieldWrap('Age rating', select('ma', ['G', 'PG', 'R-13', 'R-16', 'R-18'].map((r) => [r, r]), m.age_rating))}</div>
    ${fld('mg', 'Genres (comma separated)', 'text', 'Drama, Comedy', m.genres.join(', '))}
    <div class="grid2">${fld('md', 'Release date', 'date', '', m.release_date || '')}
      ${fieldWrap('Status', select('ms', [['now_showing', 'Now showing'], ['coming_soon', 'Coming soon'], ['archived', 'Archived']], m.status))}</div>
    ${fld('mp', 'Poster image URL (optional)', 'url', 'https://…', m.poster_url || '')}
    <div class="field"><label for="my">Synopsis</label><textarea id="my" class="input" rows="3">${esc(m.synopsis)}</textarea></div>`,
    `saveMovie.bind(null, ${id || 0})`);
}
async function saveMovie(id, button) {
    const body = { title: val('mt'), duration_min: +val('mr'), age_rating: val('ma'), genres: val('mg'), release_date: val('md') || null,
        status: val('ms'), poster_url: val('mp') || null, synopsis: $('#my').value };
    await saveWith(button, () => (id ? API.patch(`/movies/${id}`, body) : API.post('/movies', body)), id ? 'Movie updated.' : 'Movie added.');
}
async function setMovieStatus(id, status) {
    try { await API.patch(`/movies/${id}`, { status }); toast(status === 'archived' ? 'Movie archived.' : 'Movie restored.'); render(); } catch (err) { toast(err.message, true); }
}

/* ---------- Screenings (FR-04, FR-05, FR-08) ---------- */
function screeningsTab() {
    const rows = S.data.screenings.map((s) => {
        const future = new Date(s.start_time) > new Date();
        return `<tr><td><div class="tt">${poster(s, 'thumb')}${esc(s.title)}</div></td><td>${esc(s.auditorium)}</td>
      <td class="mono">${fmtTime(s.start_time)}–${fmtTime(s.end_time)}</td><td>${peso(s.base_price)}</td><td>${s.booked} / ${s.capacity}</td>
      <td>${s.status === 'cancelled' ? '<span class="badge bad">Cancelled</span>' : future ? '<span class="badge ok">Scheduled</span>' : '<span class="badge info">Started</span>'}</td>
      <td style="white-space:nowrap">${s.status === 'scheduled' && future ? `${btn('Cancel', `cancelScreening(${s.screening_id})`)} ${btn('Delete', `deleteScreening(${s.screening_id})`)}` : ''}</td></tr>`;
    }).join('');
    return `<div class="mhead"><h3 style="margin:0">Screenings</h3>
      <div class="btnrow"><input type="date" class="input" style="width:auto" value="${S.mDate}" onchange="S.mDate=this.value;render()" aria-label="Date">${btn('+ Add screening', 'screeningForm()', '')}</div></div>
    ${table(['Movie', 'Cinema', 'Time', 'Base price', 'Booked', 'Status', ''], rows, 'No screenings on this date.')}
    <p class="fine">End time = start time + runtime + 15-minute cleaning buffer. Overlapping screenings in the same cinema are refused. Screenings with bookings can be cancelled but not deleted.</p>`;
}
function screeningForm() {
    const movies = S.data.movies.filter((m) => m.status !== 'archived');
    formModal('Add screening', `
    ${fieldWrap('Movie', select('sm', movies.map((m) => [m.movie_id, `${m.title} (${fmtMins(m.duration_min)})`])))}
    ${fieldWrap('Cinema', select('sa', S.data.auds.map((a) => [a.auditorium_id, `${a.name} · ${a.seat_count} seats`])))}
    <div class="grid2">${fld('sd', 'Date', 'date', '', S.mDate)}${fld('st', 'Start time', 'time', '', '')}</div>
    ${fld('sp', 'Base price (₱, Standard seat)', 'number', '350', '350')}
    <p class="fine">Premium seats cost 30% more than the base price.</p>`, 'saveScreening');
}
async function saveScreening(button) {
    if (!val('st')) { $('#merr').textContent = 'Please choose a start time.'; return; }
    await saveWith(button, async () => {
        await API.post('/screenings', { movie_id: +val('sm'), auditorium_id: +val('sa'), start_time: `${val('sd')}T${val('st')}`, base_price: +val('sp') });
        S.mDate = val('sd');
    }, 'Screening created.');
}
function cancelScreening(id) {
    const s = S.data.screenings.find((x) => x.screening_id === id);
    modal(`<h3>Cancel this screening?</h3><p class="meta">${esc(s.title)} · ${fmtDateTime(s.start_time)} · ${esc(s.auditorium)}</p>
    <div class="callout">${s.booked ? `<b>${s.booked} seats</b> are booked. Every booking will be cancelled and refunded.` : 'Nobody has booked this screening yet.'}</div>
    <div id="merr" class="err"></div>
    <div class="mbtns"><button class="btn ghost" onclick="closeModal()">Keep it</button><button class="btn" onclick="doCancelScreening(this, ${id})">Cancel screening</button></div>`);
}
async function doCancelScreening(button, id) {
    await saveWith(button, async () => {
        const r = (await API.patch(`/screenings/${id}`, { status: 'cancelled' })).data;
        if (r.affected_customers?.length) setTimeout(() => toast(`${r.affected_customers.length} bookings were cancelled and refunded.`), 50);
    }, 'Screening cancelled.');
}
async function deleteScreening(id) {
    try { await API.del(`/screenings/${id}`); toast('Screening deleted.'); render(); } catch (err) { toast(err.message, true); }
}

/* ---------- Cinemas and seats (FR-14) ---------- */
function cinemasTab() {
    const rows = S.data.auds.map((a) => `<tr><td><b>${esc(a.name)}</b></td><td>${a.total_rows} rows × ${a.seats_per_row}</td>
      <td>${a.seat_count}</td><td>${a.premium_seats}</td><td>${a.disabled_seats.length ? a.disabled_seats.join(', ') : '—'}</td>
      <td>${btn('Disable / enable seat', `seatForm(${a.auditorium_id})`)}</td></tr>`).join('');
    return `<div class="mhead"><h3 style="margin:0">Cinemas</h3>${btn('+ Add cinema', 'cinemaForm()', '')}</div>
    ${table(['Cinema', 'Layout', 'Seats', 'Premium', 'Disabled seats', ''], rows, 'No cinemas yet.')}`;
}
function cinemaForm() {
    formModal('Add cinema', `${fld('cn', 'Name', 'text', 'Cinema 6')}
    <div class="grid2">${fld('cr', 'Rows (max 26)', 'number', '8', '8')}${fld('cs', 'Seats per row', 'number', '12', '12')}</div>
    ${fld('cp', 'Premium rows (counted from the back)', 'number', '2', '2')}`, 'saveCinema');
}
async function saveCinema(button) {
    await saveWith(button, () => API.post('/auditoriums', { name: val('cn'), total_rows: +val('cr'), seats_per_row: +val('cs'), premium_rows: +val('cp') }), 'Cinema created.');
}
function seatForm(id) {
    const a = S.data.auds.find((x) => x.auditorium_id === id);
    formModal(`Seats in ${esc(a.name)}`, `${fld('sc', 'Seat code', 'text', 'e.g. C5')}
    ${fieldWrap('Change to', select('sx', [['false', 'Disabled (broken)'], ['true', 'Enabled']]))}
    <p class="fine">Disabled seats show as unavailable and can't be booked.</p>`, `saveSeat.bind(null, ${id})`);
}
async function saveSeat(id, button) {
    await saveWith(button, () => API.patch(`/auditoriums/${id}/seats/${encodeURIComponent(val('sc').toUpperCase())}`, { is_active: val('sx') === 'true' }), 'Seat updated.');
}

/* ---------- F&B, suppliers, deliveries, food cost (FR-24 to FR-30) ---------- */
const CATEGORIES = ['Popcorn', 'Drinks', 'Snacks', 'Combos'];
function fbTab() {
    const fc = S.data.foodCost.totals;
    const itemRows = S.data.items.map((i) => `<tr><td><b>${esc(i.icon)} ${esc(i.name)}</b></td><td>${esc(i.category)}</td><td>${peso(i.price)}</td><td>${peso(i.unit_cost)}</td>
      <td>${i.price ? Math.round((i.price - i.unit_cost) / i.price * 100) : 0}%</td>
      <td>${!i.stock_qty ? '<span class="badge bad">0</span>' : i.low_stock ? `<span class="badge warn">${i.stock_qty}</span>` : i.stock_qty}</td><td>${i.reorder_level}</td>
      <td>${i.active ? '<span class="badge ok">Active</span>' : '<span class="badge bad">Inactive</span>'}</td>
      <td style="white-space:nowrap">${btn('Edit', `itemForm(${i.item_id})`)} ${btn(i.active ? 'Deactivate' : 'Activate', `toggleItem(${i.item_id}, ${!i.active})`)}</td></tr>`).join('');
    const supRows = S.data.suppliers.map((s) => `<tr><td><b>${esc(s.name)}</b></td><td>${esc(s.contact)}</td><td>${esc(s.supplies)}</td><td>${btn('Remove', `removeSupplier(${s.supplier_id})`)}</td></tr>`).join('');
    return `
    <div class="minis">
      <div class="card"><div class="meta">F&amp;B revenue · last 30 days</div><div class="title" style="font-size:24px">${peso(fc.revenue)}</div></div>
      <div class="card"><div class="meta">Food cost (COGS)</div><div class="title" style="font-size:24px">${peso(fc.cost)}</div></div>
      <div class="card"><div class="meta">Gross margin</div><div class="title" style="font-size:24px;color:var(--o3)">${fc.gross_margin_pct}%</div></div>
    </div>
    <div class="mhead"><h3 style="margin:0">F&amp;B items</h3><div class="btnrow">${btn('Record delivery', 'deliveryForm()')}${btn('+ Add item', 'itemForm()', '')}</div></div>
    ${table(['Item', 'Category', 'Price', 'Unit cost', 'Margin', 'Stock', 'Reorder at', 'Status', ''], itemRows, 'No F&amp;B items yet.')}
    <div class="mhead mt"><h3 style="margin:0">Suppliers</h3>${btn('+ Add supplier', 'supplierForm()')}</div>
    ${table(['Supplier', 'Contact', 'Supplies', ''], supRows, 'No suppliers yet.')}`;
}
function itemForm(id) {
    const i = id ? S.data.items.find((x) => x.item_id === id) : { name: '', category: 'Popcorn', price: '', unit_cost: '', reorder_level: 10, icon: '🍿', stock_qty: 0 };
    formModal(id ? 'Edit item' : 'Add F&B item', `${fld('in', 'Name', 'text', 'Classic Popcorn (L)', i.name)}
    <div class="grid2">${fieldWrap('Category', select('ic', CATEGORIES.map((c) => [c, c]), i.category))}${fld('ii', 'Icon (emoji)', 'text', '🍿', i.icon)}</div>
    <div class="grid2">${fld('ip', 'Selling price (₱)', 'number', '0.00', i.price)}${fld('iu', 'Unit cost (₱)', 'number', '0.00', i.unit_cost)}</div>
    <div class="grid2">${fld('ir', 'Reorder level', 'number', '10', i.reorder_level)}${id ? '' : fld('is', 'Starting stock', 'number', '0', '0')}</div>
    ${id ? '<p class="fine">Stock changes only through sales and deliveries.</p>' : ''}`, `saveItem.bind(null, ${id || 0})`);
}
async function saveItem(id, button) {
    const body = { name: val('in'), category: val('ic'), icon: val('ii') || '🍿', price: +val('ip'), unit_cost: +val('iu'), reorder_level: +val('ir') };
    if (!id) body.stock_qty = +val('is');
    await saveWith(button, () => (id ? API.patch(`/fb-items/${id}`, body) : API.post('/fb-items', body)), id ? 'Item updated.' : 'Item added.');
}
async function toggleItem(id, active) {
    try { await API.patch(`/fb-items/${id}`, { active }); render(); } catch (err) { toast(err.message, true); }
}
function deliveryForm() {
    if (!S.data.suppliers.length) return toast('Add a supplier first.', true);
    formModal('Record supplier delivery', `
    ${fieldWrap('Supplier', select('ds', S.data.suppliers.map((s) => [s.supplier_id, s.name])))}
    ${fieldWrap('Item', select('di', S.data.items.map((i) => [i.item_id, `${i.name} (${i.stock_qty} in stock)`])))}
    <div class="grid2">${fld('dq', 'Quantity', 'number', '0')}${fld('dc', 'Unit cost (₱)', 'number', '0.00')}</div>`, 'saveDelivery');
}
async function saveDelivery(button) {
    await saveWith(button, () => API.post('/deliveries', { supplier_id: +val('ds'), item_id: +val('di'), quantity: +val('dq'), unit_cost: +val('dc') }), 'Delivery recorded. Stock updated.');
}
function supplierForm() {
    formModal('Add supplier', `${fld('sn', 'Name', 'text', 'Supplier name')}${fld('sc', 'Contact', 'text', 'Phone or email')}${fld('ss', 'Supplies', 'text', 'What they deliver')}`, 'saveSupplier');
}
async function saveSupplier(button) {
    await saveWith(button, () => API.post('/suppliers', { name: val('sn'), contact: val('sc'), supplies: val('ss') }), 'Supplier added.');
}
async function removeSupplier(id) {
    try { await API.del(`/suppliers/${id}`); toast('Supplier removed.'); render(); } catch (err) { toast(err.message, true); }
}

/* ---------- Promotions and membership tiers (FR-35, FR-36) ---------- */
function promosTab() {
    const promoRows = S.data.promos.map((p) => `<tr><td class="mono"><b>${esc(p.code)}</b></td><td>${p.discount_pct}%</td><td>${p.valid_from} – ${p.valid_to}</td>
      <td>${p.is_valid_today ? '<span class="badge ok">Active</span>' : p.active ? '<span class="badge warn">Not in date range</span>' : '<span class="badge bad">Inactive</span>'}</td>
      <td>${btn(p.active ? 'Deactivate' : 'Activate', `togglePromo(${p.promo_id}, ${!p.active})`)}</td></tr>`).join('');
    const tierRows = S.data.tiers.map((t) => `<tr><td><b>${esc(t.name)}</b></td><td>${t.min_points.toLocaleString()}</td><td>${t.discount_pct}%</td><td>${btn('Edit', `tierForm(${t.tier_id})`)}</td></tr>`).join('');
    return `<div class="mhead"><h3 style="margin:0">Promotions</h3>${btn('+ New promotion', 'promoForm()', '')}</div>
    ${table(['Code', 'Discount', 'Valid', 'Status', ''], promoRows, 'No promotions yet.')}
    <div class="mhead mt"><h3 style="margin:0">Membership tiers</h3></div>
    ${table(['Tier', 'Points needed', 'Ticket discount', ''], tierRows, 'No tiers yet.')}
    <p class="fine">Customers earn 1 point per ₱10 spent and move up automatically.</p>`;
}
function promoForm() {
    formModal('New promotion', `<div class="grid2">${fld('pc', 'Code', 'text', 'XMAS25')}${fld('pd', 'Discount (%)', 'number', '10')}</div>
    <div class="grid2">${fld('pf', 'Valid from', 'date', '', DAYS[0])}${fld('pt', 'Valid to', 'date', '')}</div>`, 'savePromo', 'Create');
}
async function savePromo(button) {
    await saveWith(button, () => API.post('/promotions', { code: val('pc'), discount_pct: +val('pd'), valid_from: val('pf'), valid_to: val('pt') }), 'Promotion created.');
}
async function togglePromo(id, active) {
    try { await API.patch(`/promotions/${id}`, { active }); render(); } catch (err) { toast(err.message, true); }
}
function tierForm(id) {
    const t = S.data.tiers.find((x) => x.tier_id === id);
    formModal(`Edit ${esc(t.name)} tier`, `<div class="grid2">${fld('tp', 'Points needed', 'number', '0', t.min_points)}${fld('td', 'Ticket discount (%)', 'number', '0', t.discount_pct)}</div>`, `saveTier.bind(null, ${id})`);
}
async function saveTier(id, button) {
    await saveWith(button, () => API.patch(`/membership-tiers/${id}`, { min_points: +val('tp'), discount_pct: +val('td') }), 'Tier updated.');
}

/* ---------- Staff accounts (FR-38) ---------- */
function staffTab() {
    const rows = S.data.staff.map((s) => `<tr><td><b>${esc(s.full_name)}</b></td><td>${esc(s.email)}</td><td><span class="badge info">${s.role}</span></td>
      <td>${s.status === 'active' ? '<span class="badge ok">Active</span>' : '<span class="badge bad">Disabled</span>'}</td>
      <td style="white-space:nowrap">${btn('Reset password', `resetForm(${s.user_id})`)} ${s.user_id === session.user.user_id ? ''
        : btn(s.status === 'active' ? 'Disable' : 'Enable', `toggleStaff(${s.user_id}, '${s.status === 'active' ? 'disabled' : 'active'}')`)}</td></tr>`).join('');
    return `<div class="mhead"><h3 style="margin:0">Staff accounts</h3>${btn('+ Add staff', 'staffForm()', '')}</div>
    ${table(['Name', 'Email', 'Role', 'Status', ''], rows, 'No staff accounts yet.')}`;
}
function staffForm() {
    formModal('Add staff account', `${fld('fn', 'Full name', 'text', 'Full name')}${fld('fe', 'Email', 'email', 'name@radianite.ph')}
    <div class="grid2">${fld('fp', 'Temporary password', 'text', 'At least 8 characters')}${fieldWrap('Role', select('fr', [['staff', 'Staff (counter)'], ['admin', 'Admin']]))}</div>`, 'saveStaff', 'Create');
}
async function saveStaff(button) {
    await saveWith(button, () => API.post('/staff', { full_name: val('fn'), email: val('fe'), password: val('fp'), role: val('fr') }), 'Staff account created.');
}
function resetForm(id) {
    formModal('Reset password', `${fld('rp', 'New temporary password', 'text', 'At least 8 characters')}`, `saveReset.bind(null, ${id})`);
}
async function saveReset(id, button) {
    await saveWith(button, () => API.patch(`/staff/${id}`, { password: val('rp') }), 'Password reset.');
}
async function toggleStaff(id, status) {
    try { await API.patch(`/staff/${id}`, { status }); render(); } catch (err) { toast(err.message, true); }
}

/* ---------- Reports (FR-40, FR-41) ---------- */
function reportsTab() {
    const s = S.data.sales;
    const dayRows = s.days.map((d) => `<tr><td>${fmtDate(d.day + 'T12:00:00+08:00')}</td><td>${d.tickets_sold}</td><td>${peso(d.ticket_revenue)}</td><td>${peso(d.fb_revenue)}</td>
      <td><div class="occ"><div class="prog"><i style="width:${d.occupancy_pct}%"></i></div><span>${d.occupancy_pct}%</span></div></td></tr>`).join('');
    const fbRows = S.data.feedback.movies.map((m) => `<tr><td><b>${esc(m.title)}</b></td><td class="fstars">${stars(Math.round(m.avg_rating))}</td><td>${m.avg_rating}</td><td>${m.rating_count}</td>
      <td>${(m.recent_comments || []).filter((c) => c.comment).slice(0, 1).map((c) => `“${esc(c.comment)}”`).join('') || '—'}</td></tr>`).join('');
    return `<div class="mhead"><h3 style="margin:0">Sales report</h3>
      <div class="btnrow"><input type="date" class="input" style="width:auto" value="${S.rFrom}" onchange="S.rFrom=this.value;render()" aria-label="From">
      <input type="date" class="input" style="width:auto" value="${S.rTo}" onchange="S.rTo=this.value;render()" aria-label="To"></div></div>
    <div class="minis">
      <div class="card"><div class="meta">Tickets sold</div><div class="title" style="font-size:24px">${s.totals.tickets_sold}</div></div>
      <div class="card"><div class="meta">Ticket revenue</div><div class="title" style="font-size:24px">${peso(s.totals.ticket_revenue)}</div></div>
      <div class="card"><div class="meta">F&amp;B revenue</div><div class="title" style="font-size:24px">${peso(s.totals.fb_revenue)}</div></div>
    </div>
    ${table(['Day', 'Tickets', 'Ticket revenue', 'F&B revenue', 'Occupancy'], dayRows, 'No days in range.')}
    <h3 class="mt">Feedback per movie</h3>
    ${table(['Movie', 'Rating', 'Average', 'Reviews', 'Latest comment'], fbRows, 'No feedback in this period.')}`;
}
