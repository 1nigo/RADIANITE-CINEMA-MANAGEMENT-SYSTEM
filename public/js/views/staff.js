/* =========================================================
   OWNER: Developer 1 · Jhon Matthew Bitangcor (Back-end / API)
   staff.js: counter screens for staff
   Box office (ticket check, walk-in booking, customer lookup),
   walk-in cash payment, F&B point of sale.
   ========================================================= */

/* ---------- Box office ---------- */
V.boxoffice = () => {
    const upcoming = S.data.screenings.filter((s) => new Date(s.start_time) > new Date());
    return `
  <div class="page-head"><div><div class="eyebrow">Counter · Box office</div><h1 class="title">Box Office</h1></div>
    <div class="meta">${new Date().toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', timeZone: CONFIG.timeZone })} · ${esc(session.user.full_name)}</div></div>
  <div class="bo">
    <div class="card glow">
      <h3>Validate ticket</h3><p class="meta">Scan the QR code or type the booking reference. A USB scanner types into the box for you.</p>
      <div class="inline mt-s"><input id="vref" class="input mono" placeholder="RAD-XXXXXX" aria-label="Booking reference" onkeydown="if(event.key==='Enter')validateTicket()" autofocus><button class="btn purple" onclick="validateTicket(this)">Check</button></div>
      <button class="btn ghost full mt-s" onclick="scanWithCamera()">◎ Scan QR with camera</button>
      <div id="vres"><div class="result">Waiting for a ticket…</div></div>
    </div>
    <div class="card">
      <h3>Walk-in booking</h3>
      ${upcoming.length ? `
      <div class="field"><label for="ws">Screening (today)</label><select id="ws" class="input">${upcoming.map((s) => `<option value="${s.screening_id}">${fmtTime(s.start_time)} · ${esc(s.title)} · ${esc(s.auditorium)} (${s.capacity - s.booked} free)</option>`).join('')}</select></div>
      <div class="field"><label>Payment</label><div class="opts"><label class="opt on"><input type="radio" checked> Cash</label></div></div>
      <button class="btn full" onclick="go('seats',{id:+document.getElementById('ws').value})">Open seat map →</button>`
        : empty('No more screenings today.')}
    </div>
    <div class="card">
      <h3>Customer lookup</h3><p class="meta">Check membership tier and booking history.</p>
      <div class="inline mt-s"><input id="cl" class="input" placeholder="Email or mobile number" aria-label="Customer email or phone" onkeydown="if(event.key==='Enter')lookupCustomer()"><button class="btn purple" onclick="lookupCustomer(this)">Search</button></div>
      <div id="clres"></div>
    </div>
  </div>
  <div class="card mt"><h3>Today's screenings</h3>${screeningTable(S.data.screenings)}</div>`;
};
V.boxoffice.access = 'staff';
V.boxoffice.load = async () => {
    S.data.screenings = (await API.get(`/screenings?date=${DAYS[0]}&limit=100`)).data;
};

// Entrance check (FR-23, SRS Figure 8)
async function validateTicket(btn) {
    const ref = val('vref').toUpperCase();
    const box = $('#vres');
    if (!ref) return toast('Type or scan a booking reference first.', true);
    await busy(btn, async () => {
        try {
            const t = (await API.post(`/tickets/${encodeURIComponent(ref)}/validate`)).data;
            box.innerHTML = `<div class="result ok"><b>✓ VALID</b>${esc(t.title)} · ${fmtTime(t.start_time)} · ${esc(t.auditorium)}<br>Seats ${t.seats.join(', ')}${t.customer_name ? ` · ${esc(t.customer_name)}` : ''}</div>`;
        } catch (err) {
            if (err.code === 'TICKET_ALREADY_USED') {
                const at = err.details?.[0]?.used_at;
                box.innerHTML = `<div class="result warn"><b>! ALREADY USED</b>${at ? `First scanned at ${fmtTime(at)}` : esc(err.message)}</div>`;
            } else if ([404, 422].includes(err.status)) {
                box.innerHTML = `<div class="result bad"><b>✕ INVALID</b>${esc(err.message)}</div>`;
            } else {
                toast(err.message, true);
            }
        }
        $('#vref').value = '';
        $('#vref').focus();
    });
}

