/* =========================================================
   OWNER: Developer 1 · Jhon Matthew Bitangcor (Back-end / API)
   staff.js: counter screens for staff
   Box office (ticket validation, walk-in booking, customer
   lookup), walk-in cash payment, F&B point of sale.
   ========================================================= */

/* ---------- Box office ---------- */
V.boxoffice = () => {
  const now = MOVIES.filter(m => m.status === 'now');
  return `
  <div class="page-head"><div><div class="eyebrow">Counter · Box office</div><h1 class="title">Box Office</h1></div>
    <div class="meta">${new Date().toLocaleDateString('en-US', {weekday:'long', month:'long', day:'numeric'})}</div></div>
  <div class="bo">
    <div class="card glow">
      <h3>Validate ticket</h3><p class="meta">Scan the QR code or type the booking reference.</p>
      <div class="inline mt-s"><input id="vref" class="input mono" placeholder="RAD-XXXXXX" aria-label="Booking reference" onkeydown="if(event.key==='Enter')validate()"><button class="btn purple" onclick="validate()">Check</button></div>
      <button class="btn ghost full mt-s" onclick="toast('Camera scanning will be connected later.')">◎ Scan QR with camera</button>
      <div id="vres"><div class="result">Waiting for a ticket…</div></div>
    </div>
    <div class="card">
      <h3>Walk-in booking</h3>
      <div class="field"><label for="wm">Movie</label><select id="wm" class="input" onchange="walkTimes()">${now.map(m => `<option value="${m.id}">${m.title}</option>`).join('')}</select></div>
      <div class="field"><label for="wt">Showtime (today)</label><select id="wt" class="input">${(now[0]?.times || []).map(t => `<option>${t}</option>`).join('')}</select></div>
      <div class="field"><label>Payment</label><div class="opts"><label class="opt on"><input type="radio" checked> Cash</label></div></div>
      <button class="btn full" onclick="startWalkIn()">Open seat map →</button>
    </div>
    <div class="card">
      <h3>Customer lookup</h3><p class="meta">Check membership tier and booking history.</p>
      <div class="inline mt-s"><input id="cl" class="input" placeholder="Email or mobile number" aria-label="Customer email or phone" onkeydown="if(event.key==='Enter')lookup()"><button class="btn purple" onclick="lookup()">Search</button></div>
      <div id="clres"></div>
    </div>
  </div>
  <div class="card mt"><h3>Today's screenings</h3>${screeningTable()}</div>`;
};
function walkTimes() { const m = byId($('#wm').value); $('#wt').innerHTML = m.times.map(t => `<option>${t}</option>`).join(''); }
function startWalkIn() {
  S.booking = {id: +$('#wm').value, time: $('#wt').value, day: 0}; S.sel = []; S.holdUntil = null; go('seats');
}
function validate() {   // later: POST /api/v1/tickets/{reference}/validate
  const v = $('#vref').value.trim().toUpperCase(), box = $('#vres');
  if (!v) return toast('Type or scan a booking reference first.', true);
  const t = TICKETS.find(x => x.ref === v);
  if (!t) box.innerHTML = `<div class="result bad"><b>✕ INVALID</b>No ticket found for ${v}, or it isn't for today's screenings.</div>`;
  else if (t.status === 'used') box.innerHTML = `<div class="result warn"><b>! ALREADY USED</b>First scanned at ${t.usedAt}</div>`;
  else {
    t.status = 'used'; t.usedAt = new Date().toLocaleTimeString('en-US', {hour:'2-digit', minute:'2-digit'});
    box.innerHTML = `<div class="result ok"><b>✓ VALID</b>${byId(t.movieId).title} · ${t.time} · ${t.aud}<br>Seats ${t.seats.join(', ')} · marked as used</div>`;
  }
}
function lookup() {   // later: GET /api/v1/customers?q=
  const q = $('#cl').value.trim().toLowerCase();
  if (!q) return toast('Type an email or mobile number first.', true);
  const c = CUSTOMERS.find(x => x.email.toLowerCase() === q || x.phone.replace(/\s/g, '') === q.replace(/\s/g, ''));
  $('#clres').innerHTML = c
    ? `<div class="cust"><div class="avatar">${initials(c.name)}</div><div style="flex:1"><b>${c.name}</b>
       <div class="meta">${c.phone} · ${c.points.toLocaleString()} pts</div></div><span class="badge info">${c.tier || 'No tier'}</span></div>`
    : `<p class="meta mt-s">No customer found for “${$('#cl').value.trim()}”.</p>`;
}

