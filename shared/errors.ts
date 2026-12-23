import type {Message, Params} from './message.ts';

/** Everything the API can refuse, in English. The app translates them by code. */
export const ERRORS = {
  unexpected: 'Something went wrong on the server.',
  invalidJson: 'The request is not valid JSON.',
  crossSite: 'This request came from another site.',
  notFound: '{what} not found.',
  tournamentNotFound: 'Tournament not found.',

  signIn: 'Sign in to continue.',
  emailOff: 'Signing in by email is not set up.',
  badEmail: 'Enter a valid email address.',
  tooManyLinks: 'Too many sign-in links. Try again in 15 minutes.',
  linkExpired: 'This sign-in link has expired or was already used.',

  invalidValue: '{label} is invalid.',
  required: '{label} is required.',
  tooLong: '{label} is too long ({max} characters at most).',
  tooMany: '{label}: {max} at most.',
  range: '{label} must be a whole number from {min} to {max}.',
  oddBestOf: 'Best of must be an odd number in elimination stages.',
  addStage: 'Add at least one stage.',
  endBeforeStart: 'The end date is before the start date.',
  needStart: 'Set a start time as well as an end time.',
  endsBeforeStart: 'The match ends before it starts.',

  maxBelowTarget: "The maximum can't be lower than the points to win.",

  stageTwice: 'A stage is listed twice.',
  enterName: 'Enter at least one name.',
  maxParticipants: 'A tournament can have {max} participants at most.',
  maxVenues: 'A tournament can have {max} venues at most.',
  maxGroups: 'A stage can have {max} groups at most.',
  mixedGroup: 'A group holds either participants or places. Fill this stage again.',
  placeTwice: 'A place is used twice.',
  twoGroups: 'A participant is in two groups.',
  groupsFirst: 'Add groups to {stage} first.',
  participantsFirst: 'Add participants to the tournament first.',
  tooManyThrough: '{count} go through from {stage}. A stage can have {max} at most.',
  addGroupFirst: 'Add a group with participants first.',
  smallGroup: 'Group {group} needs at least two participants.',
  tooManyMatches: 'That makes {count} matches. Split the participants into more groups.',

  waiting: 'This match is still waiting for its participants.',
  tooManyGames: 'A best of {max} has at most {max} games.',
  gamesAfterWin: 'There are games recorded after the match was already won.',
  needsWinner: 'An elimination match needs a winner.',

  // Asked before results are deleted. {lost} is the `lost` message.
  lost: {one: '{count} recorded result', other: '{count} recorded results'},
  loseEdit: 'This change deletes {lost}.',
  loseParticipant: 'Removing {name} deletes {lost}.',
  loseGroup: 'Removing group {name} deletes {lost}.',
  loseDraw: 'Drawing the matches again deletes {lost}.',
  loseClear: 'Clearing the matches deletes {lost}.',
  loseMembers: 'Changing the groups deletes {lost}.',
  loseNext: 'This changes who plays the next matches and deletes {lost}.',
} satisfies Record<string, Message>;

export type ErrorCode = keyof typeof ERRORS;
export type Problem = {code: ErrorCode; params?: Params};
