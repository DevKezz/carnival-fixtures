/**
 * Woodville St Clair Christmas Carnival, Southern Tigers view.
 *
 * `key` is the Basketball Connect competition key from the carnival's draws
 * page (the competitionUniqueKey in the address bar). The carnival runs on
 * Basketball Connect under Woodville Warriors Basketball Club.
 *
 * For next year's carnival, replace `key` and the dates in EVENT.
 */
export const EVENT = {
  title: 'Woodville St Clair Christmas Carnival',
  dates: '10 \u2013 13 December 2026',
};

export const CLUB = {
  name: 'Southern Tigers',
  // Every word here must appear in a team's name for the match to count as ours.
  // Carnival entries are named by hand ("Tigers U12 team 5", "U10B Tigers 3"),
  // so "Southern" cannot be required. Every "Tigers" entry in the 2026 draw
  // was a Southern Tigers side.
  match: 'Tigers',
  competitions: [
    // Woodville Warriors Basketball Club: Woodville St Clair Christmas Carnival.
    // playerNames: show names in box scores (public Basketball Connect stats).
    { label: 'Christmas Carnival', key: '1edec02b-b204-4442-9b58-564f13c92098', playerNames: true },
  ],
};