// Camera scanning uses the browser's built-in QR reader where available (Chrome, Edge, Android).
async function scanWithCamera() {
    if (!('BarcodeDetector' in window) || !navigator.mediaDevices) {
        return toast('This browser can\'t scan with the camera. Type the reference or use a USB scanner.', true);
    }
    let stream;
    try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    } catch {
        return toast('Camera permission was denied.', true);
    }
    modal(`<h3>Scan ticket QR</h3><video id="cam" autoplay playsinline style="width:100%;border-radius:12px;background:#000"></video>
      <div class="mbtns"><button class="btn ghost" onclick="closeModal()">Close</button></div>`);
    const video = $('#cam');
    video.srcObject = stream;
    const detector = new BarcodeDetector({ formats: ['qr_code'] });
    const stop = () => { clearInterval(loop); stream.getTracks().forEach((t) => t.stop()); };
    const loop = setInterval(async () => {
        if (!$('#modal').classList.contains('open')) return stop();
        const codes = await detector.detect(video).catch(() => []);
        if (codes[0]) { stop(); closeModal(); $('#vref').value = codes[0].rawValue; validateTicket(); }
    }, 400);
}

// Customer lookup (FR-37)
async function lookupCustomer(btn) {
    const q = val('cl');
    if (q.length < 3) return toast('Type at least 3 characters of an email or mobile number.', true);
    await busy(btn, async () => {
        try {
            const list = (await API.get(`/customers?q=${encodeURIComponent(q)}&limit=5`)).data;
            $('#clres').innerHTML = list.length ? list.map((c) => `
        <div class="cust"><div class="avatar">${esc(initials(c.full_name))}</div><div style="flex:1;min-width:0"><b>${esc(c.full_name)}</b>
          <div class="meta">${esc(c.email)} · ${esc(c.phone)} · ${c.points.toLocaleString()} pts</div></div><span class="badge info">${esc(c.tier || 'Member')}</span></div>
        ${c.recent_bookings.length ? c.recent_bookings.map((b) => `<div class="fine">${esc(b.reference_code)} · ${esc(b.title)} · ${fmtDateTime(b.start_time)} · ${b.status}</div>`).join('') : '<div class="fine">No bookings yet.</div>'}`).join('')
                : `<p class="meta mt-s">No customer found for “${esc(q)}”.</p>`;
        } catch (err) { toast(err.message, true); }
    });
}

