// =========================================================
// OWNER: Developer 2 · Paul Justin Santa Rosa
// pricing.test.js: unit tests for the price rules (SRS 5.3: Jest for pricing)
// Run: npm test
// =========================================================
const { seatPrice, computeTotal, pointsFor, tierFor, round2 } = require('../server/services/pricing');

describe('seat prices', () => {
    test('standard seat costs the base price', () => {
        expect(seatPrice(350, 'standard')).toBe(350);
    });
    test('premium seat costs base × 1.3', () => {
        expect(seatPrice(350, 'premium')).toBe(455);
    });
});

describe('total = seats − membership discount − promo discount (FR-16)', () => {
    test('no discounts', () => {
        expect(computeTotal({ seatPrices: [350, 455] })).toEqual({
            subtotal: 805, membership_discount: 0, promo_discount: 0, total: 805,
        });
    });
    test('membership first, then promo on what is left', () => {
        // 700 − 5% (35) = 665; 665 − 10% (66.50) = 598.50
        expect(computeTotal({ seatPrices: [350, 350], tierPct: 5, promoPct: 10 })).toEqual({
            subtotal: 700, membership_discount: 35, promo_discount: 66.5, total: 598.5,
        });
    });
    test('always rounded to 2 decimals', () => {
        const t = computeTotal({ seatPrices: [333.33], tierPct: 7, promoPct: 3 });
        expect(round2(t.total)).toBe(t.total);
        expect(t.total).toBeCloseTo(333.33 * 0.93 * 0.97, 1);
    });
});

describe('membership (FR-35)', () => {
    const tiers = [
        { tier_id: 1, name: 'Bronze', min_points: 0 },
        { tier_id: 2, name: 'Silver', min_points: 1000 },
        { tier_id: 3, name: 'Gold', min_points: 2000 },
    ];
    test('1 point per ₱10 spent, rounded down', () => {
        expect(pointsFor(665)).toBe(66);
        expect(pointsFor(9.99)).toBe(0);
    });
    test('tier follows the points', () => {
        expect(tierFor(0, tiers).name).toBe('Bronze');
        expect(tierFor(999, tiers).name).toBe('Bronze');
        expect(tierFor(1000, tiers).name).toBe('Silver');
        expect(tierFor(2500, tiers).name).toBe('Gold');
    });
});
