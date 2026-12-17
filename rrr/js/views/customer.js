/* =========================================================
   OWNER: Developer 2 · Paul Justin Santa Rosa (Front-end)
   customer.js: customer screens
   Home / Now Showing, movie details, seat selection
   (also used by staff for walk-ins), checkout, e-ticket,
   My Account, login / register.
   ========================================================= */

/* ---------- Home / Now Showing ---------- */
V.home = () => {
  const f = MOVIES.find(m => m.status === 'now') || MOVIES[0];
  return `
  <section class="hero">
    <div>
      <div class="eyebrow">Now showing · Radianite Cinemas</div>
      <h1 class="big">Experience cinema<br>in a <span class="grad">new light.</span></h1>
      <p class="lead">Browse showtimes, pick your exact seat on a live seat map, and get your e-ticket in seconds.</p>
      <div class="btnrow">
        <button class="btn" onclick="go('details',{id:${f.id}})">Book ${f.title}</button>
        <button class="btn ghost" onclick="document.getElementById('browse').scrollIntoView()">Browse all movies</button>
      </div>
      <div class="stats">
        <div><b>${MOVIES.filter(m => m.status === 'now').length}</b><span>Now showing</span></div>
        <div><b>${CONFIG.seatHoldMinutes} min</b><span>Seat hold while you pay</span></div>
      </div>
    </div>
    <div class="hero-art">${poster(f,'big')}${f.times ? `<div class="hero-tag">Next show<b>${f.times[0]} · ${f.aud}</b></div>` : ''}</div>
  </section>
  <section id="browse">
    <div class="toolbar">
      ${tabs('tab', [['now','Now Showing'],['soon','Upcoming']])}
      <div class="filters">
        <input class="input search" placeholder="Search movie title…" value="${S.q}" oninput="S.q=this.value;refreshGrid()" aria-label="Search movies">
        <select class="input" onchange="S.genre=this.value;refreshGrid()" aria-label="Filter by genre">${GENRES.map(g => `<option ${g===S.genre?'selected':''}>${g}</option>`).join('')}</select>
      </div>
    </div>
    ${S.tab === 'now' ? daysHTML() : ''}
    <div class="mgrid" id="grid">${gridHTML()}</div>
  </section>`;
};
function daysHTML() {
  return `<div class="days">${DAYS.map((d, i) => `<button class="day ${S.day===i?'on':''}" onclick="S.day=${i};render()">${i===0?'Today':d.toLocaleDateString('en-US',{weekday:'short'})}<b>${d.getDate()}</b></button>`).join('')}</div>`;
}
function gridHTML() {
  const list = MOVIES.filter(m => m.status === S.tab && (S.genre === 'All genres' || m.genre.includes(S.genre)) && m.title.toLowerCase().includes(S.q.toLowerCase()));
  if (!list.length) return empty('No movies match your search. Try another title or genre.');
  return list.map(m => `
    <div class="mcard">
      <div onclick="go('details',{id:${m.id}})">${poster(m)}</div>
      <h3 onclick="go('details',{id:${m.id}})">${m.title}</h3>
      <div class="meta">${m.genre.join(' · ')} · ${fmtMins(m.mins)}</div>
      <div class="times">${m.status === 'now'
        ? m.times.map(t => `<button class="time" onclick="pickTime(${m.id},'${t}')">${t}</button>`).join('')
        : `<span class="badge warn">Opens ${m.release}</span>`}</div>
    </div>`).join('');
}
function refreshGrid() { $('#grid').innerHTML = gridHTML(); }
function pickTime(id, t) { S.booking = {id, time: t, day: S.day}; S.sel = []; S.holdUntil = null; S.promo = null; go('seats'); }

