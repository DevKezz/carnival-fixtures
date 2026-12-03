/**
 * GET /api/fixtures — every Southern Tigers match in the configured
 * Basketball Connect competitions, as JSON for the page.
 *
 * No database and no secrets. Netlify's CDN caches the answer for ten minutes,
 * so however many members open the site, Basketball Connect is asked at most
 * once per ten minutes per competition.
 */

import { CLUB } from '../lib/club.config.mjs';
import { readCompetition } from '../lib/basketball-connect.mjs';

export const config = { path: '/api/fixtures' };

const json = (status, body, cache) => new Response(JSON.stringify(body), {
  status,
  headers: {
    'Content-Type': 'application/json',
    'Cache-Control': 'public, max-age=0, must-revalidate',
    ...(cache ? { 'Netlify-CDN-Cache-Control': cache } : {}),
  },
});

export default async () => {
  // Keep each competition's position in the config: the page hands it back
  // when it asks for a live score or a box score.
  const comps = (CLUB.competitions || []).map((c, ci) => ({ ...c, ci })).filter((c) => c.key && c.key.trim());
  if (!comps.length) {
    return json(200, { club: CLUB.name, setup_needed: true, competitions: [], matches: [] });
  }

  const deadline = Date.now() + 7000;
  const results = await Promise.all(
    comps.map((c) => readCompetition(c, CLUB.match || CLUB.name, deadline, c.ci)
      .catch((e) => ({ label: c.label, ok: false, rows: [], error: String(e.message || e) }))));

  const seen = new Set();
  const matches = results.flatMap((r) => r.rows)
    .filter((m) => !seen.has(m.id) && seen.add(m.id))
    .sort((a, b) => String(a.start).localeCompare(String(b.start)));

  const body = {
    club: CLUB.name,
    generated_at: new Date().toISOString(),
    competitions: results.map(({ label, ok, partial, error, rows }) =>
      ({ label, ok, partial: !!partial, error: error || null, matches: rows.length })),
    matches,
    finals: results.flatMap((r) => r.finals || []).sort((a, b) => String(a.start).localeCompare(String(b.start))),
  };

  // Nothing readable at all: say so, and do not let the CDN keep the failure.
  if (results.every((r) => !r.ok)) return json(502, body);

  const clean = results.every((r) => r.ok && !r.partial);
  return json(200, body, clean
    ? 'public, s-maxage=600, stale-while-revalidate=3600'
    : 'public, s-maxage=120');
};
