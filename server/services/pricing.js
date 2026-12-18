// =========================================================
// OWNER: Developer 2 · Paul Justin Santa Rosa
// pricing.js: ticket prices, discounts, points and tiers
//
// The server ALWAYS calculates prices itself. It never trusts a
// price sent by the browser.
//
// FR-16: total = Σ(base price × seat-type multiplier)
//                − membership discount − promo discount
//        rounded to 2 decimals, one promo code per booking.
// FR-35: 1 membership point per ₱10 spent; the tier upgrades
//        automatically when its minimum points are reached.
// =========================================================

const SEAT_MULTIPLIER = { standard: 1, premium: 1.3 };

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

function seatPrice(basePrice, seatType) {
    return round2(basePrice * (SEAT_MULTIPLIER[seatType] || 1));
}

// seatPrices: array of numbers; tierPct / promoPct: e.g. 5 means 5%
function computeTotal({ seatPrices, tierPct = 0, promoPct = 0 }) {
    const subtotal = round2(seatPrices.reduce((sum, p) => sum + p, 0));
    const membershipDiscount = round2(subtotal * tierPct / 100);
    const promoDiscount = round2((subtotal - membershipDiscount) * promoPct / 100);
    const total = round2(subtotal - membershipDiscount - promoDiscount);
    return { subtotal, membership_discount: membershipDiscount, promo_discount: promoDiscount, total };
}

function pointsFor(amountSpent) {
    return Math.floor(amountSpent / 10);
}

// tiers: [{ tier_id, min_points }]; returns the highest tier the points reach
function tierFor(points, tiers) {
    return [...tiers]
        .sort((a, b) => b.min_points - a.min_points)
        .find((t) => points >= t.min_points) || null;
}

// Adds (or removes, if negative) points and moves the customer to the right tier.
// Must be called inside a transaction (client = the transaction's connection).
async function updateMembership(client, customerId, pointsDelta) {
    if (!customerId || !pointsDelta) return;
    const { rows } = await client.query(
        `UPDATE customers SET points = GREATEST(0, points + $2)
         WHERE customer_id = $1 RETURNING points`, [customerId, pointsDelta]);
    if (!rows[0]) return;
    const tiers = (await client.query('SELECT tier_id, min_points FROM membership_tiers')).rows;
    const tier = tierFor(rows[0].points, tiers);
    if (tier) await client.query('UPDATE customers SET tier_id = $2 WHERE customer_id = $1', [customerId, tier.tier_id]);
}

module.exports = { SEAT_MULTIPLIER, round2, seatPrice, computeTotal, pointsFor, tierFor, updateMembership };
