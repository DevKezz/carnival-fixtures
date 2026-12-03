/**
 * Southern Tigers carnival fixtures — reading Basketball Connect (Squadi).
 *
 * Lifted from Koachify's club-wide fixtures reader, minus the database: this
 * site stores nothing, it reads the public livescore endpoints and hands the
 * club's matches straight to the page.
 *
 * The endpoints are public but undocumented and unsupported. Squadi can change
 * them without notice, so every failure here is reported, never thrown at the
 * page.
 */

const BC = 'https://api-basketball.squadi.com';
const UA = 'SouthernTigersCarnival/1.0 (carnival fixtures page)';

/* Strip punctuation FIRST so "Under-14" survives, then fold "Under 14" to "u14". */
const norm = (s) => String(s || '').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .replace(/\bunder\s*(\d+)/g, 'u$1')
  .trim();

const CLUB_NOISE = new Set(['basketball', 'association', 'assoc', 'club', 'inc',
                            'incorporated', 'sports', 'bc', 'ba', 'the']);

/** "Tigers" matches "U14B Southern Tigers 3" and "Tigers U12 team 5". */
export function isOurTeam(teamName, clubMatch) {
  const want = norm(clubMatch).split(' ').filter((w) => w && !CLUB_NOISE.has(w));
  if (!want.length) return false;
  const have = new Set(norm(teamName).split(' ').filter(Boolean));
  return want.every((w) => have.has(w));
}

/** "U14 Boys H/8" -> "U14 Boys"; "U23W A/1" -> "U23W" */
export function ageLabel(divisionName) {
  return String(divisionName || '').split('|')[0].replace(/\s+[A-Z]\/\d+$/, '').trim() || null;
}

const fDayLabel = new Intl.DateTimeFormat('en-AU', {
  timeZone: 'Australia/Adelaide', weekday: 'short', day: 'numeric', month: 'short',
});
/** "Thu 10 Dec" in Adelaide time. A carnival has days, not rounds. */
const dayLabel = (iso) => fDayLabel.format(new Date(iso)).replace(',', '');

async function bcGet(path, timeoutMs = 8000) {
  const res = await fetch(BC + path, {
    headers: { accept: 'application/json', 'user-agent': UA },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`Basketball Connect returned ${res.status}`);
  return res.json();
}

export const fetchDivisions = (key) =>
  bcGet(`/livescores/division?competitionKey=${encodeURIComponent(key)}`)
    .then((j) => (Array.isArray(j) ? j : j?.divisions || j?.result || j?.data || []));

export const fetchDivisionMatches = (key, divisionId) =>
  bcGet(`/livescores/round/matches?competitionId=${encodeURIComponent(key)}`
      + `&divisionId=${divisionId}&teamIds=&ignoreStatuses=[1]`, 5000)
    .then((j) => j?.rounds || []);

/** Every match in the competition in one request (no divisionId). */
export const fetchAllMatches = (key) =>
  bcGet(`/livescores/round/matches?competitionId=${encodeURIComponent(key)}`
      + `&teamIds=&ignoreStatuses=[1]`)
    .then((j) => j?.rounds || []);

/* A status that means the game did not happen. Basketball Connect still sends
   0:0 for these. */
const NOT_PLAYED = /postpon|cancel|abandon/i;

/**
 * When the game is scheduled. Once played, startTime becomes the moment the
 * clock actually started (7:55:37) and the slot moves to originalStartTime.
 * Prefer the slot, but only when the two are close — far apart means the match
 * was moved, and then startTime is the truth.
 */
function scheduledStart(m) {
  const a = Date.parse(m.startTime), o = Date.parse(m.originalStartTime);
  if (Number.isFinite(a) && Number.isFinite(o) && Math.abs(a - o) <= 45 * 60 * 1000) return m.originalStartTime;
  return m.startTime;
}

/** One Basketball Connect match as the page wants it, or null if not ours. */
export function toRow(m, round, { comp, ci, clubMatch, division }) {
  if (!m?.id || !m.startTime) return null;
  const home = m.team1?.name || null;
  const away = m.team2?.name || null;
  const ours = [home, away].filter((t) => t && isOurTeam(t, clubMatch));
  if (!ours.length) return null;

  /* An unplayed match comes back 0:0; the status is the only honest signal
     that a score means anything. */
  const played = !!m.matchStatus && !NOT_PLAYED.test(m.matchStatus);
  const n = (v) => { const x = Number(v); return Number.isFinite(x) ? x : null; };
  // The division name rides on the round, not the match.
  const divName = m.division?.name || round?.division?.name || division?.name || null;

  return {
    id: m.id,
    comp,
    did: m.divisionId ?? division?.id ?? null,   // for the team's ladder
    ci: ci ?? null,                 // which configured competition, for live and box score lookups
    hid: m.team1Id ?? null,
    aid: m.team2Id ?? null,
    division: divName,
    age: ageLabel(divName),
    start: scheduledStart(m),
    round: dayLabel(scheduledStart(m)),            // grouping key for the day picker
    stage: (m.isFinals || /final/i.test(round?.name || '')) ? (m.finalsAlias || 'Finals') : null,
    venue: m.venueCourt?.venue?.name || null,
    court: m.venueCourt?.courtNumber == null ? null : String(m.venueCourt.courtNumber),
    home, away,
    hs: played ? n(m.team1Score) : null,
    as: played ? n(m.team2Score) : null,
    ours,
    status: m.matchStatus || null,
  };
}

export function rowsFrom(rounds, ctx) {
  const out = [];
  for (const r of rounds || []) for (const m of r.matches || []) {
    const row = toRow(m, r, ctx);
    if (row) out.push(row);
  }
  return out;
}

/** "1" -> "1st", "2" -> "2nd". Names like "WCrossover 1" pass through. */
const placeholder = (n) => {
  if (!/^\d+$/.test(String(n || ''))) return n || 'TBC';
  const v = Number(n), t = v % 100 >= 11 && v % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[v % 10] || 'th');
  return `${v}${t} in pool`;
};

