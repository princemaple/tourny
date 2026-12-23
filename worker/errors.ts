import type {ContentfulStatusCode} from 'hono/utils/http-status';

import {ErrorCode, ERRORS} from '../shared/errors.ts';
import {format} from '../shared/message.ts';
import type {Params} from '../shared/message.ts';

/** Reaches the client as a code it can translate, along with the English text. */
export class AppError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: ErrorCode,
    readonly params: Params = {},
  ) {
    super(format(ERRORS[code], {...params, lost: format(ERRORS.lost, params)}));
  }

  toJSON() {
    // 409 means the request is fine but destroys results. The client asks the user, then retries
    // with ?force=1.
    const {message, code, params, status} = this;
    return {error: message, code, params, confirm: status === 409};
  }
}

export const invalid = (code: ErrorCode, params?: Params) => new AppError(400, code, params);
export const notFound = (what: string) =>
  what === 'Tournament'
    ? new AppError(404, 'tournamentNotFound')
    : new AppError(404, 'notFound', {what});
