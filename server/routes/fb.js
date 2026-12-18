// =========================================================
// OWNER: Developer 1 · Jhon Matthew Bitangcor
// fb.js: concessions and inventory (Module 4: FR-24 to FR-29)
//
//   GET    /fb-items         Staff, Admin  items with stock and low-stock flag
//   POST   /fb-items         Admin         create an item
//   PATCH  /fb-items/:id     Admin         edit price, cost, reorder level, deactivate
//   POST   /fb-orders        Staff, Admin  record a sale; deducts stock (422 if not enough)
//   GET    /suppliers        Admin         list suppliers
//   POST   /suppliers        Admin         add a supplier
//   DELETE /suppliers/:id    Admin         remove a supplier with no deliveries
//   POST   /deliveries       Admin         record a delivery; adds stock
// The food cost report is in reports.js.
// =========================================================
const router = require('express').Router();
const { query, transaction } = require('../db');
const { ApiError, handle, requireFields } = require('../utils/http');
const { requireAuth, requireRole } = require('../middleware/auth');
const { round2, pointsFor, updateMembership } = require('../services/pricing');

const CATEGORIES = ['Popcorn', 'Drinks', 'Snacks', 'Combos'];
const staffOrAdmin = [requireAuth, requireRole('staff', 'admin')];
const adminOnly = [requireAuth, requireRole('admin')];

// ---------- items (FR-24, FR-27) ----------
router.get('/fb-items', ...staffOrAdmin, handle(async (req, res) => {
    const showInactive = req.query.include_inactive === 'true' && req.user.role === 'admin';
    const { rows } = await query(
        `SELECT *, (stock_qty <= reorder_level) AS low_stock
         FROM fb_items ${showInactive ? '' : 'WHERE active'}
         ORDER BY category, name`);
    res.json({ data: rows });
}));

function checkItem(body, partial) {
    if (body.category !== undefined && !CATEGORIES.includes(body.category)) {
        throw new ApiError(400, 'VALIDATION_ERROR', `Category must be one of: ${CATEGORIES.join(', ')}.`);
    }
    for (const f of ['price', 'unit_cost', 'reorder_level']) {
        if (body[f] !== undefined && !(Number(body[f]) >= 0)) throw new ApiError(400, 'VALIDATION_ERROR', `${f} must be 0 or more.`);
    }
    if (!partial) requireFields(body, ['name', 'category', 'price', 'unit_cost']);
}

router.post('/fb-items', ...adminOnly, handle(async (req, res) => {
    checkItem(req.body, false);
    const { rows } = await query(
        `INSERT INTO fb_items (name, category, price, unit_cost, stock_qty, reorder_level, icon)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *, (stock_qty <= reorder_level) AS low_stock`,
        [req.body.name.trim(), req.body.category, Number(req.body.price), Number(req.body.unit_cost),
            parseInt(req.body.stock_qty, 10) || 0, parseInt(req.body.reorder_level, 10) || 10, req.body.icon || '🍿']);
    res.status(201).json({ data: rows[0] });
}));

router.patch('/fb-items/:id', ...adminOnly, handle(async (req, res) => {
    checkItem(req.body, true);
    const cols = ['name', 'category', 'price', 'unit_cost', 'reorder_level', 'icon', 'active'];
    const sets = [];
    const params = [parseInt(req.params.id, 10) || 0];
    for (const c of cols) {
        if (req.body[c] === undefined) continue;
        params.push(req.body[c]);
        sets.push(`${c} = $${params.length}`);
    }
    if (!sets.length) throw new ApiError(400, 'VALIDATION_ERROR', 'Nothing to update.');
    const { rows } = await query(
        `UPDATE fb_items SET ${sets.join(', ')} WHERE item_id = $1 RETURNING *, (stock_qty <= reorder_level) AS low_stock`, params);
    if (!rows[0]) throw new ApiError(404, 'NOT_FOUND', 'Item not found.');
    res.json({ data: rows[0] });
}));