/**
 * Finals games in every division that has a Southern Tigers team, so a team
 * page can say where and when its division's finals are played. Until pool
 * play ends the finals teams are placeholders ("1st in pool"); a Tigers side
 * that has qualified shows by name and is flagged.
 */
export function finalsFrom(rounds, ctx) {
  const mine = new Set();
  for (const r of rounds || []) for (const m of r.matches || [])
    if ([m.team1?.name, m.team2?.name].some((t) => t && isOurTeam(t, ctx.clubMatch))) mine.add(r.division?.name);
  const out = [];
  for (const r of rounds || []) {
    if (!mine.has(r.division?.name)) continue;
    for (const m of r.matches || []) {
      if (!(m.isFinals || /final/i.test(r.name || '')) || !m.startTime) continue;
      const home = m.team1?.name || null, away = m.team2?.name || null;
      out.push({
        id: m.id, division: r.division?.name || null, start: scheduledStart(m),
        venue: m.venueCourt?.venue?.name || null,
        court: m.venueCourt?.courtNumber == null ? null : String(m.venueCourt.courtNumber),
        stage: /^GF/i.test(m.finalsAlias || '') ? 'Grand Final' : 'Finals',
        home: placeholder(home), away: placeholder(away),
        ours: [home, away].filter((t) => t && isOurTeam(t, ctx.clubMatch)),
      });
    }
  }
  return out;
}

/**
 * One competition's Southern Tigers matches.
 *
 * Tries the single whole-competition request first. If that fails, falls back
 * to reading division by division until `deadline` — which may not cover the
 * whole competition, and says so via `partial`.
 */
export async function readCompetition({ label, key }, clubMatch, deadline, ci) {
  const ctx = { comp: label, ci, clubMatch };
  try {
    const all = await fetchAllMatches(key);
    return { label, ok: true, partial: false, rows: rowsFrom(all, ctx), finals: finalsFrom(all, ctx) };
  } catch (bulkErr) {
    let divisions;
    try { divisions = (await fetchDivisions(key)).filter((d) => d && d.id); }
    catch (e) { return { label, ok: false, rows: [], error: String(e.message || e) }; }

    const rows = [], finals = [];
    let read = 0;
    for (let i = 0; i < divisions.length && Date.now() < deadline; i += 6) {
      const batch = divisions.slice(i, i + 6);
      const got = await Promise.allSettled(batch.map((d) => fetchDivisionMatches(key, d.id)));
      got.forEach((g, j) => {
        if (g.status !== 'fulfilled') return;
        read++;
        rows.push(...rowsFrom(g.value, { ...ctx, division: batch[j] }));
        finals.push(...finalsFrom(g.value, ctx));
      });
    }
    return {
      label, ok: read > 0, partial: read < divisions.length, rows, finals,
      error: read ? null : String(bulkErr.message || bulkErr),
    };
  }
}

/* ---------------- live scores and box scores ---------------- */

/** Just these teams' matches — about 20 KB a team instead of the whole competition. */
export const fetchTeamsMatches = (key, teamIds) =>
  bcGet(`/livescores/round/matches?competitionId=${encodeURIComponent(key)}`
      + `&teamIds=${encodeURIComponent(JSON.stringify(teamIds))}&ignoreStatuses=[1]`, 6000)
    .then((j) => j?.rounds || []);

/**
 * Score at the end of each period so far, as Basketball Connect keeps it:
 * running totals, one entry per period started. Empty for a game not begun.
 */
export const fetchPeriods = (matchId) =>
  bcGet(`/livescores/matches/periodScores?matchId=${encodeURIComponent(matchId)}`, 5000)
    .then((j) => (Array.isArray(j) ? j : [])
      .map((p) => ({ p: Number(p.period), h: Number(p.team1Score), a: Number(p.team2Score) }))
      .filter((p) => Number.isFinite(p.p) && Number.isFinite(p.h) && Number.isFinite(p.a))
      .sort((x, y) => x.p - y.p));

