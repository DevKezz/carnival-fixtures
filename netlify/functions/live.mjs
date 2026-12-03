/**
 * GET /api/live?m=<token>,<token>… — the current score of games in progress.
 *
 * The fixtures list is cached for ten minutes, which is fine for a draw and
 * useless for a game being played. The page asks this instead, every thirty
 * seconds, and only for games inside their playing window. It reads just the
 * teams involved (about 20 KB each) rather than the whole competition, and the
 * CDN holds each answer for twenty seconds — so a crowd watching the same
 * games costs Basketball Connect the same as one person.
 *
 * A token is "<competition>.<our team id>.<match id>", all taken from the
 * fixtures list. Anything that is not one of the club's own matches is dropped.
 */

import { CLUB } from '../lib/club.config.mjs';
import { fetchTeamsMatches, fetchPeriods, rowsFrom, parseToken } from '../lib/basketball-connect.mjs';

export const config = { path: '/api/live' };

const json = (status, body, cache) => new Response(JSON.stringify(body), {
  status,
  headers: {
    'Content-Type': 'application/json',
    'Cache-Control': 'public, max-age=0, must-revalidate',
    ...(cache ? { 'Netlify-CDN-Cache-Control': cache } : {}),
  },
});

const MAX = 16;

export default async (req) => {
  const comps = CLUB.competitions || [];
  const tokens = String(new URL(req.url).searchParams.get('m') || '').split(',')
    .map((t) => parseToken(t, comps)).filter(Boolean).slice(0, MAX);
  if (!tokens.length) return json(400, { error: 'No matches asked for.' });

  // One request per competition, covering every team asked about in it.
  const byComp = new Map();
  for (const t of tokens) {
    if (!byComp.has(t.ci)) byComp.set(t.ci, { teams: new Set(), matches: new Set() });
    byComp.get(t.ci).teams.add(t.teamId);
    byComp.get(t.ci).matches.add(t.matchId);
  }

  let failed = 0;
  const found = (await Promise.all([...byComp].map(async ([ci, want]) => {
    try {
      const rounds = await fetchTeamsMatches(comps[ci].key, [...want.teams]);
      return rowsFrom(rounds, { comp: comps[ci].label, ci, clubMatch: CLUB.match || CLUB.name })
        .filter((r) => want.matches.has(r.id));
    } catch { failed++; return []; }
  }))).flat();

  if (failed === byComp.size) return json(502, { error: 'Basketball Connect is not responding.' });

  // Period scores only for games that have actually started.
  const matches = await Promise.all(found.map(async (r) => {
    let periods = [];
    if (r.status && r.hs != null) { try { periods = await fetchPeriods(r.id); } catch { /* score still stands */ } }
    return { id: r.id, start: r.start, hs: r.hs, as: r.as, status: r.status, periods };
  }));

  return json(200, { at: new Date().toISOString(), matches }, 'public, s-maxage=20');
};