/* ---------- Walk-in cash payment (FR-22) ---------- */
V.walkpay = () => {
    if (!S.data.quote) {
        return empty('The seat hold expired or no seats are selected.', `<br><button class="btn" onclick="go('seats',{id:${S.p.id}})">Choose seats</button>`);
    }
    const q = S.data.quote;
    const s = S.data.map.screening;
    return `
  <a class="back" onclick="go('seats',{id:${S.p.id}})">← Change seats</a>
  <div class="split">
    <div class="card">
      <div class="seat-head"><div><div class="eyebrow">Walk-in · Cash</div><h2>${esc(s.title)}</h2><div class="meta">${fmtDateTime(s.start_time)} · ${esc(s.auditorium)}</div></div><div id="timerBox"></div></div>
      <div class="seatlist">${q.seats.map((x) => `<span class="chip on">${x.seat}</span>`).join('')}</div>
      <div class="field mt"><label for="wc">Member email (optional, applies their discount and points)</label>
        <div class="inline"><input id="wc" class="input" type="email" placeholder="customer@email.com" value="${esc(S.walkEmail || '')}"><button class="btn ghost" onclick="S.walkEmail=val('wc');render()">Apply</button></div>
        <span class="err" id="wc-e">${esc(S.data.memberError || '')}</span></div>
      <div class="field"><label for="cash">Cash received</label><input id="cash" class="input mono" type="number" min="0" step="0.01" placeholder="0.00" oninput="document.getElementById('chg').textContent=peso(Math.max(0,(+this.value||0)-${q.total}))"></div>
    </div>
    <aside class="card sticky">
      <h3>Amount due</h3>
      ${q.seats.map((x) => `<div class="line"><span>Seat ${x.seat} (${x.seat_type})</span><span>${peso(x.price)}</span></div>`).join('')}
      ${q.membership_discount ? `<div class="line"><span>Membership (−${q.membership_pct}%)</span><span>−${peso(q.membership_discount)}</span></div>` : ''}
      <div class="line total"><span>Total</span><span>${peso(q.total)}</span></div>
      <div class="line"><span>Change</span><b id="chg" class="mono">${peso(0)}</b></div>
      <button class="btn full mt-s" onclick="confirmWalkIn(this, ${q.total})">Confirm &amp; print ticket</button>
    </aside>
  </div>`;
};
V.walkpay.access = 'staff';
V.walkpay.load = async () => {
    await loadSeatMap();
    if (!S.hold) return;
    const body = { screening_id: S.p.id, hold_id: S.hold.hold_id, customer_email: S.walkEmail || undefined };
    try {
        S.data.quote = (await API.post('/bookings/quote', body)).data;
    } catch (err) {
        if (err.code !== 'CUSTOMER_NOT_FOUND') throw err;
        S.data.memberError = err.message;
        S.walkEmail = '';
        S.data.quote = (await API.post('/bookings/quote', { ...body, customer_email: undefined })).data;
    }
};
V.walkpay.after = () => tick();

async function confirmWalkIn(btn, total) {
    const cash = Number(val('cash'));
    if (!(cash >= total)) return toast('Cash received is less than the total.', true);
    await busy(btn, async () => {
        try {
            const b = (await API.post('/bookings', { screening_id: S.p.id, hold_id: S.hold.hold_id, customer_email: S.walkEmail || undefined })).data;
            const paid = (await API.post(`/bookings/${b.booking_id}/pay`, { method: 'cash', cash_received: cash })).data;
            S.hold = null; S.walkEmail = '';
            toast(`Paid. Change: ${peso(paid.change)}`);
            go('ticket', { ref: paid.reference_code, fresh: true });
        } catch (err) {
            toast(err.message, true);
            if (err.code === 'HOLD_EXPIRED') go('seats', { id: S.p.id });
        }
    });
}

/* ---------- F&B point of sale (FR-25, FR-26) ---------- */
V.pos = () => {
    const items = S.data.items.filter((i) => S.posCat === 'All' || i.category === S.posCat);
    return `
  <div class="page-head"><div><div class="eyebrow">Counter · Concessions</div><h1 class="title">F&amp;B Point of Sale</h1></div>
    <div class="meta">Low-stock items are marked in orange</div></div>
  <div class="pos">
    <div>
      ${tabs('posCat', [['All', 'All'], ['Popcorn', 'Popcorn'], ['Drinks', 'Drinks'], ['Snacks', 'Snacks'], ['Combos', 'Combos']])}
      <div class="items">${items.length ? items.map((i) => `
        <button class="item" ${i.stock_qty ? '' : 'disabled'} onclick="addItem(${i.item_id})">
          <span class="ic">${esc(i.icon)}</span><b>${esc(i.name)}</b><span class="pr">${peso(i.price)}</span>
          ${!i.stock_qty ? '<span class="badge bad">Out of stock</span>' : i.low_stock ? `<span class="badge warn">Low · ${i.stock_qty} left</span>` : `<span class="meta">${i.stock_qty} in stock</span>`}
        </button>`).join('')
        : empty('No F&amp;B items yet. An admin can add items under Manage → F&amp;B &amp; suppliers.')}</div>
    </div>
    <aside class="card sticky" id="cart">${cartHTML()}</aside>
  </div>`;
};
V.pos.access = 'staff';
V.pos.load = async () => {
    S.data.items = (await API.get('/fb-items')).data;
    // drop cart lines for items that disappeared
    for (const id of Object.keys(S.cart)) if (!S.data.items.some((i) => i.item_id === +id)) delete S.cart[id];
};

