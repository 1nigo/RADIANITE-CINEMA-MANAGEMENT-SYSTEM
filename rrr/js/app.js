/* =========================================================
   OWNER: Developer 2 · Paul Justin Santa Rosa (Front-end)
   app.js: UI state, navigation per role, and the router.
   Each screen is a function on V (V.home, V.pos …) defined
   in js/views/*.js. go('name') switches screens.
   ========================================================= */
const S = {
  role: 'customer', view: 'home', p: {}, logged: false,
  tab: 'now', genre: 'All genres', q: '', day: 0,          // browsing
  booking: null, sel: [], holdUntil: null, timer: null,    // seat selection
  promo: null, ref: '',                                    // checkout
  accTab: 'bookings', authTab: 'login', stars: 0,          // account / login
  cart: {}, posCat: 'All', mTab: 'movies',                 // staff / admin
};

const NAV = {
  customer: [['home','Now Showing'], ['account','My Account']],
  staff:    [['boxoffice','Box Office'], ['pos','F&B POS'], ['home','Showtimes']],
  admin:    [['dashboard','Dashboard'], ['manage','Manage'], ['home','Customer site']],
};
const HOME = { customer: 'home', staff: 'boxoffice', admin: 'dashboard' };
const V = {};   // screens are added by the view files

function go(v, p = {}) {
  if (!['seats','checkout','walkpay'].includes(v)) clearInterval(S.timer);
  S.view = v; S.p = p; render(); window.scrollTo({top: 0});
  $('#links').classList.remove('open');
}
function goHome() { go(HOME[S.role]); }
function setRole(r) { S.role = r; if (r !== 'customer') S.logged = true; goHome(); }

function render() {
  $('#links').innerHTML = NAV[S.role].map(([v, l]) =>
    `<a class="${S.view===v?'on':''}" onclick="go('${v}')">${l}</a>`).join('');
  $('#roleSel').value = S.role;
  const label = {customer: initials(USER.name) || '?', staff: 'ST', admin: 'AD'}[S.role];
  $('#acct').innerHTML = (S.role === 'customer' && !S.logged)
    ? `<button class="btn sm" onclick="go('login')">Log in</button>`
    : `<div class="avatar" title="Account" onclick="${S.role==='customer' ? "go('account')" : `toast('Signed in as ${S.role}')`}">${label}</div>`;
  $('#app').innerHTML = `<div class="wrap fade">${(V[S.view] || V.home)()}</div>`;
  if (['seats','checkout','walkpay'].includes(S.view)) tick();
}

document.addEventListener('DOMContentLoaded', render);
