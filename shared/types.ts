export type StageType = 'round_robin' | 'elimination' | 'upper_lower';
export type Bracket = 'main' | 'upper' | 'lower' | 'final';
export type Side = 'left' | 'right';

export type Game = {left: number; right: number};

export type Sport = 'badminton' | 'table_tennis' | 'tennis' | 'basketball' | 'other';

/** What a side wears, or close to it. Blue is the colour of the court. */
export type TeamColor =
  | 'blue'
  | 'light'
  | 'dark'
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'purple';
export type TeamColors = Record<Side, TeamColor>;

/** A timer that counts down each period or game. Times are in milliseconds unless noted. */
export type Clock = {
  /** Seconds in a period, or in a game of sports without periods. */
  length: number;
  /** Seconds in a period of overtime. */
  overtime: number;
  /** What was left when it was last started, paused or set. */
  left: number;
  /** When it was started, by the server's clock, or null while paused. */
  since: number | null;
  /** What was left when the last period ended, for when that is undone. */
  before: number | null;
};

/** A match scored point by point: the rules it is played by, and every tap so far. */
export type Live = {
  sport: Sport;
  /** Who serves first. */
  first: Side;
  /** Badminton, table tennis and others: points that win a game, when two ahead. */
  to: number;
  /** The score at which the next point wins without being two ahead, or null for no limit. */
  max: number | null;
  /** Tennis: at deuce the next point wins. */
  noAd: boolean;
  /** Tennis: a tiebreak to 10 takes the place of the deciding set. */
  superTiebreak: boolean;
  /** Basketball: 4 quarters or 2 halves. */
  periods: number;
  /** Matches scored before there were colours have none. See `teamColors` in scoring.ts. */
  colors?: TeamColors;
  clock?: Clock;
  /** See `LOG` in scoring.ts. */
  log: string;
};

/** What viewers are sent: new taps in one match, or that anything else is different. */
export type LiveMessage = {type: 'taps'; matchId: string; live: Live} | {type: 'changed'};

export type MatchFeed = {matchId: string; take: 'winner' | 'loser'};
/** A finishing place (1 is best) in a group of an earlier stage, whoever ends up there. */
export type Place = {groupId: string; rank: number};
/** Where a slot gets its participant from, once the source match or group is decided. */
export type Feed = MatchFeed | Place;

export type Match = {
  id: string;
  groupId: string;
  bracket: Bracket;
  /** 1-based round within its bracket. */
  round: number;
  /** 0-based vertical position within the round, used to draw the bracket. */
  position: number;
  /** 1-based running number within the group. Feeds always point to a lower seq. */
  seq: number;
  left: string | null;
  right: string | null;
  leftFeed: Feed | null;
  rightFeed: Feed | null;
  /** Only played when the lower-bracket finalist wins the first grand final. */
  ifNeeded: boolean;
  bestOf: number;
  games: Game[];
  /** The side that gave up the match, if it was not played out. */
  forfeit: Side | null;
  /** Null when the result was entered directly. The games it finished are in `games` too. */
  live: Live | null;
  /** Local wall-clock time at the venue, `YYYY-MM-DDTHH:mm`. */
  startAt: string | null;
  endAt: string | null;
  venueId: string | null;
};

export type Group = {
  id: string;
  name: string;
  winnerCount: number;
  /** In seed order. When the group is made of places, only those who are known so far. */
  participantIds: string[];
  /** In seed order. Empty when the participants were put in directly. */
  places: Place[];
};

export type SlotRule = {
  type: 'include';
  venueIds: string[];
  startOn: string;
  startAt: string;
  endAt: string | null;
  /** Minutes per match. */
  duration: number | null;
  /** Minutes between matches. */
  gap: number | null;
  /** Repeat every X days when set. */
  repeatDays: number | null;
  /** Last day of the repetition, inclusive. */
  endOn: string | null;
};

export type ExcludeRule = {type: 'exclude'; startOn: string; endOn: string};

export type ScheduleRule = SlotRule | ExcludeRule;

export type Stage = {
  id: string;
  name: string;
  type: StageType;
  bestOf: number;
  winnerCount: number;
  rules: ScheduleRule[];
  groups: Group[];
  matches: Match[];
};

export type Participant = {id: string; name: string};
export type Venue = {id: string; name: string; description: string};

export type Tournament = {
  id: string;
  name: string;
  description: string;
  startOn: string | null;
  endOn: string | null;
  meta: Record<string, string>;
  isPublic: boolean;
  isOwner: boolean;
  venues: Venue[];
  participants: Participant[];
  stages: Stage[];
};

export type TournamentSummary = Pick<
  Tournament,
  'id' | 'name' | 'description' | 'startOn' | 'endOn' | 'isPublic'
> & {
  stages: Pick<Stage, 'id' | 'name' | 'type'>[];
  participantCount: number;
  matchCount: number;
  playedCount: number;
};

export type StageInput = Pick<Stage, 'name' | 'type' | 'bestOf' | 'winnerCount'> & {id?: string};

export type TournamentInput = Pick<
  Tournament,
  'name' | 'description' | 'startOn' | 'endOn' | 'meta'
> & {stages: StageInput[]};

export type MatchInput = Partial<
  Pick<Match, 'games' | 'forfeit' | 'live' | 'bestOf' | 'startAt' | 'endAt' | 'venueId'>
>;

export type ScheduleInput = {
  rules: ScheduleRule[];
  slots: Pick<Match, 'id' | 'startAt' | 'endAt' | 'venueId'>[];
};

export type User = {id: string; email: string};