function cartHTML() {
    const lines = Object.entries(S.cart).filter(([, q]) => q > 0).map(([id, q]) => ({ item: S.data.items.find((i) => i.item_id === +id), q }));
    const total = lines.reduce((a, l) => a + l.item.price * l.q, 0);
    return `<h3>Current order</h3>
    ${lines.length ? lines.map(({ item, q }) => `<div class="cline"><span class="n">${esc(item.name)}</span><span class="qty"><button onclick="addItem(${item.item_id},-1)" aria-label="Remove one">−</button>${q}<button onclick="addItem(${item.item_id})" aria-label="Add one">+</button></span><span class="mono" style="width:84px;text-align:right">${peso(item.price * q)}</span></div>`).join('')
        : `<p class="meta">Tap an item to add it to the order.</p>`}
    <div class="line total"><span>Total</span><span>${peso(total)}</span></div>
    <div class="field"><label for="pm">Member email (optional, earns points)</label><input id="pm" class="input" type="email" placeholder="customer@email.com"></div>
    <div class="field"><label for="pc">Cash received</label><input id="pc" class="input mono" type="number" min="0" step="0.01" placeholder="0.00" oninput="document.getElementById('pchg').textContent=peso(Math.max(0,(+this.value||0)-${total}))"></div>
    <div class="line"><span>Change</span><b id="pchg" class="mono">${peso(0)}</b></div>
    <button class="btn full mt-s" ${lines.length ? '' : 'disabled'} onclick="completeSale(this, ${total})">Complete sale</button>
    ${lines.length ? `<button class="btn ghost full mt-s" onclick="S.cart={};document.getElementById('cart').innerHTML=cartHTML()">Clear order</button>` : ''}`;
}
function addItem(id, d = 1) {
    const it = S.data.items.find((i) => i.item_id === +id);
    const q = (S.cart[id] || 0) + d;
    if (q > it.stock_qty) return toast(`Only ${it.stock_qty} ${it.name} left in stock.`, true);
    S.cart[id] = Math.max(0, q);
    $('#cart').innerHTML = cartHTML();
}
async function completeSale(btn, total) {
    const cash = Number(val('pc'));
    if (!(cash >= total)) return toast('Cash received is less than the total.', true);
    const items = Object.entries(S.cart).filter(([, q]) => q > 0).map(([id, q]) => ({ item_id: +id, quantity: q }));
    await busy(btn, async () => {
        try {
            const r = (await API.post('/fb-orders', { items, cash_received: cash, customer_email: val('pm') || undefined })).data;
            S.cart = {};
            modal(`<div class="center"><div class="check" style="width:54px;height:54px;font-size:24px">✓</div><h3>Sale complete · #${r.fb_order_id}</h3></div>
        ${r.lines.map((l) => `<div class="line"><span>${l.quantity} × ${esc(l.name)}</span><span>${peso(l.line_total)}</span></div>`).join('')}
        <div class="line total"><span>Total</span><span>${peso(r.total)}</span></div>
        <div class="line"><span>Cash</span><span>${peso(r.cash_received)}</span></div><div class="line"><span>Change</span><b>${peso(r.change)}</b></div>
        ${r.points_earned ? `<p class="fine">Member earned ${r.points_earned} points.</p>` : ''}
        <div class="mbtns"><button class="btn ghost" onclick="closeModal()">Close</button><button class="btn purple" onclick="window.print()">Print receipt</button></div>`);
            render();   // refresh stock levels
        } catch (err) { toast(err.message, true); if (err.code === 'INSUFFICIENT_STOCK') render(); }
    });
}
