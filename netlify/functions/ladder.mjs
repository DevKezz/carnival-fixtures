/**
 * GET /api/ladder?d=<competition>.<division id> — one division's ladder.
 *
 * The competition number and the division id both come from the fixtures list
 * (`ci` and `did` on each match). Stores nothing; the CDN holds each answer for
 * five minutes, so a ladder changes at most that long after a game ends and
 * however many members look at it Basketball Connect is asked once.
 */

import { CLUB } from '../lib/club.config.mjs';
import { fetchLadder, toLadder, parseDivision } from '../lib/basketball-connect.mjs';

export const config = { path: '/api/ladder' };

const json = (status, body, cache) => new Response(JSON.stringify(body), {
  status,
  headers: {
    'Content-Type': 'application/json',
    'Cache-Control': 'public, max-age=0, must-revalidate',
    ...(cache ? { 'Netlify-CDN-Cache-Control': cache } : {}),
  },
});

export default async (req) => {
  const comps = CLUB.competitions || [];
  const d = parseDivision(new URL(req.url).searchParams.get('d'), comps);
  if (!d) return json(400, { error: 'Unknown division.' });

  let raw;
  try { raw = await fetchLadder(comps[d.ci].key, d.divisionId); }
  catch { return json(502, { error: 'Basketball Connect is not responding.' }); }

  return json(200, { at: new Date().toISOString(), ...toLadder(raw, CLUB.match || CLUB.name) },
              'public, s-maxage=300, stale-while-revalidate=1800');
};
