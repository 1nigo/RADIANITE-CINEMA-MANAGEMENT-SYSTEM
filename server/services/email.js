// =========================================================
// OWNER: Developer 2 · Paul Justin Santa Rosa
// email.js: sends e-tickets through the Resend API (SRS 7.2.3, FR-19)
//
// The key lives in .env as RESEND_API_KEY. Without a key, emails are
// skipped (status "skipped") and everything else still works.
//
// If sending fails, the booking stays confirmed. The email is marked
// "failed" and retried up to 3 times, 5 minutes apart (retryFailedEmails,
// run every minute by server.js). The e-ticket is always available in
// My Account anyway.
//
// Note: on Resend's free plan without your own domain, you can only send
// to the email address you signed up with.
// =========================================================
const QRCode = require('qrcode');
const { query } = require('../db');

const MAX_ATTEMPTS = 3;

async function send({ to, subject, html, attachments }) {
    const key = process.env.RESEND_API_KEY;
    if (!key) return 'skipped';
    const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({
            from: process.env.EMAIL_FROM || 'Radianite Cinemas <onboarding@resend.dev>',
            to: [to], subject, html, attachments,
        }),
        signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`Resend answered ${res.status}: ${await res.text()}`);
    return 'sent';
}

async function bookingDetails(bookingId) {
    const { rows } = await query(
        `SELECT b.booking_id, b.reference_code, b.total_amount, b.status, b.email_attempts,
                u.email, u.full_name, m.title, a.name AS auditorium, s.start_time,
                (SELECT string_agg(st.row_label || st.seat_number, ', ' ORDER BY st.row_label, st.seat_number)
                 FROM tickets t JOIN screening_seats ss ON ss.screening_seat_id = t.screening_seat_id
                 JOIN seats st ON st.seat_id = ss.seat_id WHERE t.booking_id = b.booking_id) AS seats
         FROM bookings b
         JOIN customers c ON c.customer_id = b.customer_id JOIN users u ON u.user_id = c.user_id
         JOIN screenings s ON s.screening_id = b.screening_id
         JOIN movies m ON m.movie_id = s.movie_id JOIN auditoriums a ON a.auditorium_id = s.auditorium_id
         WHERE b.booking_id = $1`, [bookingId]);
    return rows[0];
}

const when = (d) => d.toLocaleString('en-PH', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Asia/Manila' });
const peso = (n) => `₱${Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;

function layout(title, body) {
    return `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#1F1535">
        <div style="background:#4A1D96;color:#fff;padding:20px 24px;border-bottom:4px solid #F97316">
            <div style="letter-spacing:4px;font-weight:bold">RADIANITE</div>
            <div style="font-size:22px;margin-top:6px">${title}</div>
        </div>
        <div style="padding:20px 24px;border:1px solid #E7DFF6;border-top:0">${body}</div>
    </div>`;
}

// E-ticket after payment. Never throws: the booking is already confirmed.
async function sendTicketEmail(bookingId) {
    let b;
    try {
        b = await bookingDetails(bookingId);
        if (!b) return;   // walk-in without a customer account: no email
        const png = await QRCode.toBuffer(b.reference_code, { width: 300, margin: 1 });
        const html = layout('Your e-ticket', `
            <p>Hi ${b.full_name}, your booking is confirmed.</p>
            <table style="width:100%;font-size:14px;line-height:1.8">
                <tr><td><b>Movie</b></td><td>${b.title}</td></tr>
                <tr><td><b>When</b></td><td>${when(b.start_time)}</td></tr>
                <tr><td><b>Cinema</b></td><td>${b.auditorium}</td></tr>
                <tr><td><b>Seats</b></td><td>${b.seats}</td></tr>
                <tr><td><b>Paid</b></td><td>${peso(b.total_amount)}</td></tr>
            </table>
            <p style="font-size:24px;letter-spacing:3px;color:#4A1D96;font-weight:bold;text-align:center">${b.reference_code}</p>
            <p style="text-align:center">Show the attached QR code (or this reference) at the entrance.</p>
            <p style="font-size:12px;color:#625A78">You can cancel up to 2 hours before showtime from My Account.</p>`);
        const status = await send({
            to: b.email, subject: `Your Radianite e-ticket: ${b.title} (${b.reference_code})`, html,
            attachments: [{ filename: `${b.reference_code}.png`, content: png.toString('base64') }],
        });
        await query(
            `UPDATE bookings SET email_status = $2, email_attempts = email_attempts + 1, email_last_try = now() WHERE booking_id = $1`,
            [bookingId, status]);
    } catch (err) {
        console.error(`E-ticket email for booking ${bookingId} failed:`, err.message);
        await query(
            `UPDATE bookings SET email_status = 'failed', email_attempts = email_attempts + 1, email_last_try = now() WHERE booking_id = $1`,
            [bookingId]).catch(() => {});
    }
}

// Cancellation notice. Never throws.
async function sendCancellationEmail(bookingId) {
    try {
        const b = await bookingDetails(bookingId);
        if (!b) return;
        await send({
            to: b.email, subject: `Booking cancelled: ${b.title} (${b.reference_code})`,
            html: layout('Booking cancelled', `
                <p>Hi ${b.full_name}, your booking <b>${b.reference_code}</b> for <b>${b.title}</b>
                on ${when(b.start_time)} was cancelled.</p>
                <p>Seats ${b.seats} were released. A refund of ${peso(b.total_amount)} was recorded.</p>`),
        });
    } catch (err) {
        console.error(`Cancellation email for booking ${bookingId} failed:`, err.message);
    }
}

// Runs every minute: retries failed e-tickets (max 3 tries, 5 minutes apart)
async function retryFailedEmails() {
    const { rows } = await query(
        `SELECT booking_id FROM bookings
         WHERE status = 'confirmed' AND email_status IN ('pending', 'failed') AND email_attempts < $1
           AND (email_last_try IS NULL OR email_last_try < now() - interval '5 minutes')
         LIMIT 20`, [MAX_ATTEMPTS]);
    for (const r of rows) await sendTicketEmail(r.booking_id);
}

module.exports = { sendTicketEmail, sendCancellationEmail, retryFailedEmails };