// ---------- a sale at the counter (FR-25, FR-26) ----------
// Body: { "items": [{ "item_id": 1, "quantity": 2 }], "cash_received": 500, "customer_email": "optional" }
router.post('/fb-orders', ...staffOrAdmin, handle(async (req, res) => {
    const lines = Array.isArray(req.body.items) ? req.body.items : [];
    if (!lines.length) throw new ApiError(400, 'VALIDATION_ERROR', 'Add at least one item.');
    for (const l of lines) {
        if (!(parseInt(l.quantity, 10) > 0)) throw new ApiError(400, 'VALIDATION_ERROR', 'Each quantity must be 1 or more.');
    }
    const cash = Number(req.body.cash_received);
    if (!(cash >= 0)) throw new ApiError(400, 'VALIDATION_ERROR', 'Enter the cash received.');

    const receipt = await transaction(async (client) => {
        // lock the items so two cashiers can't sell the last popcorn twice
        const ids = lines.map((l) => parseInt(l.item_id, 10));
        const { rows: items } = await client.query(
            'SELECT * FROM fb_items WHERE item_id = ANY($1) ORDER BY item_id FOR UPDATE', [ids]);
        const byId = Object.fromEntries(items.map((i) => [i.item_id, i]));

        const short = [];
        let total = 0;
        const detailed = lines.map((l) => {
            const item = byId[parseInt(l.item_id, 10)];
            if (!item || !item.active) throw new ApiError(404, 'NOT_FOUND', 'One of the items no longer exists.');
            const qty = parseInt(l.quantity, 10);
            if (qty > item.stock_qty) short.push({ item_id: item.item_id, name: item.name, in_stock: item.stock_qty });
            total += item.price * qty;
            return { item, qty };
        });
        if (short.length) {
            throw new ApiError(422, 'INSUFFICIENT_STOCK',
                `Not enough stock: ${short.map((s) => `${s.name} (${s.in_stock} left)`).join(', ')}.`, short);
        }
        total = round2(total);
        if (cash < total) throw new ApiError(422, 'CASH_SHORT', 'Cash received is less than the total.');

        let customerId = null;
        if (req.body.customer_email) {
            const c = await client.query(
                `SELECT c.customer_id FROM customers c JOIN users u ON u.user_id = c.user_id WHERE u.email = $1`,
                [String(req.body.customer_email).trim().toLowerCase()]);
            if (!c.rowCount) throw new ApiError(404, 'CUSTOMER_NOT_FOUND', 'No customer with that email.');
            customerId = c.rows[0].customer_id;
        }

        const order = await client.query(
            `INSERT INTO fb_orders (staff_id, customer_id, total, cash_received)
             VALUES ($1, $2, $3, $4) RETURNING fb_order_id, created_at`,
            [req.user.user_id, customerId, total, cash]);
        for (const { item, qty } of detailed) {
            await client.query(
                `INSERT INTO fb_order_items (fb_order_id, item_id, quantity, unit_price, unit_cost)
                 VALUES ($1, $2, $3, $4, $5)`, [order.rows[0].fb_order_id, item.item_id, qty, item.price, item.unit_cost]);
            await client.query('UPDATE fb_items SET stock_qty = stock_qty - $2 WHERE item_id = $1', [item.item_id, qty]);
        }
        const points = customerId ? pointsFor(total) : 0;
        await updateMembership(client, customerId, points);

        return {
            fb_order_id: order.rows[0].fb_order_id,
            created_at: order.rows[0].created_at,
            lines: detailed.map(({ item, qty }) => ({ item_id: item.item_id, name: item.name, quantity: qty,
                unit_price: item.price, line_total: round2(item.price * qty) })),
            total,
            cash_received: cash,
            change: round2(cash - total),
            points_earned: points,
        };
    });
    res.status(201).json({ data: receipt });
}));

// ---------- suppliers (FR-29) ----------
router.get('/suppliers', ...adminOnly, handle(async (req, res) => {
    const { rows } = await query('SELECT * FROM suppliers ORDER BY name');
    res.json({ data: rows });
}));

router.post('/suppliers', ...adminOnly, handle(async (req, res) => {
    requireFields(req.body, ['name']);
    const { rows } = await query(
        'INSERT INTO suppliers (name, contact, supplies) VALUES ($1, $2, $3) RETURNING *',
        [req.body.name.trim(), req.body.contact || '', req.body.supplies || '']);
    res.status(201).json({ data: rows[0] });
}));

router.delete('/suppliers/:id', ...adminOnly, handle(async (req, res) => {
    const id = parseInt(req.params.id, 10) || 0;
    const used = await query('SELECT 1 FROM deliveries WHERE supplier_id = $1 LIMIT 1', [id]);
    if (used.rowCount) throw new ApiError(409, 'SUPPLIER_IN_USE', 'This supplier has delivery records, so it can\'t be removed.');
    const { rowCount } = await query('DELETE FROM suppliers WHERE supplier_id = $1', [id]);
    if (!rowCount) throw new ApiError(404, 'NOT_FOUND', 'Supplier not found.');
    res.status(204).end();
}));

// ---------- deliveries (FR-28) ----------
router.post('/deliveries', ...adminOnly, handle(async (req, res) => {
    requireFields(req.body, ['supplier_id', 'item_id', 'quantity', 'unit_cost']);
    const qty = parseInt(req.body.quantity, 10);
    const cost = Number(req.body.unit_cost);
    if (!(qty > 0)) throw new ApiError(400, 'VALIDATION_ERROR', 'Quantity must be 1 or more.');
    if (!(cost >= 0)) throw new ApiError(400, 'VALIDATION_ERROR', 'Unit cost must be 0 or more.');

    const result = await transaction(async (client) => {
        const sup = await client.query('SELECT 1 FROM suppliers WHERE supplier_id = $1', [req.body.supplier_id]);
        if (!sup.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Supplier not found.');
        const d = await client.query(
            `INSERT INTO deliveries (supplier_id, item_id, quantity, unit_cost, recorded_by)
             VALUES ($1, $2, $3, $4, $5) RETURNING *`,
            [req.body.supplier_id, req.body.item_id, qty, cost, req.user.user_id]);
        const item = await client.query(
            `UPDATE fb_items SET stock_qty = stock_qty + $2, unit_cost = $3 WHERE item_id = $1
             RETURNING *, (stock_qty <= reorder_level) AS low_stock`, [req.body.item_id, qty, cost]);
        if (!item.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Item not found.');
        return { delivery: d.rows[0], item: item.rows[0] };
    });
    res.status(201).json({ data: result });
}));

module.exports = router;
