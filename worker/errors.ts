import {HTTPException} from 'hono/http-exception';

export const invalid = (message: string) => new HTTPException(400, {message});
export const notFound = (what: string) => new HTTPException(404, {message: `${what} not found.`});

/** The request is fine but destroys results. The client asks the user, then retries with ?force=1. */
export class NeedsConfirmation extends HTTPException {
  constructor(message: string) {
    super(409, {message});
  }
}