/* ---------- Movie details ---------- */
V.details = () => {
  const m = byId(S.p.id) || MOVIES[0];
  return `
  <a class="back" onclick="go('home')">← Back to movies</a>
  <div class="detail">
    <div>${poster(m,'big')}</div>
    <div>
      <div class="eyebrow">${m.status === 'now' ? 'Now showing' : 'Opens ' + m.release}</div>
      <h1 class="title">${m.title}</h1>
      <div class="pills">
        <span class="badge info">${m.rate}</span><span class="badge info">${fmtMins(m.mins)}</span>
        ${m.genre.map(g => `<span class="badge info">${g}</span>`).join('')}
        ${m.score ? `<span class="badge warn">★ ${m.score} / 10</span>` : ''}
      </div>
      <p class="syn">${m.syn}</p>
      ${m.status === 'now' ? `
      <div class="card">
        <h3>Showtimes</h3>
        ${daysHTML()}
        <div class="meta">${m.aud} · Standard ${peso(CONFIG.prices.standard)} · Premium ${peso(CONFIG.prices.premium)}</div>
        <div class="times lg">${m.times.map(t => `<button class="time" onclick="pickTime(${m.id},'${t}')">${t}</button>`).join('')}</div>
      </div>` : `
      <div class="card"><h3>Tickets open soon</h3><p class="meta">Booking for ${m.title} opens one week before release.</p>
        <button class="btn ghost sm mt-s" onclick="toast('We will remind you when booking opens.')">Remind me</button></div>`}
      <p class="tmdb">Movie details provided by TMDB.</p>
    </div>
  </div>`;
};