/* ---------- Walk-in cash payment ---------- */
V.walkpay = () => {
  if (!S.booking || !S.sel.length) return empty('No seats selected yet.', `<br><button class="btn" onclick="go('boxoffice')">Back to Box Office</button>`);
  const b = S.booking, m = byId(b.id), sub = totals().sub;
  return `
  <a class="back" onclick="go('seats')">← Change seats</a>
  <div class="split">
    <div class="card">
      <div class="seat-head"><div><div class="eyebrow">Walk-in · Cash</div><h2>${m.title}</h2><div class="meta">${dayLabel(b.day)} · ${b.time} · ${m.aud}</div></div><div id="timerBox"></div></div>
      <div class="seatlist">${S.sel.map(id => `<span class="chip on">${id}</span>`).join('')}</div>
      <div class="field mt"><label for="wc">Member email or phone (optional)</label><input id="wc" class="input" placeholder="Apply membership discount"></div>
      <div class="field"><label for="cash">Cash received</label><input id="cash" class="input mono" type="number" min="0" placeholder="0.00" oninput="document.getElementById('chg').textContent=peso(Math.max(0,(+this.value||0)-${sub}))"></div>
    </div>
    <aside class="card sticky">
      <h3>Amount due</h3>
      <div class="line"><span>Tickets (${S.sel.length})</span><span>${peso(sub)}</span></div>
      <div class="line total"><span>Total</span><span>${peso(sub)}</span></div>
      <div class="line"><span>Change</span><b id="chg" class="mono">${peso(0)}</b></div>
      <button class="btn full mt-s" onclick="confirmWalkIn(${sub})">Confirm &amp; print ticket</button>
    </aside>
  </div>`;
};
function confirmWalkIn(sub) {   // later: POST /api/v1/bookings (cash)
  if ((+$('#cash').value || 0) < sub) return toast('Cash received is less than the total.', true);
  clearInterval(S.timer); S.holdUntil = null;
  S.ref = 'RAD-' + Math.random().toString(36).slice(2, 8).toUpperCase();
  toast('Walk-in booking saved.'); go('ticket', {view: true, paid: sub});
}

/* ---------- F&B point of sale ---------- */
V.pos = () => {
  const items = FB_ITEMS.filter(i => S.posCat === 'All' || i.c === S.posCat);
  return `
  <div class="page-head"><div><div class="eyebrow">Counter · Concessions</div><h1 class="title">F&amp;B Point of Sale</h1></div>
    <div class="meta">Low-stock items are marked in orange</div></div>
  <div class="pos">
    <div>
      ${tabs('posCat', [['All','All'],['Popcorn','Popcorn'],['Drinks','Drinks'],['Snacks','Snacks'],['Combos','Combos']])}
      <div class="items">${items.length ? items.map(i => `
        <button class="item" ${i.stock ? '' : 'disabled'} onclick="addItem(${i.id})">
          <span class="ic">${i.ic || '🍿'}</span><b>${i.n}</b><span class="pr">${peso(i.p)}</span>
          ${!i.stock ? '<span class="badge bad">Out of stock</span>' : i.stock <= CONFIG.reorderLevel ? `<span class="badge warn">Low · ${i.stock} left</span>` : `<span class="meta">${i.stock} in stock</span>`}
        </button>`).join('')
        : empty('No F&amp;B items yet. An admin can add items under Manage → F&amp;B &amp; suppliers.')}</div>
    </div>
    <aside class="card sticky" id="cart">${cartHTML()}</aside>
  </div>`;
};
function cartHTML() {
  const lines = Object.entries(S.cart).filter(([, q]) => q > 0);
  const total = lines.reduce((a, [id, q]) => a + FB_ITEMS.find(i => i.id === +id).p * q, 0);
  return `<h3>Current order</h3>
    ${lines.length ? lines.map(([id, q]) => { const it = FB_ITEMS.find(i => i.id === +id);
      return `<div class="cline"><span class="n">${it.n}</span><span class="qty"><button onclick="addItem(${id},-1)" aria-label="Remove one">−</button>${q}<button onclick="addItem(${id})" aria-label="Add one">+</button></span><span class="mono" style="width:84px;text-align:right">${peso(it.p * q)}</span></div>`; }).join('')
      : `<p class="meta">Tap an item to add it to the order.</p>`}
    <div class="line total"><span>Total</span><span>${peso(total)}</span></div>
    <div class="field"><label for="pc">Cash received</label><input id="pc" class="input mono" type="number" min="0" placeholder="0.00" oninput="document.getElementById('pchg').textContent=peso(Math.max(0,(+this.value||0)-${total}))"></div>
    <div class="line"><span>Change</span><b id="pchg" class="mono">${peso(0)}</b></div>
    <button class="btn full mt-s" ${lines.length ? '' : 'disabled'} onclick="completeSale(${total})">Complete sale</button>
    ${lines.length ? `<button class="btn ghost full mt-s" onclick="S.cart={};document.getElementById('cart').innerHTML=cartHTML()">Clear order</button>` : ''}`;
}
function addItem(id, d = 1) {
  const it = FB_ITEMS.find(i => i.id === +id), q = (S.cart[id] || 0) + d;
  if (q > it.stock) return toast(`Only ${it.stock} ${it.n} left in stock.`, true);
  S.cart[id] = Math.max(0, q); $('#cart').innerHTML = cartHTML();
}
function completeSale(total) {   // later: POST /api/v1/fb-orders
  const cash = +$('#pc').value || 0;
  if (cash < total) return toast('Cash received is less than the total.', true);
  const lines = Object.entries(S.cart).filter(([, q]) => q > 0);
  modal(`<div class="center"><div class="check" style="width:54px;height:54px;font-size:24px">✓</div><h3>Sale complete</h3></div>
    ${lines.map(([id, q]) => { const it = FB_ITEMS.find(i => i.id === +id); return `<div class="line"><span>${q} × ${it.n}</span><span>${peso(it.p * q)}</span></div>`; }).join('')}
    <div class="line total"><span>Total</span><span>${peso(total)}</span></div>
    <div class="line"><span>Cash</span><span>${peso(cash)}</span></div><div class="line"><span>Change</span><b>${peso(cash - total)}</b></div>
    <div class="mbtns"><button class="btn ghost" onclick="closeModal()">Close</button><button class="btn purple" onclick="closeModal();toast('Receipt printing will be connected later.')">Print receipt</button></div>`);
  S.cart = {}; $('#cart').innerHTML = cartHTML();
}
