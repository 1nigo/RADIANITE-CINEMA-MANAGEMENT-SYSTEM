/* =========================================================
   OWNER: Developer 2 · Paul Justin Santa Rosa (Front-end)
   customer.js: customer screens
   Home / Now Showing, movie details, seat selection (also used
   by staff for walk-ins), checkout, e-ticket, My Account, login.
   ========================================================= */

/* ---------- Home / Now Showing (FR-06, FR-07) ---------- */
V.home = () => {
    const movies = S.data.movies;
    const now = movies.filter((m) => m.status === 'now_showing');
    const f = now.find((m) => m.showtimes?.length) || now[0] || movies[0];
    const next = f?.showtimes?.find((t) => new Date(t.start_time) > new Date());
    const shows = now.reduce((n, m) => n + (m.showtimes?.length || 0), 0);
    return `
  <section class="hero">
    <div>
      <div class="eyebrow">Now showing · Radianite Cinemas</div>
      <h1 class="big">Experience cinema<br>in a <span class="grad">new light.</span></h1>
      <p class="lead">Browse showtimes, pick your exact seat on a live seat map, and get your e-ticket in seconds.</p>
      <div class="btnrow">
        ${f ? `<button class="btn" onclick="go('details',{id:${f.movie_id}})">Book ${esc(f.title)}</button>` : ''}
        <button class="btn ghost" onclick="document.getElementById('browse').scrollIntoView()">Browse all movies</button>
      </div>
      <div class="stats">
        <div><b>${now.length}</b><span>Now showing</span></div>
        <div><b>${shows}</b><span>Shows ${S.day === DAYS[0] ? 'today' : 'on ' + dayLabel(S.day)}</span></div>
        <div><b>${CONFIG.seatHoldMinutes} min</b><span>Seat hold while you pay</span></div>
      </div>
    </div>
    ${f ? `<div class="hero-art">${poster(f, 'big')}${next ? `<div class="hero-tag">Next show<b>${fmtTime(next.start_time)} · ${esc(next.auditorium)}</b></div>` : ''}</div>` : ''}
  </section>
  <section id="browse">
    <div class="toolbar">
      ${tabs('tab', [['now', 'Now Showing'], ['soon', 'Upcoming']])}
      <div class="filters">
        <input class="input search" placeholder="Search movie title…" value="${esc(S.q)}" oninput="S.q=this.value;refreshGrid()" aria-label="Search movies">
        <select class="input" onchange="S.genre=this.value;refreshGrid()" aria-label="Filter by genre">${genres().map((g) => `<option ${g === S.genre ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select>
      </div>
    </div>
    ${S.tab === 'now' ? daysHTML('render()') : ''}
    <div class="mgrid" id="grid">${gridHTML()}</div>
  </section>`;
};
V.home.load = async () => {
    S.data.movies = (await API.get(`/movies?date=${S.day}&limit=100`)).data;
};

function genres() {
    return ['All genres', ...new Set((S.data.movies || []).flatMap((m) => m.genres))];
}
function gridHTML() {
    const status = S.tab === 'now' ? 'now_showing' : 'coming_soon';
    const q = S.q.toLowerCase();
    const list = S.data.movies.filter((m) => m.status === status
        && (S.genre === 'All genres' || m.genres.includes(S.genre)) && m.title.toLowerCase().includes(q));
    if (!list.length) return empty(S.q || S.genre !== 'All genres' ? 'No movies match your search. Try another title or genre.' : 'No movies here yet.');
    return list.map((m) => `
    <div class="mcard">
      <div onclick="go('details',{id:${m.movie_id}})">${poster(m)}</div>
      <h3 onclick="go('details',{id:${m.movie_id}})">${esc(m.title)}</h3>
      <div class="meta">${esc(m.genres.join(' · '))} · ${fmtMins(m.duration_min)}</div>
      <div class="times">${m.status === 'now_showing'
        ? (m.showtimes.length ? m.showtimes.map((t) => timeBtn(t)).join('') : '<span class="meta">No shows on this day</span>')
        : `<span class="badge warn">Opens ${m.release_date ? fmtDate(m.release_date + 'T12:00:00+08:00') : 'soon'}</span>`}</div>
    </div>`).join('');
}
function timeBtn(t) {
    const past = new Date(t.start_time) <= new Date();
    return `<button class="time" ${past ? 'disabled style="opacity:.4;cursor:not-allowed"' : ''} onclick="pickScreening(${t.screening_id})" title="${esc(t.auditorium)}">${fmtTime(t.start_time)}</button>`;
}
function refreshGrid() { $('#grid').innerHTML = gridHTML(); }
function pickScreening(id) { S.promo = ''; go('seats', { id }); }

/* ---------- Movie details ---------- */
V.details = () => {
    const m = S.data.movie;
    const today = m.showtimes.filter((t) => dayKey(t.start_time) === S.day);
    return `
  <a class="back" onclick="go('home')">← Back to movies</a>
  <div class="detail">
    <div>${poster(m, 'big')}</div>
    <div>
      <div class="eyebrow">${m.status === 'now_showing' ? 'Now showing' : 'Coming soon'}</div>
      <h1 class="title">${esc(m.title)}</h1>
      <div class="pills">
        <span class="badge info">${esc(m.age_rating)}</span><span class="badge info">${fmtMins(m.duration_min)}</span>
        ${m.genres.map((g) => `<span class="badge info">${esc(g)}</span>`).join('')}
        ${m.score ? `<span class="badge warn">★ ${m.score} / 10</span>` : ''}
      </div>
      <p class="syn">${esc(m.synopsis)}</p>
      ${m.status === 'now_showing' ? `
      <div class="card">
        <h3>Showtimes</h3>
        ${daysHTML('render()')}
        <div class="meta">${m.showtimes.length ? `Standard seats from ${peso(Math.min(...m.showtimes.map((t) => t.base_price)))} · ` : ''}Premium rows cost 30% more</div>
        <div class="times lg">${today.length ? today.map((t) => timeBtn(t)).join('') : '<span class="meta">No shows on this day. Try another date.</span>'}</div>
      </div>` : `
      <div class="card"><h3>Tickets open soon</h3><p class="meta">Booking for ${esc(m.title)} opens when its screenings are scheduled.</p></div>`}
      ${m.source === 'tmdb' ? '<p class="tmdb">Movie details provided by TMDB.</p>' : ''}
    </div>
  </div>`;
};
V.details.load = async () => {
    S.data.movie = (await API.get(`/movies/${S.p.id}`)).data;
};

/* ---------- Seat selection (FR-09 to FR-13; customers and staff walk-ins) ---------- */
V.seats = () => {
    const { screening: s } = S.data.map;
    const closed = s.status !== 'scheduled' || new Date(s.start_time) <= new Date();
    const back = isStaff() ? `go('boxoffice')` : `go('details',{id:${s.movie_id}})`;
    return `
  <a class="back" onclick="${back}">← ${isStaff() ? 'Box Office' : esc(s.title)}</a>
  <div class="split">
    <div class="card">
      <div class="seat-head">
        <div><div class="eyebrow">Step 1 of 3 · Choose seats</div><h2>${esc(s.title)}</h2>
          <div class="meta">${fmtDateTime(s.start_time)} · ${esc(s.auditorium)}</div></div>
        <div id="timerBox"></div>
      </div>
      ${closed ? `<div class="callout">${s.status !== 'scheduled' ? 'This screening was cancelled.' : 'This screening has already started.'} Seats can't be booked.</div>` : ''}
      <div class="seatwrap"><div class="seatmap" id="seatmap">${seatRows()}</div></div>
      <div class="legend">
        <span><i class="seat"></i>Available</span>
        <span><i class="seat sel">✓</i>Your seats</span>
        <span><i class="seat held">◷</i>Held by others</span>
        <span><i class="seat booked">✕</i>Booked / unavailable</span>
        <span><i class="seat prem"></i>Premium</span>
      </div>
      <p class="fine hint">The seat map refreshes every ${CONFIG.pollSeconds} seconds · up to ${CONFIG.maxSeats} seats per booking${session.user ? '' : ' · log in to choose seats'}</p>
    </div>
    <aside class="card sticky" id="summary">${seatSummary()}</aside>
  </div>`;
};
V.seats.load = async () => {
    await loadSeatMap();
};
V.seats.after = () => {
    tick();
    S.poll = setInterval(refreshSeats, CONFIG.pollSeconds * 1000);     // FR-10
};

async function loadSeatMap() {
    const map = (await API.get(`/screenings/${S.p.id}/seats`)).data;
    S.data.map = map;
    S.hold = map.my_hold ? { ...map.my_hold, screening_id: map.screening.screening_id } : null;
}
async function refreshSeats() {
    if (S.view !== 'seats' || S.seatBusy) return;
    try {
        await loadSeatMap();
        $('#seatmap').innerHTML = seatRows();
        $('#summary').innerHTML = seatSummary();
        tick();
    } catch { /* keep the last map if one refresh fails */ }
}

function seatRows() {
    const seats = S.data.map.seats;
    const rows = [...new Set(seats.map((x) => x.row))];
    const perRow = Math.max(...seats.map((x) => x.number));
    const aisle = Math.ceil(perRow / 2);
    return `<div class="screen">SCREEN</div>` + rows.map((r) => `<div class="srow"><span class="rlab">${r}</span>${
        seats.filter((x) => x.row === r).map((x) => {
            const cls = { booked: 'booked', disabled: 'booked', held: 'held', mine: 'sel' }[x.status] || '';
            const icon = { booked: '✕', disabled: '✕', held: '◷', mine: '✓' }[x.status] || x.number;
            const label = { booked: 'booked', disabled: 'unavailable', held: 'held by another customer', mine: 'selected' }[x.status] || 'available';
            return `${x.number === aisle + 1 ? '<span class="aisle"></span>' : ''}<button class="seat ${x.type === 'premium' ? 'prem' : ''} ${cls}" aria-label="Seat ${x.code}, ${x.type}, ${label}, ${peso(x.price)}" title="${x.code} · ${peso(x.price)}" onclick="toggleSeat('${x.code}')">${icon}</button>`;
        }).join('')}<span class="rlab">${r}</span></div>`).join('');
}

function seatSummary() {
    const mine = S.data.map.seats.filter((x) => x.status === 'mine');
    const std = mine.filter((x) => x.type === 'standard');
    const pre = mine.filter((x) => x.type === 'premium');
    const sum = (list) => list.reduce((n, x) => n + x.price, 0);
    const next = isStaff() ? 'walkpay' : 'checkout';
    return `<h3>Booking summary</h3>
    ${mine.length ? `<div class="seatlist">${mine.map((x) => `<span class="chip on">${x.code}</span>`).join('')}</div>`
        : `<p class="meta">No seats selected yet. Tap a seat on the map.</p>`}
    <div class="line"><span>Standard × ${std.length}</span><span>${peso(sum(std))}</span></div>
    <div class="line"><span>Premium × ${pre.length}</span><span>${peso(sum(pre))}</span></div>
    <div class="line total"><span>Subtotal</span><span>${peso(sum(mine))}</span></div>
    <button class="btn full" ${mine.length ? '' : 'disabled'} onclick="go('${next}',{id:${S.p.id}})">${isStaff() ? 'Continue to cash payment →' : 'Continue to checkout →'}</button>`;
}

async function toggleSeat(code) {
    if (!session.user) { toast('Please log in to choose seats.'); go('login', { next: 'seats', nextParams: S.p }); return; }
    if (role() === 'admin') { toast('Admins can\'t book seats. Use a staff or customer account.', true); return; }
    if (S.seatBusy) return;
    const seat = S.data.map.seats.find((x) => x.code === code);
    if (seat.status === 'disabled') return toast(`Seat ${code} is not available.`, true);
    if (seat.status === 'booked' || seat.status === 'held') return toast(`Seat ${code} was just taken. Please pick another.`, true);

    const current = S.data.map.seats.filter((x) => x.status === 'mine').map((x) => x.code);
    const next = current.includes(code) ? current.filter((c) => c !== code) : [...current, code];
    if (next.length > CONFIG.maxSeats) return toast(`You can book up to ${CONFIG.maxSeats} seats at a time.`, true);

    S.seatBusy = true;
    try {
        if (!next.length) await API.del(`/screenings/${S.p.id}/holds/${S.hold.hold_id}`);
        else await API.post(`/screenings/${S.p.id}/holds`, { seats: next, hold_id: S.hold?.hold_id });
    } catch (err) {
        toast(err.message, true);
    } finally {
        S.seatBusy = false;
        await refreshSeats();
    }
}

/* 5-minute hold countdown (seat map, checkout and walk-in payment) */
function tick() {
    clearInterval(S.timer);
    const box = $('#timerBox');
    if (!box) return;
    if (!S.hold) { box.innerHTML = ''; return; }
    const update = () => {
        const left = new Date(S.hold?.held_until).getTime() - Date.now();
        if (!S.hold || left <= 0) {
            clearInterval(S.timer);
            S.hold = null;
            toast(`Your ${CONFIG.seatHoldMinutes}-minute seat hold expired. Please choose your seats again.`, true);
            if (S.view === 'seats') refreshSeats(); else go('seats', { id: S.p.id });
            return;
        }
        const mm = String(Math.floor(left / 60000)).padStart(2, '0');
        const ss = String(Math.floor(left / 1000) % 60).padStart(2, '0');
        const el = $('#timerBox');
        if (el) el.innerHTML = `<span class="timer">◷ Seats held for ${mm}:${ss}</span>`;
    };
    update();
    S.timer = setInterval(update, 1000);
}

/* ---------- Checkout (FR-15, FR-16, FR-17 simulated payment) ---------- */
V.checkout = () => {
    if (!S.data.quote) {
        return empty('Your seat hold expired or no seats are selected.', `<br><button class="btn" onclick="go('seats',{id:${S.p.id}})">Choose seats</button>`);
    }
    const q = S.data.quote;
    const s = S.data.map.screening;
    return `
  <a class="back" onclick="go('seats',{id:${S.p.id}})">← Change seats</a>
  <div class="split">
    <div class="stack">
      <div class="card">
        <div class="seat-head"><div><div class="eyebrow">Step 2 of 3 · Review &amp; pay</div><h2>Checkout</h2></div><div id="timerBox"></div></div>
        <div class="mini">${poster(s)}<div><h3 style="margin:0">${esc(s.title)}</h3>
          <div class="meta">${fmtDateTime(s.start_time)} · ${esc(s.auditorium)}</div>
          <div class="seatlist">${q.seats.map((x) => `<span class="chip on" title="${x.seat_type}">${x.seat}</span>`).join('')}</div></div></div>
      </div>
      <div class="card">
        <h3>Promo code</h3>
        <div class="inline"><input id="promo" class="input" placeholder="Enter promo code" value="${esc(S.promo)}" aria-label="Promo code"><button class="btn purple" onclick="applyPromo(this)">Apply</button></div>
        <div id="promo-e" class="err mt-s">${esc(S.data.promoError || '')}</div>
        ${q.promo ? `<div class="okmsg mt-s">✓ ${esc(q.promo.code)} applied: ${q.promo.discount_pct}% off</div>` : ''}
        <div class="callout">${session.user.tier ? `<span class="badge info">◆ ${esc(session.user.tier)} member</span>&nbsp; ` : ''}Your membership discount (${q.membership_pct}%) is applied automatically. One promo code per booking.</div>
      </div>
      <div class="card">
        <h3>Payment</h3>
        <div class="opts"><label class="opt on"><input type="radio" checked> Simulated online payment</label></div>
        <p class="meta">This is a school project: payment is simulated and <b>no real money is charged</b>.</p>
      </div>
    </div>
    <aside class="card sticky">
      <h3>Order total</h3>
      ${q.seats.map((x) => `<div class="line"><span>Seat ${x.seat} (${x.seat_type})</span><span>${peso(x.price)}</span></div>`).join('')}
      <div class="line"><span>Membership (−${q.membership_pct}%)</span><span>−${peso(q.membership_discount)}</span></div>
      ${q.promo ? `<div class="line"><span>Promo ${esc(q.promo.code)} (−${q.promo.discount_pct}%)</span><span>−${peso(q.promo_discount)}</span></div>` : ''}
      <div class="line total"><span>Total</span><span>${peso(q.total)}</span></div>
      <button class="btn full" onclick="payNow(this)">Pay ${peso(q.total)}</button>
      <p class="fine">You can cancel up to ${CONFIG.cancelHours} hours before showtime for a refund.</p>
    </aside>
  </div>`;
};
V.checkout.access = 'customer';
V.checkout.load = async () => {
    await loadSeatMap();
    if (!S.hold) return;
    try {
        S.data.quote = (await API.post('/bookings/quote', { screening_id: S.p.id, hold_id: S.hold.hold_id, promo_code: S.promo || undefined })).data;
    } catch (err) {
        if (err.code !== 'PROMO_INVALID' && err.code !== 'PROMO_EXPIRED') throw err;
        S.data.promoError = err.message;          // show the error, price without the code
        S.promo = '';
        S.data.quote = (await API.post('/bookings/quote', { screening_id: S.p.id, hold_id: S.hold.hold_id })).data;
    }
};
V.checkout.after = () => tick();

function applyPromo() {
    const code = val('promo').toUpperCase();
    if (!code) { $('#promo-e').textContent = 'Enter a promo code first.'; $('#promo').classList.add('bad'); return; }
    S.promo = code;
    render();
}

async function payNow(btn) {
    await busy(btn, async () => {
        try {
            const booking = (await API.post('/bookings', { screening_id: S.p.id, hold_id: S.hold.hold_id, promo_code: S.promo || undefined })).data;
            const paid = (await API.post(`/bookings/${booking.booking_id}/pay`, { method: 'simulated' })).data;
            S.hold = null; S.promo = '';
            if (session.user.customer_id) session.user = (await API.get('/users/me')).data;   // new points
            go('ticket', { ref: paid.reference_code, fresh: true });
        } catch (err) {
            toast(err.message, true);
            if (err.code === 'HOLD_EXPIRED') go('seats', { id: S.p.id });
        }
    });
}

/* ---------- E-ticket (FR-18, FR-20) ---------- */
V.ticket = () => {
    const t = S.data.ticket;
    const backTo = isStaff() ? 'boxoffice' : 'account';
    return `
  ${S.p.fresh
        ? `<div class="success"><div class="check">✓</div><div class="eyebrow">Step 3 of 3 · Done</div>
       <h1 class="title">Booking confirmed</h1>
       <p class="meta">${t.customer_name && !isStaff() ? `Your e-ticket is being emailed to <b>${esc(session.user.email)}</b>. You can always open it from My Account.` : 'Print the ticket or let the customer scan the QR code.'}</p></div>`
        : `<a class="back" onclick="go('${backTo}')">← Back</a>`}
  <div class="ticket">
    <div class="l"><div class="eyebrow">Radianite e-ticket</div><h2>${esc(t.title)}</h2>
      <div class="tgrid">
        <div><span>Date</span>${fmtDate(t.start_time)}</div><div><span>Time</span>${fmtTime(t.start_time)}</div><div><span>Cinema</span>${esc(t.auditorium)}</div>
        <div><span>Seats</span>${t.seats.join(', ')}</div><div><span>Rating</span>${esc(t.age_rating)}</div><div><span>Paid</span>${peso(t.total_amount)}</div>
      </div></div>
    <div class="r"><img class="qr" src="${t.qr_image}" alt="QR code for ${esc(t.reference_code)}"><div class="ref">${esc(t.reference_code)}</div>
      <span class="fine" style="margin:0">${t.status === 'cancelled' ? '<span class="badge bad">Cancelled</span>' : 'Show this QR code at the entrance'}</span></div>
  </div>
  <div class="centerbtns">
    <button class="btn purple" onclick="window.print()">Print / save as PDF</button>
    ${S.p.fresh ? `<button class="btn ghost" onclick="go('${backTo}')">${isStaff() ? 'Back to Box Office' : 'Go to My Account'}</button>` : ''}
  </div>`;
};
V.ticket.access = 'login';
V.ticket.load = async () => {
    S.data.ticket = (await API.get(`/tickets/${encodeURIComponent(S.p.ref)}`)).data;
};

/* ---------- My Account (FR-33, FR-34, FR-35, FR-39) ---------- */
V.account = () => {
    const u = session.user;
    const pct = u.next_tier_points ? Math.min(100, u.points / u.next_tier_points * 100) : 100;
    return `
  <div class="acc">
    <aside class="card profile">
      <div class="avatar">${esc(initials(u.full_name))}</div>
      <h2>${esc(u.full_name)}</h2><div class="meta">${esc(u.email)}</div>
      <div class="tier"><span class="badge info">◆ ${esc(u.tier || 'Member')}</span><span class="meta">${u.discount_pct}% off tickets</span></div>
      <div class="line"><b>${u.points.toLocaleString()} points</b><span class="meta">${u.next_tier ? `${(u.next_tier_points - u.points).toLocaleString()} to ${esc(u.next_tier)}` : 'Top tier'}</span></div>
      <div class="prog"><i style="width:${pct}%"></i></div>
      <p class="fine">Earn 1 point for every ₱10 spent.</p>
    </aside>
    <section>
      ${tabs('accTab', [['bookings', 'Bookings'], ['feedback', 'Feedback'], ['profile', 'Profile']])}
      <div class="card mt">${accBody()}</div>
    </section>
  </div>`;
};
V.account.access = 'customer';
V.account.load = async () => {
    session.user = (await API.get('/users/me')).data;
    S.data.bookings = (await API.get('/bookings?limit=50')).data;
};

function accBody() {
    const bookings = S.data.bookings;
    if (S.accTab === 'bookings') {
        if (!bookings.length) return `<h3>Booking history</h3>` + empty('You have no bookings yet.', `<br><button class="btn" onclick="go('home')">Browse movies</button>`);
        return `<h3>Booking history</h3>` + bookings.map((b) => {
            const label = { confirmed: 'Confirmed', used: 'Used', cancelled: 'Cancelled' }[b.display_status] || b.display_status;
            const cls = { confirmed: 'ok', used: 'info', cancelled: 'bad' }[b.display_status] || 'info';
            const act = b.display_status === 'confirmed'
                ? `<button class="btn sm purple" onclick="go('ticket',{ref:'${b.reference_code}'})">View e-ticket</button>${b.can_cancel ? `<button class="btn sm ghost" onclick="cancelBooking(${b.booking_id})">Cancel</button>` : ''}`
                : b.can_review ? `<button class="btn sm ghost" onclick="S.accTab='feedback';S.reviewId=${b.booking_id};render()">Rate movie</button>`
                    : b.display_status === 'cancelled' ? '<span class="meta">Refunded</span>' : '';
            return `<div class="hist">${poster(b, 'thumb')}<div class="hinfo"><b>${esc(b.title)}</b>
        <div class="meta">${fmtDateTime(b.start_time)} · ${esc(b.auditorium)} · Seats ${b.seats.join(', ')} · ${peso(b.total_amount)}</div>
        <div class="fine" style="margin:2px 0 0">${b.reference_code}</div></div>
        <span class="badge ${cls}">${label}</span><div class="act">${act}</div></div>`;
        }).join('');
    }
    if (S.accTab === 'feedback') {
        const can = bookings.filter((b) => b.can_review);
        if (!can.length) return `<h3>Rate a movie you watched</h3>` + empty('You can leave feedback once your ticket has been scanned at the entrance. Nothing to rate right now.');
        return `
      <h3>Rate a movie you watched</h3>
      <div class="field mt"><label for="fm">Movie</label><select id="fm" class="input">${can.map((b) => `<option value="${b.booking_id}" ${S.reviewId === b.booking_id ? 'selected' : ''}>${esc(b.title)} · ${fmtDate(b.start_time)}</option>`).join('')}</select></div>
      <label>Your rating</label>
      ${starsHTML()}
      <div class="field"><label for="fc">Comment (optional)</label><textarea id="fc" class="input" rows="4" maxlength="1000" placeholder="What did you think?"></textarea></div>
      <span class="err" id="fs-e"></span>
      <button class="btn mt-s" onclick="sendFeedback(this)">Submit feedback</button>`;
    }
    const u = session.user;
    return `
    <h3>Profile</h3>
    <div class="grid2">${fld('pn', 'Full name', 'text', 'Your full name', u.full_name)}${fld('pp', 'Mobile number', 'tel', '09XX XXX XXXX', u.phone)}</div>
    ${fld('pe', 'Email', 'email', 'you@email.com', u.email)}
    <div class="grid2">${fld('po', 'Current password', 'password', 'Only to change password')}${fld('pw', 'New password', 'password', 'At least 8 characters')}</div>
    <button class="btn" onclick="saveProfile(this)">Save changes</button>`;
}
function starsHTML() {
    return `<div class="stars">${[1, 2, 3, 4, 5].map((n) => `<button class="${n <= S.stars ? 'on' : ''}" onclick="S.stars=${n};document.querySelector('.stars').outerHTML=starsHTML()" aria-label="${n} star">★</button>`).join('')}</div>`;
}

async function sendFeedback(btn) {
    if (!S.stars) { $('#fs-e').textContent = 'Please choose a star rating first.'; return; }
    await busy(btn, async () => {
        try {
            await API.post('/feedback', { booking_id: +val('fm'), rating: S.stars, comment: $('#fc').value });
            S.stars = 0; S.reviewId = null;
            toast('Thanks! Your feedback was submitted.');
            render();
        } catch (err) { showError(err, 'fs'); }
    });
}

async function saveProfile(btn) {
    const body = { full_name: val('pn'), phone: val('pp'), email: val('pe') };
    if (val('pw')) { body.new_password = val('pw'); body.current_password = val('po'); }
    await busy(btn, async () => {
        try {
            session.user = (await API.patch('/users/me', body)).data;
            toast('Profile saved.');
            render();
        } catch (err) {
            const field = { WRONG_PASSWORD: 'po', WEAK_PASSWORD: 'pw', EMAIL_TAKEN: 'pe', INVALID_EMAIL: 'pe' }[err.code];
            showError(err, field);
        }
    });
}

function cancelBooking(id) {
    const b = S.data.bookings.find((x) => x.booking_id === id);
    modal(`<h3>Cancel this booking?</h3>
    <p class="meta">${esc(b.title)} · ${fmtDateTime(b.start_time)} · Seats ${b.seats.join(', ')}</p>
    <div class="callout">Cancellations are allowed up to ${CONFIG.cancelHours} hours before showtime. Your seats will be released and a refund of <b>${peso(b.total_amount)}</b> will be recorded.</div>
    <div class="mbtns"><button class="btn ghost" onclick="closeModal()">Keep booking</button>
    <button class="btn" onclick="confirmCancel(this, ${id})">Yes, cancel</button></div>`);
}
async function confirmCancel(btn, id) {
    await busy(btn, async () => {
        try {
            await API.post(`/bookings/${id}/cancel`);
            closeModal();
            toast('Booking cancelled. Refund recorded.');
            render();
        } catch (err) { closeModal(); toast(err.message, true); }
    });
}

/* ---------- Login / Register (FR-31, FR-32) ---------- */
V.login = () => `
  <div class="auth">
    <div class="auth-art">
      <div class="brand">RADIANITE</div>
      <div><h2>Your seat is<br>waiting.</h2><p>Log in to book tickets, keep your e-tickets in one place and earn membership points.</p></div>
    </div>
    <div class="card auth-card">
      ${tabs('authTab', [['login', 'Log in'], ['register', 'Register']])}
      <form class="mt" onsubmit="return submitAuth(event)" novalidate>
        ${S.authTab === 'login'
        ? fld('ae', 'Email', 'email', 'you@email.com', '', 'autocomplete="email"') + fld('ap', 'Password', 'password', 'Your password', '', 'autocomplete="current-password"')
        : fld('an', 'Full name', 'text', 'Your full name') + fld('ae', 'Email', 'email', 'you@email.com', '', 'autocomplete="email"') + fld('ah', 'Mobile number', 'tel', '09XX XXX XXXX')
        + fld('ap', 'Password', 'password', 'At least 8 characters', '', 'autocomplete="new-password"') + fld('ac', 'Confirm password', 'password', 'Type it again', '', 'autocomplete="new-password"')}
        <button class="btn full" id="authBtn">${S.authTab === 'login' ? 'Log in' : 'Create account'}</button>
      </form>
      <p class="fine center">Staff and admins use the same login. What you can see depends on your role.</p>
    </div>
  </div>`;

async function submitAuth(e) {
    e.preventDefault();
    let ok = true;
    const err = (id, msg) => { $('#' + id).classList.toggle('bad', !!msg); $('#' + id + '-e').textContent = msg || ''; if (msg) ok = false; };
    if ($('#an')) err('an', val('an') ? '' : 'Please enter your full name.');
    err('ae', !val('ae') ? 'Please enter your email.' : /^\S+@\S+\.\S+$/.test(val('ae')) ? '' : 'That email address doesn\'t look right.');
    if ($('#ah')) err('ah', val('ah') ? '' : 'Please enter your mobile number.');
    err('ap', !val('ap') ? 'Please enter your password.' : ($('#ac') && val('ap').length < 8) ? 'Use at least 8 characters.' : '');
    if ($('#ac')) err('ac', val('ac') && val('ac') === val('ap') ? '' : 'Passwords don\'t match.');
    if (!ok) return false;

    await busy($('#authBtn'), async () => {
        try {
            const res = S.authTab === 'login'
                ? await API.post('/auth/login', { email: val('ae'), password: val('ap') })
                : await API.post('/auth/register', { full_name: val('an'), email: val('ae'), phone: val('ah'), password: val('ap') });
            saveSession(res.data.token, res.data.user);
            toast(S.authTab === 'login' ? `Welcome back, ${res.data.user.full_name.split(' ')[0]}!` : 'Account created. Welcome to Radianite!');
            const { next, nextParams } = S.p;
            if (next && V[next] && !(next === 'seats' && role() === 'admin')) go(next, nextParams || {}); else goHome();
        } catch (ex) {
            const field = { INVALID_CREDENTIALS: 'ap', ACCOUNT_DISABLED: 'ae', EMAIL_TAKEN: 'ae', INVALID_EMAIL: 'ae', WEAK_PASSWORD: 'ap' }[ex.code];
            showError(ex, field);
        }
    });
    return false;
}
