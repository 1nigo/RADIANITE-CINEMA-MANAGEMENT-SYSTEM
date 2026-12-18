/* =========================================================
   OWNER: Developer 2 · Paul Justin Santa Rosa (Front-end)
   app.js: page state, menu per role, router and login state.

   Each screen is V.name = () => html, defined in js/views/*.js.
   A screen can also have:
     V.name.load   = async () => { … }  fetch its data before drawing
     V.name.after  = () => { … }        start timers after drawing
     V.name.access = 'customer' | 'staff' | 'admin' | 'login'
   go('name', params) switches screens.
   ========================================================= */
const S = {
    view: 'home', p: {}, data: {},                     // current screen, its params and loaded data
    tab: 'now', genre: 'All genres', q: '', day: DAYS[0],
    hold: null, timer: null, poll: null,               // seat hold (FR-11) and timers
    promo: '', accTab: 'bookings', authTab: 'login', stars: 0,
    cart: {}, posCat: 'All', mTab: 'movies',
};

const NAV = {
    guest:    [['home', 'Now Showing']],
    customer: [['home', 'Now Showing'], ['account', 'My Account']],
    staff:    [['boxoffice', 'Box Office'], ['pos', 'F&B POS'], ['home', 'Showtimes']],
    admin:    [['dashboard', 'Dashboard'], ['manage', 'Manage'], ['home', 'Customer site']],
};
const HOME = { guest: 'home', customer: 'home', staff: 'boxoffice', admin: 'dashboard' };
const V = {};   // screens are added by the view files

const role = () => session.user?.role || 'guest';
const isStaff = () => ['staff', 'admin'].includes(role());

function stopTimers() {
    clearInterval(S.timer); clearInterval(S.poll);
    S.timer = S.poll = null;
}

function go(view, params = {}) {
    stopTimers();
    S.view = view; S.p = params; S.data = {};
    $('#links').classList.remove('open');
    window.scrollTo({ top: 0 });
    render();
}
function goHome() { go(HOME[role()]); }

// Can the current user open this screen? If not, send them somewhere sensible.
function allowed(view) {
    const need = V[view]?.access;
    if (!need) return true;
    if (need === 'login' && !session.user) { toast('Please log in first.'); go('login', { next: view, nextParams: S.p }); return false; }
    if (need === 'customer' && role() !== 'customer') { toast(session.user ? 'This page is for customer accounts.' : 'Please log in first.'); go(session.user ? HOME[role()] : 'login', { next: view, nextParams: S.p }); return false; }
    if (need === 'staff' && !isStaff()) { toast('Staff only.', true); goHome(); return false; }
    if (need === 'admin' && role() !== 'admin') { toast('Admins only.', true); goHome(); return false; }
    return true;
}

function renderNav() {
    $('#links').innerHTML = NAV[role()].map(([v, l]) =>
        `<a class="${S.view === v ? 'on' : ''}" onclick="go('${v}')">${l}</a>`).join('');
    $('#acct').innerHTML = session.user
        ? `<div class="acct-box"><div class="avatar" title="${esc(session.user.full_name)}" onclick="${role() === 'customer' ? "go('account')" : ''}">${esc(initials(session.user.full_name))}</div>
           <button class="btn ghost sm" onclick="logout()">Log out</button></div>`
        : `<button class="btn sm" onclick="go('login')">Log in</button>`;
}

async function render() {
    const view = V[S.view] ? S.view : 'home';
    if (!allowed(view)) return;
    renderNav();
    const app = $('#app');
    const token = (S.renderId = (S.renderId || 0) + 1);     // ignore results of an older render
    if (V[view].load) {
        app.innerHTML = `<div class="wrap">${loadingHTML()}</div>`;
        try {
            await V[view].load();
        } catch (err) {
            if (token !== S.renderId) return;
            if (err.status === 401) { toast('Your session expired. Please log in again.', true); renderNav(); go('login', { next: view, nextParams: S.p }); return; }
            app.innerHTML = `<div class="wrap">${empty(esc(err.message), `<br><button class="btn ghost" onclick="render()">Try again</button>`)}</div>`;
            return;
        }
    }
    if (token !== S.renderId) return;
    app.innerHTML = `<div class="wrap fade">${V[view]()}</div>`;
    V[view].after?.();
}

function logout() {
    clearSession(); S.hold = null; S.cart = {};
    toast('You are logged out.');
    go('home');
}

// Start: restore the login from a saved token, then open the right home screen.
document.addEventListener('DOMContentLoaded', async () => {
    if (session.token) {
        try { session.user = (await API.get('/users/me')).data; } catch { clearSession(); }
    }
    goHome();
});
