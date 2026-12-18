// =========================================================
// OWNER: Developer 1 · Jhon Matthew Bitangcor
// movies.js: movie catalogue (Module 1: FR-01 to FR-03, FR-06, FR-07)
//
//   GET   /movies               Public  list (filters: status, genre, title, date)
//   GET   /movies/search-tmdb   Admin   search TMDB before importing
//   GET   /movies/:id           Public  one movie and its showtimes
//   POST  /movies               Admin   add from TMDB (tmdb_id) or manually
//   PATCH /movies/:id           Admin   edit, archive or restore
// =========================================================
const router = require('express').Router();
const { query } = require('../db');
const { ApiError, handle, requireFields, paging, list, dateParam } = require('../utils/http');
const { optionalAuth, requireAuth, requireRole } = require('../middleware/auth');
const tmdb = require('../services/tmdb');

const STATUSES = ['now_showing', 'coming_soon', 'archived'];
const RATINGS = ['G', 'PG', 'R-13', 'R-16', 'R-18'];

// Showtimes for the given movies on one day (Asia/Manila), earliest first
async function showtimesFor(movieIds, day) {
    if (!movieIds.length) return {};
    const { rows } = await query(
        `SELECT s.screening_id, s.movie_id, s.start_time, s.end_time, s.base_price, a.name AS auditorium
         FROM screenings s JOIN auditoriums a ON a.auditorium_id = s.auditorium_id
         WHERE s.movie_id = ANY($1) AND s.status = 'scheduled'
           AND (s.start_time AT TIME ZONE 'Asia/Manila')::date = $2::date
         ORDER BY s.start_time`, [movieIds, day]);
    const byMovie = {};
    for (const r of rows) (byMovie[r.movie_id] ||= []).push(r);
    return byMovie;
}

// ---------- list (FR-06, FR-07) ----------
router.get('/movies', optionalAuth, handle(async (req, res) => {
    const pg = paging(req);
    const isAdmin = req.user?.role === 'admin';
    const where = [];
    const params = [];

    const status = req.query.status;
    if (status && status !== 'all') {
        if (!STATUSES.includes(status)) throw new ApiError(400, 'VALIDATION_ERROR', 'Unknown status filter.');
        if (status === 'archived' && !isAdmin) throw new ApiError(403, 'FORBIDDEN', 'Only admins can see archived movies.');
        params.push(status); where.push(`status = $${params.length}`);
    } else if (!isAdmin || status !== 'all') {
        where.push(`status <> 'archived'`);                // archived movies are hidden from customers (FR-03)
    }
    if (req.query.genre) { params.push(req.query.genre); where.push(`$${params.length} = ANY(genres)`); }
    if (req.query.title) { params.push(`%${req.query.title}%`); where.push(`title ILIKE $${params.length}`); }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = (await query(`SELECT count(*)::int AS n FROM movies ${whereSql}`, params)).rows[0].n;
    params.push(pg.limit, pg.offset);
    const { rows } = await query(
        `SELECT * FROM movies ${whereSql}
         ORDER BY CASE status WHEN 'now_showing' THEN 0 WHEN 'coming_soon' THEN 1 ELSE 2 END, title
         LIMIT $${params.length - 1} OFFSET $${params.length}`, params);

    // With ?date=YYYY-MM-DD each movie gets that day's showtimes, sorted by showtime (FR-07)
    const day = dateParam(req.query.date, 'date');
    if (day) {
        const times = await showtimesFor(rows.map((m) => m.movie_id), day);
        rows.forEach((m) => { m.showtimes = times[m.movie_id] || []; });
        rows.sort((a, b) => (a.showtimes[0]?.start_time || 8.64e15) - (b.showtimes[0]?.start_time || 8.64e15));
    }
    res.json(list(rows, total, pg));
}));

// ---------- TMDB search (admin, before importing) ----------
router.get('/movies/search-tmdb', requireAuth, requireRole('admin'), handle(async (req, res) => {
    const text = String(req.query.q || '').trim();
    if (!text) throw new ApiError(400, 'VALIDATION_ERROR', 'Type a movie title or TMDB ID.');
    const results = await tmdb.searchMovies(text);
    const ids = results.map((r) => r.tmdb_id);
    const existing = ids.length ? (await query('SELECT tmdb_id FROM movies WHERE tmdb_id = ANY($1)', [ids])).rows.map((r) => r.tmdb_id) : [];
    res.json({ data: results.map((r) => ({ ...r, already_added: existing.includes(r.tmdb_id) })) });
}));