export const fetchPlayerStats = (key, matchId) =>
  bcGet(`/livescores/stats/public/v2/scoringByPlayer?competitionId=${encodeURIComponent(key)}`
      + `&matchId=${encodeURIComponent(matchId)}&offset=0&limit=80&sportRefId=2`, 6000)
    .then((j) => j?.result || j?.results || (Array.isArray(j) ? j : []));

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const zed = (v) => num(v) ?? 0;

/**
 * One stat row, reduced to what a box score shows. Same arithmetic as
 * Koachify's box score: points come from totalPts when the scorer filled the
 * 2P/3P/FT boxes, and are worked out from the shooting when they did not.
 *
 * Nothing that identifies a person beyond the page's needs is kept — no user
 * id, player id or registration detail — and with `showNames` false the name
 * is dropped here, on the server.
 */
export function toPlayer(r, showNames) {
  const made = (a, b) => ({ made: zed(r[a]), att: zed(r[a]) + zed(r[b]) });
  const two = made('2PMade', '2PMiss');
  const three = made('3PMade', '3PMiss');
  const ft = made('FTMade', 'FTMiss');
  const fg = { made: Math.max(zed(r.FGMade), two.made + three.made),
               att: Math.max(zed(r.FGMade) + zed(r.FGMiss), two.att + three.att) };

  const scoped = num(r.totalMatches) == null || num(r.totalMatches) === 1;
  const given = num(r.PTS) ?? (scoped ? num(r.totalPts) : null);
  const derived = 2 * Math.max(0, fg.made - three.made) + 3 * three.made + ft.made;

  const first = String(r.firstName || '').trim();
  const last = String(r.lastName || '').trim();
  const withheld = !!r.isHidden || (!first && !last)
                || (first.toLowerCase() === 'hidden' && last.toLowerCase() === 'player');

  return {
    name: showNames && !withheld ? [first, last].filter(Boolean).join(' ') : null,
    shirt: r.shirt == null || r.shirt === '' ? null : String(r.shirt),
    pts: given != null && given > 0 ? given : derived,
    fg, three, ft,
    fouls: zed(r.PF),
  };
}

/** "0.156848.1280599" -> { ci, teamId, matchId }, or null for anything else. */
export function parseToken(t, competitions) {
  const m = /^(\d{1,2})\.(\d{1,9})\.(\d{1,10})$/.exec(String(t || ''));
  if (!m) return null;
  const ci = Number(m[1]);
  if (!competitions[ci]?.key) return null;
  return { ci, teamId: Number(m[2]), matchId: Number(m[3]) };
}

/* ---------------- ladders ---------------- */

/** One division's ladder. The public feed takes a single division at a time. */
export const fetchLadder = (key, divisionId) =>
  bcGet(`/livescores/teams/ladder/v2?divisionIds=${encodeURIComponent(divisionId)}`
      + `&competitionKey=${encodeURIComponent(key)}&filteredOutCompStatuses=1&showForm=1&sportRefId=2`, 7000);

/**
 * A ladder trimmed to what the page draws. Logos, tie-break internals and
 * everything else Basketball Connect sends are left behind, and so are teams
 * the organiser has hidden from the ladder.
 *
 * Form comes as the last five results, newest first; it is returned oldest
 * first so the latest result sits on the right, like the rest of the site.
 */
export function toLadder(j, clubMatch) {
  if (!j || j.isHidden === true || j.isHidden === 1) return { hidden: true, rows: [] };
  const forms = new Map((j.lastResults || []).map((x) => [x.teamId, x.last5 || []]));
  const letter = (c) => {
    const t = String(c?.code || '').toUpperCase();
    return t.startsWith('WON') || t === 'WIN' ? 'W' : t.startsWith('LO') ? 'L' : t.startsWith('DRAW') ? 'D' : null;
  };
  const rows = (j.ladders || [])
    .filter((x) => String(x.isHidden) !== '1' && x.isHidden !== true)
    .map((x) => ({
      rk: num(x.rk), id: x.id ?? null, name: String(x.name || '').trim(),
      p: zed(x.P), w: zed(x.W), l: zed(x.L), d: zed(x.D), b: zed(x.B),
      f: zed(x.F), a: zed(x.A), pts: zed(x.PTS), gd: zed(x.goalDifference),
      ours: isOurTeam(x.name, clubMatch),
      form: (forms.get(x.id) || []).map(letter).filter(Boolean).reverse(),
    }))
    .sort((a, b) => (a.rk ?? 999) - (b.rk ?? 999));
  return { hidden: false, rows };
}

/** "0.23616" -> { ci, divisionId }, or null for anything else. */
export function parseDivision(t, competitions) {
  const m = /^(\d{1,2})\.(\d{1,9})$/.exec(String(t || ''));
  if (!m) return null;
  const ci = Number(m[1]);
  if (!competitions[ci]?.key) return null;
  return { ci, divisionId: Number(m[2]) };
}
