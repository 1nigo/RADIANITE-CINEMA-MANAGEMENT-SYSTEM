/* =========================================================
   OWNER: Developer 1 · Jhon Matthew Bitangcor (Back-end / API)
   data.js: every piece of data the UI shows.

   All data is EMPTY except the dummy movie list.
   When the REST API is ready, fill these from /api/v1
   (endpoints listed in SRS Section 7.3) instead of
   hard-coding them.
   ========================================================= */

/* ---------- Settings (business rules from the SRS) ---------- */
const CONFIG = {
  seatHoldMinutes: 5,        // FR-11
  maxSeats: 8,               // FR-11
  cancelHours: 2,            // FR-21
  reorderLevel: 10,          // FR-27 default
  prices: { standard: 350, premium: 450 },
  rows: 'ABCDEFGH', seatsPerRow: 12, aisleAfter: 6, premiumRows: 'GH',
};

/* ---------- Dummy movies (kept for layout) ----------
   Replace with GET /api/v1/movies. Posters are CSS gradients,
   not real artwork. */
const MOVIES = [
  {id:1,title:'Neon Horizon',genre:['Sci-Fi','Action'],rate:'PG',mins:128,score:8.4,status:'now',aud:'Cinema 1',
   g:'linear-gradient(160deg,#2A0F5C,#7C3AED 55%,#F97316)',times:['10:30','13:45','17:00','20:15'],
   syn:'A courier racing across a city of light discovers that the signal she carries could switch off the sun-grid for good.'},
  {id:2,title:'The Last Lantern',genre:['Drama','Fantasy'],rate:'G',mins:112,score:7.9,status:'now',aud:'Cinema 2',
   g:'linear-gradient(160deg,#7C2D12,#EA580C 50%,#FDBA74)',times:['11:00','14:10','18:30'],
   syn:'In a village where every lantern holds a memory, a young keeper must decide which ones to let go before the winter festival.'},
  {id:3,title:'Echoes of Mars',genre:['Sci-Fi','Thriller'],rate:'R-13',mins:134,score:8.1,status:'now',aud:'Cinema 3',
   g:'linear-gradient(160deg,#1F1535,#9A3412 55%,#F97316)',times:['12:15','15:40','19:05','22:10'],
   syn:'Six months into a quiet research mission, the crew starts receiving messages from a base that was abandoned years ago.'},
  {id:4,title:'Paper Kingdoms',genre:['Animation','Family'],rate:'G',mins:96,score:7.6,status:'now',aud:'Cinema 2',
   g:'linear-gradient(160deg,#6D28D9,#A78BFA 55%,#FED7AA)',times:['10:00','12:30','15:00'],
   syn:'Two siblings fold their way into a world made entirely of origami, where one wrong crease could tear everything apart.'},
  {id:5,title:'Midnight Circuit',genre:['Action','Crime'],rate:'R-16',mins:121,score:7.8,status:'now',aud:'Cinema 4',
   g:'linear-gradient(160deg,#0F0A1F,#4A1D96 50%,#C2410C)',times:['16:20','19:30','22:30'],
   syn:'A retired street racer gets one last job: drive a stolen prototype across Metro Manila before sunrise.'},
  {id:6,title:'Tidebreaker',genre:['Adventure','Drama'],rate:'PG',mins:117,score:7.4,status:'now',aud:'Cinema 1',
   g:'linear-gradient(160deg,#4C1D95,#F97316 70%,#FFEDD5)',times:['11:20','14:30'],
   syn:'A fisherman\'s daughter sails into the storm season to find the island her father swore was real.'},
  {id:7,title:'Starfall Academy',genre:['Fantasy','Family'],rate:'G',mins:105,score:0,status:'soon',release:'Dec 18',aud:'Cinema 2',
   g:'linear-gradient(160deg,#312E81,#7C3AED 50%,#FB923C)',
   syn:'At a school for young astronomers, the stars themselves start disappearing one by one.'},
  {id:8,title:'Quiet Orbit',genre:['Drama','Sci-Fi'],rate:'PG',mins:110,score:0,status:'soon',release:'Jan 8',aud:'Cinema 3',
   g:'linear-gradient(160deg,#1E1B4B,#6D28D9 60%,#FDBA74)',
   syn:'An astronaut alone on a space station learns to talk to Earth again through a child\'s radio.'},
];

/* ---------- Empty data (to be filled by the API) ---------- */
// GET /api/v1/screenings/{id}/seats  → seat codes, e.g. 'A3'
let SEAT_STATUS = { booked: [], held: [] };

// GET /api/v1/screenings
// shape: {movieId, aud, time, end, price, booked, cap}
let SCREENINGS = [];

// GET /api/v1/bookings (the logged-in customer's own)
// shape: {ref, movieId, date, time, seats:[], status:'Confirmed'|'Used'|'Cancelled', amount}
let BOOKINGS = [];

// POST /api/v1/tickets/{reference}/validate
// shape: {ref, movieId, time, aud, seats:[], status:'valid'|'used', usedAt}
let TICKETS = [];

// GET /api/v1/customers?q=
// shape: {name, email, phone, tier, points}
let CUSTOMERS = [];

// GET /api/v1/fb-items
// shape: {id, n, c:'Popcorn'|'Drinks'|'Snacks'|'Combos', p, cost, stock, ic}
let FB_ITEMS = [];

// GET /api/v1/suppliers   shape: {name, contact, supplies}
let SUPPLIERS = [];

// GET /api/v1/promotions  shape: {code, pct, from, to, active}
let PROMOS = [];

// Membership tiers         shape: {name, minPoints, pct}
let TIERS = [];

// Staff accounts           shape: {n, e, r:'Staff'|'Admin', s:'Active'|'Disabled'}
let STAFF = [];

// GET /api/v1/reports/feedback  shape: {movieId, rating, comment}
let FEEDBACK = [];

// GET /api/v1/users/me
let USER = { name: '', email: '', phone: '', tier: '', points: 0, nextTierPoints: 0, discountPct: 0 };

// GET /api/v1/reports/sales and /reports/food-cost
let STATS = {
  ticketSales: 0, ticketsSold: 0, occupancyPct: 0, fbRevenue: 0,
  week: [0, 0, 0, 0, 0, 0, 0],          // Mon–Sun ticket revenue
  fbMonthRevenue: 0, fbMonthCost: 0,
  avgRating: 0, reviewCount: 0,
};

//hello
