# Southern Tigers at the Woodville St Clair Christmas Carnival

A public, no-login page for members and families: every Southern Tigers game at
the carnival by day, live scores, box scores with a score snake, and each
team's pool ladder. Separate from the club fixtures site and from Koachify.

The carnival is hosted by Woodville Warriors on Basketball Connect, so this
reads the same public Basketball Connect (Squadi) endpoints as the club site.

## Set up (about five minutes)

1. Create a new Netlify site and upload this folder (drag and drop, or connect a repo).
   There is no build step and no environment variables.
2. Open the site. Add `?demo` to the address to preview it with sample data.

## What it shows

- **Days tab**: a day picker (Thu 10 – Sun 13 Dec) that opens on today, or the
  next day with games. Filter by venue, age group, "My teams" star list, or search.
- **Teams tab**: every Southern Tigers side; each team page has its games, its
  pool ladder and its results.
- **Box score**: tap a played or live game. Quarter scores, score snake, player
  stats (names shown, as published on Basketball Connect). Live games refresh
  about every 30 seconds.

## Next year

Edit `netlify/lib/club.config.mjs`: replace the competition `key` (the
`competitionUniqueKey` in the address bar of the carnival's draws page on
registration.basketballconnect.com) and the dates in `EVENT`. The dates in the
page header (`index.html`, search "10–13 Dec") are plain text.

## How Southern Tigers teams are found

Carnival entries are named by each club by hand, so the match is any team with
the word "Tigers" in its name (`match: 'Tigers'`). In the 2026 draw that finds
24 teams and 100 games, all Southern Tigers. A Tigers side entered under a name
without "Tigers" will not appear; a different club with "Tigers" in a team name
would. Check the Teams tab against the club's entry list when the draw is final.

## Known limits

- Basketball Connect's endpoints are public but undocumented; Basketball Connect
  can change them without notice.
- Finals: until a finals game has its teams decided it shows placeholders
  ("1 v 4"), so a Tigers finals game appears once the team is assigned.
- Not verified against a game in progress: the live path is tested with mocked
  data. Check it on the first morning (Thu 10 Dec).
- Games move: times and courts are re-read every 10 minutes (20 seconds for live).
