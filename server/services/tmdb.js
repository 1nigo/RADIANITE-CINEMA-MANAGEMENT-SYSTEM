// =========================================================
// OWNER: Developer 1 · Jhon Matthew Bitangcor
// tmdb.js: talks to the TMDB API (SRS 7.2.1)
//
// Only the server calls TMDB. The key lives in .env as TMDB_API_KEY.
// Both kinds of TMDB key work: the short "API Key (v3)" or the long
// "API Read Access Token".
//
// If TMDB is down or not set up, these functions throw a clear error
// and the admin can still add the movie manually (FR-02).
// =========================================================
const { ApiError } = require('../utils/http');

const BASE = 'https://api.themoviedb.org/3';
const IMAGE_BASE = 'https://image.tmdb.org/t/p/w500';

// TMDB gives US certifications; we convert them to MTRCB ratings.
const RATING_MAP = { 'G': 'G', 'PG': 'PG', 'PG-13': 'R-13', 'R': 'R-16', 'NC-17': 'R-18' };

async function tmdbGet(path, params = {}) {
    const key = process.env.TMDB_API_KEY;
    if (!key) {
        throw new ApiError(503, 'TMDB_NOT_CONFIGURED', 'TMDB is not set up yet. You can add the movie manually.');
    }
    const url = new URL(BASE + path);
    const headers = { accept: 'application/json' };
    if (key.length > 40) headers.authorization = `Bearer ${key}`;   // read access token
    else url.searchParams.set('api_key', key);                       // v3 API key
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

    let res;
    try {
        res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
    } catch {
        throw new ApiError(502, 'TMDB_UNAVAILABLE', 'TMDB unavailable. You can add the movie manually.');
    }
    if (res.status === 404) throw new ApiError(404, 'TMDB_NOT_FOUND', 'No movie with that TMDB ID.');
    if (!res.ok) throw new ApiError(502, 'TMDB_UNAVAILABLE', 'TMDB unavailable. You can add the movie manually.');
    return res.json();
}

// Search by title, or by TMDB ID if the text is a number.
async function searchMovies(text) {
    if (/^\d+$/.test(text.trim())) {
        try {
            return [summary(await tmdbGet(`/movie/${text.trim()}`))];
        } catch (err) {
            if (err.code === 'TMDB_NOT_FOUND') return [];
            throw err;
        }
    }
    const data = await tmdbGet('/search/movie', { query: text, include_adult: 'false', language: 'en-US' });
    return (data.results || []).slice(0, 10).map(summary);
}

function summary(m) {
    return {
        tmdb_id: m.id,
        title: m.title,
        release_date: m.release_date || null,
        poster_url: m.poster_path ? IMAGE_BASE + m.poster_path : null,
        overview: m.overview || '',
    };
}

// Full details used when importing a movie (FR-01).
async function getMovieDetails(tmdbId) {
    const m = await tmdbGet(`/movie/${tmdbId}`, { append_to_response: 'release_dates', language: 'en-US' });
    let rating = 'PG';
    const us = (m.release_dates?.results || []).find((r) => r.iso_3166_1 === 'US');
    const cert = us?.release_dates?.map((d) => d.certification).find((c) => c);
    if (cert && RATING_MAP[cert]) rating = RATING_MAP[cert];

    return {
        tmdb_id: m.id,
        title: m.title,
        synopsis: m.overview || '',
        duration_min: m.runtime || 120,
        genres: (m.genres || []).map((g) => g.name),
        age_rating: rating,
        score: m.vote_average ? Math.round(m.vote_average * 10) / 10 : null,
        release_date: m.release_date || null,
        poster_url: m.poster_path ? IMAGE_BASE + m.poster_path : null,
    };
}

module.exports = { searchMovies, getMovieDetails };