/* ---------- Seat selection (customers and staff walk-ins) ---------- */
V.seats = () => {
  S.booking = S.booking || {id: MOVIES[0].id, time: MOVIES[0].times[0], day: 0};
  const b = S.booking, m = byId(b.id);
  return `
  <a class="back" onclick="go('${S.role === 'staff' ? 'boxoffice' : `details',{id:${m.id}}`}')">← ${S.role === 'staff' ? 'Box Office' : m.title}</a>
  <div class="split">
    <div class="card">
      <div class="seat-head">
        <div><div class="eyebrow">Step 1 of 3 · Choose seats</div><h2>${m.title}</h2>
          <div class="meta">${dayLabel(b.day)} · ${b.time} · ${m.aud}</div></div>
        <div id="timerBox"></div>
      </div>
      <div class="seatwrap"><div class="seatmap" id="seatmap">${seatRows()}</div></div>
      <div class="legend">
        <span><i class="seat"></i>Available</span>
        <span><i class="seat sel">✓</i>Selected</span>
        <span><i class="seat held">◷</i>Held by others</span>
        <span><i class="seat booked">✕</i>Booked</span>
        <span><i class="seat prem"></i>Premium (rows ${CONFIG.premiumRows.split('').join('–')})</span>
      </div>
      <p class="fine hint">The seat map refreshes every 5 seconds · up to ${CONFIG.maxSeats} seats per booking</p>
    </div>
    <aside class="card sticky" id="summary">${seatSummary()}</aside>
  </div>`;
};
function seatRows() {
  const {booked, held} = SEAT_STATUS;
  return `<div class="screen">SCREEN</div>` + CONFIG.rows.split('').map(r => `<div class="srow"><span class="rlab">${r}</span>${
    Array.from({length: CONFIG.seatsPerRow}, (_, i) => {
      const id = r + (i + 1);
      const st = booked.includes(id) ? 'booked' : held.includes(id) ? 'held' : S.sel.includes(id) ? 'sel' : '';
      const icon = {booked:'✕', held:'◷', sel:'✓'}[st] || (i + 1);
      const label = {booked:'booked', held:'held by another customer', sel:'selected'}[st] || 'available';
      return `${i === CONFIG.aisleAfter ? '<span class="aisle"></span>' : ''}<button class="seat ${CONFIG.premiumRows.includes(r)?'prem':''} ${st}" aria-label="Seat ${id}, ${label}" onclick="toggleSeat('${id}')">${icon}</button>`;
    }).join('')}<span class="rlab">${r}</span></div>`).join('');
}
function seatSummary() {
  const s = S.sel, {standard, premium} = CONFIG.prices;
  const std = s.filter(x => price(x) === standard), pre = s.filter(x => price(x) === premium);
  const next = S.role === 'staff' ? 'walkpay' : 'checkout';
  return `<h3>Booking summary</h3>
    ${s.length ? `<div class="seatlist">${s.map(id => `<span class="chip on">${id}</span>`).join('')}</div>`
               : `<p class="meta">No seats selected yet. Tap a seat on the map.</p>`}
    <div class="line"><span>Standard × ${std.length}</span><span>${peso(std.length * standard)}</span></div>
    <div class="line"><span>Premium × ${pre.length}</span><span>${peso(pre.length * premium)}</span></div>
    <div class="line total"><span>Subtotal</span><span>${peso(totals().sub)}</span></div>
    <button class="btn full" ${s.length ? '' : 'disabled'} onclick="go('${next}')">${S.role === 'staff' ? 'Continue to cash payment →' : 'Continue to checkout →'}</button>`;
}
function toggleSeat(id) {
  const {booked, held} = SEAT_STATUS;
  if (booked.includes(id) || held.includes(id)) return toast(`Seat ${id} was just taken. Please pick another.`, true);
  if (S.sel.includes(id)) S.sel = S.sel.filter(x => x !== id);
  else if (S.sel.length >= CONFIG.maxSeats) return toast(`You can book up to ${CONFIG.maxSeats} seats at a time.`, true);
  else S.sel.push(id);
  S.sel.sort((a, b) => a[0].localeCompare(b[0]) || a.slice(1) - b.slice(1));
  if (S.sel.length && !S.holdUntil) S.holdUntil = Date.now() + CONFIG.seatHoldMinutes * 60000;
  if (!S.sel.length) S.holdUntil = null;
  $('#seatmap').innerHTML = seatRows(); $('#summary').innerHTML = seatSummary(); tick();
}
/* 5-minute hold countdown (shown on seats, checkout and walk-in payment) */
function tick() {
  clearInterval(S.timer);
  const box = $('#timerBox'); if (!box) return;
  if (!S.holdUntil) { box.innerHTML = ''; return; }
  const upd = () => {
    const left = S.holdUntil - Date.now();
    if (left <= 0) {
      clearInterval(S.timer); S.sel = []; S.holdUntil = null;
      toast(`Your ${CONFIG.seatHoldMinutes}-minute seat hold expired. Please choose your seats again.`, true); go('seats'); return;
    }
    const mm = String(Math.floor(left / 60000)).padStart(2, '0'), ss = String(Math.floor(left / 1000) % 60).padStart(2, '0');
    const el = $('#timerBox'); if (el) el.innerHTML = `<span class="timer">◷ Seats held for ${mm}:${ss}</span>`;
  };
  upd(); S.timer = setInterval(upd, 1000);
}

/* ---------- Checkout ---------- */
V.checkout = () => {
  if (!S.booking || !S.sel.length) return empty('No seats selected yet.', `<br><button class="btn" onclick="go('home')">Browse movies</button>`);
  const b = S.booking, m = byId(b.id), t = totals();
  return `
  <a class="back" onclick="go('seats')">← Change seats</a>
  <div class="split">
    <div class="stack">
      <div class="card">
        <div class="seat-head"><div><div class="eyebrow">Step 2 of 3 · Review &amp; pay</div><h2>Checkout</h2></div><div id="timerBox"></div></div>
        <div class="mini">${poster(m)}<div><h3 style="margin:0">${m.title}</h3>
          <div class="meta">${dayLabel(b.day)} · ${b.time} · ${m.aud}</div>
          <div class="seatlist">${S.sel.map(id => `<span class="chip on">${id}</span>`).join('')}</div></div></div>
      </div>
      <div class="card">
        <h3>Promo code</h3>
        <div class="inline"><input id="promo" class="input" placeholder="Enter promo code" value="${S.promo ? S.promo.code : ''}" aria-label="Promo code"><button class="btn purple" onclick="applyPromo()">Apply</button></div>
        <div id="promoMsg" class="mt-s">${S.promo ? `<span class="okmsg">✓ ${S.promo.code} applied: ${S.promo.pct}% off</span>` : ''}</div>
        <div class="callout">${USER.tier ? `<span class="badge info">◆ ${USER.tier} member</span>&nbsp; ` : ''}Your membership discount is applied automatically. One promo code per booking.</div>
      </div>
      <div class="card">
        <h3>Payment method</h3>
        <div class="opts">${['Card','GCash','Maya'].map((o, i) => `<label class="opt ${i?'':'on'}" onclick="selOpt(this)"><input type="radio" name="pm" ${i?'':'checked'}> ${o}</label>`).join('')}</div>
        <p class="meta">You'll continue to PayMongo's secure checkout. <span class="badge warn">Test mode</span> no real money is charged.</p>
      </div>
    </div>
    <aside class="card sticky">
      <h3>Order total</h3>
      <div class="line"><span>Tickets (${S.sel.length})</span><span>${peso(t.sub)}</span></div>
      <div class="line"><span>Membership (−${USER.discountPct}%)</span><span>−${peso(t.mem)}</span></div>
      ${S.promo ? `<div class="line"><span>Promo ${S.promo.code} (−${S.promo.pct}%)</span><span>−${peso(t.pro)}</span></div>` : ''}
      <div class="line total"><span>Total</span><span>${peso(t.total)}</span></div>
      <button class="btn full" onclick="pay()">Pay ${peso(t.total)} with PayMongo</button>
      <p class="fine">You can cancel up to ${CONFIG.cancelHours} hours before showtime for a refund.</p>
    </aside>
  </div>`;
};
function applyPromo() {
  const el = $('#promo'), v = el.value.trim().toUpperCase(), msg = $('#promoMsg');
  el.classList.remove('bad');
  if (!v) { el.classList.add('bad'); msg.innerHTML = `<span class="err">Enter a promo code first.</span>`; return; }
  const p = PROMOS.find(x => x.code === v && x.active);   // later: check with the API
  if (p) { S.promo = p; render(); toast('Promo code applied.'); return; }
  el.classList.add('bad'); msg.innerHTML = `<span class="err">“${v}” is not a valid or active promo code.</span>`;
}
function pay() {   // later: POST /api/v1/bookings, then open the PayMongo checkout link
  modal(`<div class="center"><div class="spinner"></div><h3>Connecting to PayMongo…</h3><p class="meta">Test mode</p></div>`);
  setTimeout(() => {
    closeModal(); clearInterval(S.timer); S.holdUntil = null;
    S.ref = 'RAD-' + Math.random().toString(36).slice(2, 8).toUpperCase(); go('ticket');
  }, 1400);
}

/* ---------- E-ticket ---------- */
V.ticket = () => {
  if (!S.booking || !S.sel.length) return empty('No e-ticket to show yet.', `<br><button class="btn" onclick="go('home')">Browse movies</button>`);
  const b = S.booking, m = byId(b.id), paid = S.p.paid ?? totals().total;
  return `
  ${S.p.view
    ? `<a class="back" onclick="go('${S.role === 'staff' ? 'boxoffice' : 'account'}')">← Back</a>`
    : `<div class="success"><div class="check">✓</div><div class="eyebrow">Step 3 of 3 · Done</div>
       <h1 class="title">Booking confirmed</h1><p class="meta">Your e-ticket was sent to <b>${USER.email || 'your email'}</b>.</p></div>`}
  <div class="ticket">
    <div class="l"><div class="eyebrow">Radianite e-ticket</div><h2>${m.title}</h2>
      <div class="tgrid">
        <div><span>Date</span>${dayLabel(b.day)}</div><div><span>Time</span>${b.time}</div><div><span>Cinema</span>${m.aud}</div>
        <div><span>Seats</span>${S.sel.join(', ')}</div><div><span>Rating</span>${m.rate}</div><div><span>Paid</span>${peso(paid)}</div>
      </div></div>
    <div class="r">${qr(S.ref)}<div class="ref">${S.ref}</div><span class="fine" style="margin:0">Show this QR code at the entrance</span></div>
  </div>
  <div class="centerbtns">
    <button class="btn purple" onclick="toast('Download will be available once the API is connected.')">Download e-ticket</button>
    ${S.p.view || S.role === 'staff' ? '' : `<button class="btn ghost" onclick="go('account')">Go to My Account</button>`}
  </div>`;
};

/* ---------- My Account ---------- */
V.account = () => {
  const toNext = Math.max(0, USER.nextTierPoints - USER.points);
  const pct = USER.nextTierPoints ? Math.min(100, USER.points / USER.nextTierPoints * 100) : 0;
  return `
  <div class="acc">
    <aside class="card profile">
      <div class="avatar">${initials(USER.name) || '?'}</div>
      <h2>${USER.name || 'Guest'}</h2><div class="meta">${USER.email || 'Not signed in'}</div>
      <div class="tier"><span class="badge info">◆ ${USER.tier || 'No tier yet'}</span><span class="meta">${USER.discountPct}% off tickets</span></div>
      <div class="line"><b>${USER.points.toLocaleString()} points</b><span class="meta">${toNext ? toNext.toLocaleString() + ' to next tier' : ''}</span></div>
      <div class="prog"><i style="width:${pct}%"></i></div>
      ${TIERS.length ? `<div class="tiers">${TIERS.map(t => `<span class="${t.name===USER.tier?'on':''}">${t.name}</span>`).join('')}</div>` : ''}
      <p class="fine">Earn points on every booking.</p>
    </aside>
    <section>
      ${tabs('accTab', [['bookings','Bookings'],['feedback','Feedback'],['profile','Profile']])}
      <div class="card mt">${accBody()}</div>
    </section>
  </div>`;
};
function accBody() {
  if (S.accTab === 'bookings') {
    if (!BOOKINGS.length) return `<h3>Booking history</h3>` + empty('You have no bookings yet.', `<br><button class="btn" onclick="go('home')">Browse movies</button>`);
    return `<h3>Booking history</h3>` + BOOKINGS.map((h, i) => {
      const m = byId(h.movieId), cls = {Confirmed:'ok', Used:'info', Cancelled:'bad'}[h.status];
      const act = h.status === 'Confirmed'
        ? `<button class="btn sm purple" onclick="viewTicket(${i})">View e-ticket</button><button class="btn sm ghost" onclick="cancelBooking(${i})">Cancel</button>`
        : h.status === 'Used' ? `<button class="btn sm ghost" onclick="S.accTab='feedback';render()">Rate movie</button>`
        : `<span class="meta">Refund requested</span>`;
      return `<div class="hist">${poster(m,'thumb')}<div class="hinfo"><b>${m.title}</b>
        <div class="meta">${h.date} · ${h.time} · Seats ${h.seats.join(', ')} · ${peso(h.amount)}</div>
        <div class="fine" style="margin:2px 0 0">${h.ref}</div></div>
        <span class="badge ${cls}">${h.status}</span><div class="act">${act}</div></div>`;
    }).join('');
  }
  if (S.accTab === 'feedback') {
    const watched = BOOKINGS.filter(b => b.status === 'Used');
    if (!watched.length) return `<h3>Rate a movie you watched</h3>` + empty('You can leave feedback once your ticket has been scanned at the entrance. No attended movies yet.');
    return `
      <h3>Rate a movie you watched</h3>
      <div class="field mt"><label for="fm">Movie</label><select id="fm" class="input">${watched.map(b => `<option>${byId(b.movieId).title} · ${b.date}</option>`).join('')}</select></div>
      <label>Your rating</label>
      <div class="stars">${[1,2,3,4,5].map(n => `<button class="${n<=S.stars?'on':''}" onclick="S.stars=${n};render()" aria-label="${n} star">★</button>`).join('')}</div>
      <div class="field"><label for="fc">Comment (optional)</label><textarea id="fc" class="input" rows="4" placeholder="What did you think?"></textarea></div>
      <span class="err" id="fs-e"></span>
      <button class="btn mt-s" onclick="if(!S.stars){document.getElementById('fs-e').textContent='Please choose a star rating first.';return}S.stars=0;render();toast('Thanks! Your feedback was submitted.')">Submit feedback</button>`;
  }
  return `
    <h3>Profile</h3>
    <div class="grid2">${fld('pn','Full name','text','Your full name',USER.name)}${fld('pp','Mobile number','tel','09XX XXX XXXX',USER.phone)}</div>
    ${fld('pe','Email','email','you@email.com',USER.email)}
    <div class="grid2">${fld('po','Current password','password','Current password')}${fld('pw','New password','password','At least 8 characters')}</div>
    <button class="btn" onclick="toast('Profile saved.')">Save changes</button>`;
}
function viewTicket(i) {
  const h = BOOKINGS[i]; S.booking = {id: h.movieId, time: h.time, day: 0}; S.sel = [...h.seats]; S.ref = h.ref;
  go('ticket', {view: true, paid: h.amount});
}
function cancelBooking(i) {
  const h = BOOKINGS[i], m = byId(h.movieId);
  modal(`<h3>Cancel this booking?</h3>
    <p class="meta">${m.title} · ${h.date} ${h.time} · Seats ${h.seats.join(', ')}</p>
    <div class="callout">Cancellations are allowed up to ${CONFIG.cancelHours} hours before showtime. Your seats will be released and a refund of <b>${peso(h.amount)}</b> will be requested.</div>
    <div class="mbtns"><button class="btn ghost" onclick="closeModal()">Keep booking</button>
    <button class="btn" onclick="BOOKINGS[${i}].status='Cancelled';closeModal();render();toast('Booking cancelled. Refund requested.')">Yes, cancel</button></div>`);
}

/* ---------- Login / Register ---------- */
V.login = () => `
  <div class="auth">
    <div class="auth-art">
      <div class="brand">RADIANITE</div>
      <div><h2>Your seat is<br>waiting.</h2><p>Log in to book tickets, keep your e-tickets in one place and earn membership points.</p></div>
    </div>
    <div class="card auth-card">
      ${tabs('authTab', [['login','Log in'],['register','Register']])}
      <form class="mt" onsubmit="return submitAuth(event)" novalidate>
        ${S.authTab === 'login'
          ? fld('ae','Email','email','you@email.com') + fld('ap','Password','password','Your password')
          : fld('an','Full name','text','Your full name') + fld('ae','Email','email','you@email.com') + fld('ah','Mobile number','tel','09XX XXX XXXX')
            + fld('ap','Password','password','At least 8 characters') + fld('ac','Confirm password','password','Type it again')}
        <button class="btn full">${S.authTab === 'login' ? 'Log in' : 'Create account'}</button>
      </form>
      <p class="fine center">Staff and admins use the same login. What you can see depends on your role.</p>
    </div>
  </div>`;
function submitAuth(e) {   // later: POST /api/v1/auth/login or /auth/register
  e.preventDefault(); let ok = true;
  const err = (id, msg) => { $('#' + id).classList.toggle('bad', !!msg); $('#' + id + '-e').textContent = msg || ''; if (msg) ok = false; };
  const val = id => ($('#' + id)?.value || '').trim();
  if ($('#an')) err('an', val('an') ? '' : 'Please enter your full name.');
  err('ae', !val('ae') ? 'Please enter your email.' : /^\S+@\S+\.\S+$/.test(val('ae')) ? '' : 'That email address doesn\'t look right.');
  if ($('#ah')) err('ah', val('ah') ? '' : 'Please enter your mobile number.');
  err('ap', !val('ap') ? 'Please enter your password.' : ($('#ac') && val('ap').length < 8) ? 'Use at least 8 characters.' : '');
  if ($('#ac')) err('ac', val('ac') && val('ac') === val('ap') ? '' : 'Passwords don\'t match.');
  if (ok) { S.logged = true; toast(S.authTab === 'login' ? 'Welcome back!' : 'Account created. Welcome to Radianite!'); go('home'); }
  return false;
}
