/**
 * GET /api/boxscore?m=<token> — one game's quarter scores and player stats.
 *
 * Fetched on demand and stored nowhere. Basketball Connect's public stats
 * carry the full names of every player in the match, the other club's
 * included, and this site has no login. So the function trims before it
 * forwards: ids and registration details never leave the server, and names
 * only do for competitions marked `playerNames: true` in club.config.mjs.
 *
 * The token is "<competition>.<our team id>.<match id>". The match is looked
 * up through our own team's fixtures first, so this cannot be used to read
 * games the club is not in.
 */

import { CLUB } from '../lib/club.config.mjs';
import { fetchTeamsMatches, fetchPeriods, fetchPlayerStats, rowsFrom, toPlayer, parseToken }
  from '../lib/basketball-connect.mjs';

export const config = { path: '/api/boxscore' };

const json = (status, body, cache) => new Response(JSON.stringify(body), {
  status,
  headers: {
    'Content-Type': 'application/json',
    'Cache-Control': 'public, max-age=0, must-revalidate',
    ...(cache ? { 'Netlify-CDN-Cache-Control': cache } : {}),
  },
});

const ENDED = /end|final|complete|finish/i;

export default async (req) => {
  const comps = CLUB.competitions || [];
  const t = parseToken(new URL(req.url).searchParams.get('m'), comps);
  if (!t) return json(400, { error: 'Unknown match.' });
  const comp = comps[t.ci];

  let match;
  try {
    const rounds = await fetchTeamsMatches(comp.key, [t.teamId]);
    match = rowsFrom(rounds, { comp: comp.label, ci: t.ci, clubMatch: CLUB.match || CLUB.name })
      .find((r) => r.id === t.matchId);
  } catch (e) {
    return json(502, { error: 'Basketball Connect is not responding.' });
  }
  if (!match) return json(404, { error: 'That game is not one of ours.' });

  const [periods, stats] = await Promise.all([
    fetchPeriods(match.id).catch(() => []),
    fetchPlayerStats(comp.key, match.id).catch(() => null),
  ]);

  const showNames = comp.playerNames === true;
  const side = (teamId) => (stats || []).filter((r) => r.teamId === teamId)
    .map((r) => toPlayer(r, showNames))
    .sort((a, b) => b.pts - a.pts || (Number(a.shirt) || 999) - (Number(b.shirt) || 999));
  const home = side(match.hid), away = side(match.aid);
  const all = home.concat(away);

  // A column nobody recorded anything in is noise. Points always show.
  const has = (f) => all.some((p) => (typeof p[f] === 'object' ? p[f].att > 0 : p[f] > 0));

  // Player points are only as complete as the scorer was. Adding them up
  // against the scoreboard is the one check there is.
  const ended = !!match.status && ENDED.test(match.status);
  const adds = (players, official) =>
    !ended || official == null || !players.length ? null
      : players.reduce((n, p) => n + p.pts, 0) === official;

  return json(200, {
    match,
    periods,
    names: showNames,
    stats_available: stats !== null,
    columns: { fg: has('fg'), three: has('three'), ft: has('ft'), fouls: has('fouls') },
    home: { name: match.home, players: home, adds_up: adds(home, match.hs) },
    away: { name: match.away, players: away, adds_up: adds(away, match.as) },
  }, ended ? 'public, s-maxage=300' : 'public, s-maxage=20');
};
