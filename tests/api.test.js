// =========================================================
// OWNER: Developer 2 · Paul Justin Santa Rosa
// api.test.js: end-to-end tests of the REST API against a real database
// (SRS 5.3: Jest for pricing and seat-hold logic; NFR-13 double booking)
//
// ⚠ It creates test accounts and bookings, so NEVER point it at the
// real Supabase database. Use a separate, empty test database:
//
//   1. create a test database and run schema.sql, seed.sql, demo.sql on it
//   2. TEST_DATABASE_URL=postgresql://... npm test
//
// Without TEST_DATABASE_URL these tests are skipped.
// =========================================================
const TEST_DB = process.env.TEST_DATABASE_URL;
const run = TEST_DB ? describe : describe.skip;

let app; let db; let server; let base;
const tokens = {};
const stamp = Date.now().toString(36);

async function call(method, path, { token, body } = {}) {
    const res = await fetch(base + path, {
        method,
        headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
}

async function register(name) {
    const r = await call('POST', '/auth/register', {
        body: { full_name: name, email: `${name.replace(/\s/g, '').toLowerCase()}.${stamp}@test.ph`, phone: '0917 000 0000', password: 'Password123' },
    });
    expect(r.status).toBe(201);
    return r.body.data.token;
}

// a future screening at least 3 hours away (so it can still be cancelled)
async function futureScreening(offset = 0) {
    const { rows } = await db.query(
        `SELECT screening_id FROM screenings WHERE status = 'scheduled' AND start_time > now() + interval '3 hours'
         ORDER BY start_time OFFSET $1 LIMIT 1`, [offset]);
    if (!rows[0]) throw new Error('No future screenings: run database/demo.sql on the test database.');
    return rows[0].screening_id;
}

run('Radianite REST API', () => {
    beforeAll(async () => {
        process.env.DATABASE_URL = TEST_DB;
        process.env.DATABASE_SSL ||= 'false';
        process.env.JWT_SECRET ||= 'test-secret';
        delete process.env.TMDB_API_KEY;
        delete process.env.RESEND_API_KEY;
        app = require('../server/server');
        db = require('../server/db');
        server = app.listen(0);
        base = `http://localhost:${server.address().port}/api/v1`;
        tokens.admin = (await call('POST', '/auth/login', { body: { email: 'admin@radianite.ph', password: 'Admin@12345' } })).body.data.token;
        tokens.staff = (await call('POST', '/auth/login', { body: { email: 'staff@radianite.ph', password: 'Staff@12345' } })).body.data.token;
        tokens.ana = await register('Ana Test');
        tokens.ben = await register('Ben Test');
    }, 30000);

    afterAll(async () => {
        server?.close();
        await db?.pool.end();
    });

    test('login and roles: 401 without token, 403 with the wrong role (NFR-07)', async () => {
        expect((await call('GET', '/bookings')).status).toBe(401);
        const r = await call('POST', '/movies', { token: tokens.ana, body: { title: 'X', duration_min: 90 } });
        expect(r.status).toBe(403);
        expect(r.body.error.code).toBe('FORBIDDEN');
        expect((await call('POST', '/auth/login', { body: { email: 'admin@radianite.ph', password: 'wrong' } })).status).toBe(401);
        const me = await call('GET', '/users/me', { token: tokens.ana });
        expect(me.body.data.tier).toBe('Bronze');
    });

    test('public browsing works without login (FR-06)', async () => {
        const r = await call('GET', '/movies?status=now_showing');
        expect(r.status).toBe(200);
        expect(r.body.data.length).toBeGreaterThan(0);
        expect(r.body).toHaveProperty('page', 1);
    });

    test('seat holds: the second person gets 409 (FR-12)', async () => {
        const id = await futureScreening();
        const a = await call('POST', `/screenings/${id}/holds`, { token: tokens.ana, body: { seats: ['A1', 'A2'] } });
        expect(a.status).toBe(201);
        const b = await call('POST', `/screenings/${id}/holds`, { token: tokens.ben, body: { seats: ['A2', 'A3'] } });
        expect(b.status).toBe(409);
        expect(b.body.error.code).toBe('SEAT_TAKEN');
        // B's A3 must NOT be held: the whole request was rejected
        const map = await call('GET', `/screenings/${id}/seats`);
        expect(map.body.data.seats.find((s) => s.code === 'A3').status).toBe('available');
        expect((await call('DELETE', `/screenings/${id}/holds/${a.body.data.hold_id}`, { token: tokens.ana })).status).toBe(204);
    });

    test('50 people try the same seat at once: exactly 1 wins (NFR-13)', async () => {
        const id = await futureScreening(1);
        const people = [];
        for (let i = 0; i < 50; i++) people.push(register(`Racer ${i}`));
        const racers = await Promise.all(people);
        const results = await Promise.all(racers.map((t) =>
            call('POST', `/screenings/${id}/holds`, { token: t, body: { seats: ['D7'] } })));
        expect(results.filter((r) => r.status === 201)).toHaveLength(1);
        expect(results.filter((r) => r.status === 409)).toHaveLength(49);
    }, 60000);

    test('book, pay, e-ticket, entrance check, feedback (FR-15 to FR-23, FR-39)', async () => {
        const id = await futureScreening(2);
        const hold = (await call('POST', `/screenings/${id}/holds`, { token: tokens.ana, body: { seats: ['G1', 'B1'] } })).body.data;

        const bad = await call('POST', '/bookings/quote', { token: tokens.ana, body: { screening_id: id, hold_id: hold.hold_id, promo_code: 'NOPE' } });
        expect(bad.status).toBe(422);
        const quote = await call('POST', '/bookings/quote', { token: tokens.ana, body: { screening_id: id, hold_id: hold.hold_id, promo_code: 'radiant10' } });
        expect(quote.status).toBe(200);
        expect(quote.body.data.promo.code).toBe('RADIANT10');

        const booking = await call('POST', '/bookings', { token: tokens.ana, body: { screening_id: id, hold_id: hold.hold_id, promo_code: 'RADIANT10' } });
        expect(booking.status).toBe(201);
        expect(booking.body.data.status).toBe('pending');
        expect(booking.body.data.total_amount).toBe(quote.body.data.total);

        const paid = await call('POST', `/bookings/${booking.body.data.booking_id}/pay`, { token: tokens.ana, body: { method: 'simulated' } });
        expect(paid.status).toBe(200);
        expect(paid.body.data.status).toBe('confirmed');
        expect(paid.body.data.tickets).toHaveLength(2);
        const ref = paid.body.data.reference_code;

        // another customer can't see it
        expect((await call('GET', `/bookings/${booking.body.data.booking_id}`, { token: tokens.ben })).status).toBe(403);
        const ticket = await call('GET', `/tickets/${ref}`, { token: tokens.ana });
        expect(ticket.body.data.qr_image).toMatch(/^data:image\/png;base64,/);

        // feedback is only allowed after the ticket is scanned
        expect((await call('POST', '/feedback', { token: tokens.ana, body: { booking_id: booking.body.data.booking_id, rating: 5 } })).status).toBe(422);

        // the screening isn't today in every run, so move it to today for the entrance check
        await db.query(`UPDATE screenings SET start_time = now() + interval '3 hours', end_time = now() + interval '5 hours' WHERE screening_id = $1`, [id]);
        const v1 = await call('POST', `/tickets/${ref}/validate`, { token: tokens.staff });
        expect(v1.status).toBe(200);
        expect(v1.body.data.result).toBe('VALID');
        const v2 = await call('POST', `/tickets/${ref}/validate`, { token: tokens.staff });
        expect(v2.status).toBe(409);
        expect(v2.body.error.code).toBe('TICKET_ALREADY_USED');
        expect((await call('POST', '/tickets/RAD-ZZZZZZ/validate', { token: tokens.staff })).status).toBe(404);

        expect((await call('POST', '/feedback', { token: tokens.ana, body: { booking_id: booking.body.data.booking_id, rating: 5, comment: 'Great' } })).status).toBe(201);
        expect((await call('POST', '/feedback', { token: tokens.ana, body: { booking_id: booking.body.data.booking_id, rating: 4 } })).status).toBe(409);

        const mine = await call('GET', '/bookings', { token: tokens.ana });
        expect(mine.body.data[0].display_status).toBe('used');
        expect((await call('GET', '/users/me', { token: tokens.ana })).body.data.points).toBeGreaterThan(0);
    }, 20000);

    test('cancel frees the seats; too late gives 422 (FR-21)', async () => {
        const id = await futureScreening(3);
        const hold = (await call('POST', `/screenings/${id}/holds`, { token: tokens.ben, body: { seats: ['C3'] } })).body.data;
        const b = (await call('POST', '/bookings', { token: tokens.ben, body: { screening_id: id, hold_id: hold.hold_id } })).body.data;
        await call('POST', `/bookings/${b.booking_id}/pay`, { token: tokens.ben, body: {} });
        const c = await call('POST', `/bookings/${b.booking_id}/cancel`, { token: tokens.ben });
        expect(c.status).toBe(200);
        expect(c.body.data.status).toBe('cancelled');
        const map = await call('GET', `/screenings/${id}/seats`);
        expect(map.body.data.seats.find((s) => s.code === 'C3').status).toBe('available');

        // a booking 1 hour before showtime can't be cancelled
        const hold2 = (await call('POST', `/screenings/${id}/holds`, { token: tokens.ben, body: { seats: ['C4'] } })).body.data;
        const b2 = (await call('POST', '/bookings', { token: tokens.ben, body: { screening_id: id, hold_id: hold2.hold_id } })).body.data;
        await call('POST', `/bookings/${b2.booking_id}/pay`, { token: tokens.ben, body: {} });
        await db.query(`UPDATE screenings SET start_time = now() + interval '1 hour', end_time = now() + interval '3 hours' WHERE screening_id = $1`, [id]);
        const late = await call('POST', `/bookings/${b2.booking_id}/cancel`, { token: tokens.ben });
        expect(late.status).toBe(422);
        expect(late.body.error.code).toBe('CANCEL_WINDOW_CLOSED');
    });

    test('walk-in at the counter with cash (FR-22)', async () => {
        const id = await futureScreening(4);
        const hold = (await call('POST', `/screenings/${id}/holds`, { token: tokens.staff, body: { seats: ['H5'] } })).body.data;
        const b = (await call('POST', '/bookings', { token: tokens.staff, body: { screening_id: id, hold_id: hold.hold_id } })).body.data;
        expect((await call('POST', `/bookings/${b.booking_id}/pay`, { token: tokens.staff, body: { method: 'cash', cash_received: 10 } })).status).toBe(422);
        const ok = await call('POST', `/bookings/${b.booking_id}/pay`, { token: tokens.staff, body: { method: 'cash', cash_received: 1000 } });
        expect(ok.status).toBe(200);
        expect(ok.body.data.change).toBeCloseTo(1000 - b.total_amount, 2);
    });

    test('expired holds are released (FR-13)', async () => {
        const id = await futureScreening(5);
        const hold = (await call('POST', `/screenings/${id}/holds`, { token: tokens.ana, body: { seats: ['E9'] } })).body.data;
        await db.query(`UPDATE screening_seats SET held_until = now() - interval '1 minute' WHERE hold_id = $1`, [hold.hold_id]);
        await require('../server/routes/seats').releaseExpiredHolds();
        const map = await call('GET', `/screenings/${id}/seats`);
        expect(map.body.data.seats.find((s) => s.code === 'E9').status).toBe('available');
    });

    test('F&B sale deducts stock; not enough stock gives 422 (FR-25, FR-26)', async () => {
        const items = (await call('GET', '/fb-items', { token: tokens.staff })).body.data;
        const water = items.find((i) => i.name === 'Bottled Water');
        const sale = await call('POST', '/fb-orders', { token: tokens.staff, body: { items: [{ item_id: water.item_id, quantity: 2 }], cash_received: 100 } });
        expect(sale.status).toBe(201);
        expect(sale.body.data.change).toBe(10);
        const after = (await call('GET', '/fb-items', { token: tokens.staff })).body.data.find((i) => i.item_id === water.item_id);
        expect(after.stock_qty).toBe(water.stock_qty - 2);
        const tooMany = await call('POST', '/fb-orders', { token: tokens.staff, body: { items: [{ item_id: water.item_id, quantity: 99999 }], cash_received: 1e7 } });
        expect(tooMany.status).toBe(422);
        expect(tooMany.body.error.code).toBe('INSUFFICIENT_STOCK');
    });

    test('admin: screenings overlap check, movies, reports (FR-04, FR-05, FR-41)', async () => {
        const movie = await call('POST', '/movies', { token: tokens.admin, body: { title: `Test Film ${stamp}`, duration_min: 100, genres: 'Drama' } });
        expect(movie.status).toBe(201);
        const auds = (await call('GET', '/auditoriums', { token: tokens.admin })).body.data;
        const day = new Date(Date.now() + 9 * 86400e3 + 8 * 3600e3).toISOString().slice(0, 10);
        const first = await call('POST', '/screenings', { token: tokens.admin,
            body: { movie_id: movie.body.data.movie_id, auditorium_id: auds[0].auditorium_id, start_time: `${day}T09:00`, base_price: 300 } });
        expect(first.status).toBe(201);
        const clash = await call('POST', '/screenings', { token: tokens.admin,
            body: { movie_id: movie.body.data.movie_id, auditorium_id: auds[0].auditorium_id, start_time: `${day}T10:00`, base_price: 300 } });
        expect(clash.status).toBe(409);
        expect(clash.body.error.code).toBe('SCREENING_OVERLAP');
        expect((await call('DELETE', `/screenings/${first.body.data.screening_id}`, { token: tokens.admin })).status).toBe(204);

        await call('PATCH', `/movies/${movie.body.data.movie_id}`, { token: tokens.admin, body: { status: 'archived' } });
        const list = (await call('GET', `/movies?title=${encodeURIComponent('Test Film ' + stamp)}`)).body.data;
        expect(list).toHaveLength(0);

        for (const r of ['dashboard', 'sales', 'food-cost', 'feedback']) {
            expect((await call('GET', `/reports/${r}`, { token: tokens.admin })).status).toBe(200);
        }
        expect((await call('GET', '/reports/sales', { token: tokens.staff })).status).toBe(403);
    });

    test('TMDB not set up → clear 503 so admin can add manually (SRS 7.2.1)', async () => {
        const r = await call('GET', '/movies/search-tmdb?q=dune', { token: tokens.admin });
        expect(r.status).toBe(503);
        expect(r.body.error.code).toBe('TMDB_NOT_CONFIGURED');
    });
});