// ---------- one movie with its upcoming showtimes ----------
router.get('/movies/:id', optionalAuth, handle(async (req, res) => {
    const { rows } = await query('SELECT * FROM movies WHERE movie_id = $1', [parseInt(req.params.id, 10) || 0]);
    const movie = rows[0];
    if (!movie || (movie.status === 'archived' && req.user?.role !== 'admin')) {
        throw new ApiError(404, 'NOT_FOUND', 'Movie not found.');
    }
    const times = await query(
        `SELECT s.screening_id, s.start_time, s.end_time, s.base_price, a.name AS auditorium
         FROM screenings s JOIN auditoriums a ON a.auditorium_id = s.auditorium_id
         WHERE s.movie_id = $1 AND s.status = 'scheduled' AND s.start_time > now()
           AND s.start_time < now() + interval '7 days'
         ORDER BY s.start_time`, [movie.movie_id]);
    movie.showtimes = times.rows;
    res.json({ data: movie });
}));

// ---------- add a movie (FR-01 from TMDB, FR-02 manually) ----------
router.post('/movies', requireAuth, requireRole('admin'), handle(async (req, res) => {
    let movie;
    if (req.body.tmdb_id) {
        const tmdbId = parseInt(req.body.tmdb_id, 10);
        const exists = await query('SELECT movie_id FROM movies WHERE tmdb_id = $1', [tmdbId]);
        if (exists.rowCount) throw new ApiError(409, 'MOVIE_EXISTS', 'This movie is already in the catalogue.');
        movie = { ...(await tmdb.getMovieDetails(tmdbId)), source: 'tmdb' };
    } else {
        requireFields(req.body, ['title', 'duration_min']);
        movie = {
            tmdb_id: null,
            title: String(req.body.title).trim(),
            synopsis: req.body.synopsis || '',
            duration_min: parseInt(req.body.duration_min, 10),
            genres: Array.isArray(req.body.genres) ? req.body.genres : String(req.body.genres || '').split(',').map((g) => g.trim()).filter(Boolean),
            age_rating: RATINGS.includes(req.body.age_rating) ? req.body.age_rating : 'G',
            score: req.body.score ? Number(req.body.score) : null,
            release_date: req.body.release_date || null,
            poster_url: req.body.poster_url || null,
            source: 'manual',
        };
        if (!(movie.duration_min > 0)) throw new ApiError(400, 'VALIDATION_ERROR', 'Runtime must be a number of minutes.');
    }
    const future = movie.release_date && new Date(movie.release_date) > new Date();
    const status = STATUSES.includes(req.body.status) ? req.body.status : (future ? 'coming_soon' : 'now_showing');

    const { rows } = await query(
        `INSERT INTO movies (tmdb_id, title, synopsis, duration_min, poster_url, genres, age_rating, score, release_date, status, source)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
        [movie.tmdb_id, movie.title, movie.synopsis, movie.duration_min, movie.poster_url, movie.genres,
            movie.age_rating, movie.score, movie.release_date, status, movie.source]);
    res.status(201).json({ data: rows[0] });
}));

// ---------- edit / archive / restore (FR-03) ----------
// Editing a TMDB movie marks it as "manual", so a later TMDB import can never overwrite it (FR-02).
router.patch('/movies/:id', requireAuth, requireRole('admin'), handle(async (req, res) => {
    const id = parseInt(req.params.id, 10) || 0;
    const found = await query('SELECT * FROM movies WHERE movie_id = $1', [id]);
    if (!found.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Movie not found.');

    const fields = { title: 'title', synopsis: 'synopsis', duration_min: 'duration_min', poster_url: 'poster_url',
        genres: 'genres', age_rating: 'age_rating', score: 'score', release_date: 'release_date', status: 'status' };
    const sets = [];
    const params = [id];
    for (const [key, col] of Object.entries(fields)) {
        if (req.body[key] === undefined) continue;
        let v = req.body[key];
        if (key === 'status' && !STATUSES.includes(v)) throw new ApiError(400, 'VALIDATION_ERROR', 'Unknown status.');
        if (key === 'age_rating' && !RATINGS.includes(v)) throw new ApiError(400, 'VALIDATION_ERROR', 'Unknown age rating.');
        if (key === 'genres' && !Array.isArray(v)) v = String(v).split(',').map((g) => g.trim()).filter(Boolean);
        if (key === 'duration_min' && !(parseInt(v, 10) > 0)) throw new ApiError(400, 'VALIDATION_ERROR', 'Runtime must be a number of minutes.');
        params.push(v);
        sets.push(`${col} = $${params.length}`);
    }
    if (!sets.length) throw new ApiError(400, 'VALIDATION_ERROR', 'Nothing to update.');
    const onlyStatus = sets.length === 1 && req.body.status !== undefined;
    if (!onlyStatus) sets.push(`source = 'manual'`);

    const { rows } = await query(`UPDATE movies SET ${sets.join(', ')} WHERE movie_id = $1 RETURNING *`, params);
    res.json({ data: rows[0] });
}));

module.exports = router;
