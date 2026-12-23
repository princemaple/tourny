import {Hono} from 'hono';
import {HTTPException} from 'hono/http-exception';

import {auth, session} from './auth.ts';
import type {App} from './env.ts';
import {NeedsConfirmation} from './errors.ts';
import {tournaments} from './tournaments.ts';

const app = new Hono<App>()
  .basePath('/api')
  .use(session)
  .route('/auth', auth)
  .route('/tournaments', tournaments)
  .notFound(c => c.json({error: 'Not found.'}, 404))
  .onError((err, c) => {
    if (err instanceof HTTPException) {
      const confirm = err instanceof NeedsConfirmation;
      return c.json({error: err.message, confirm}, err.status);
    }
    if (err instanceof SyntaxError) return c.json({error: 'The request is not valid JSON.'}, 400);
    console.error(err);
    return c.json({error: 'Something went wrong on the server.'}, 500);
  });

export default app;
