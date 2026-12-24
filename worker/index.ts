import {Hono} from 'hono';

import {auth, session} from './auth.ts';
import type {App} from './env.ts';
import {AppError, invalid, notFound} from './errors.ts';
import {tournaments} from './tournaments.ts';

const app = new Hono<App>()
  .basePath('/api')
  // For timers; see ServerTime in the app.
  .get('/time', c => c.json({now: Date.now()}, 200, {'cache-control': 'no-store'}))
  .use(session)
  .route('/auth', auth)
  .route('/tournaments', tournaments)
  .notFound(c => c.json(notFound('Page'), 404))
  .onError((err, c) => {
    if (err instanceof AppError) return c.json(err, err.status);
    if (err instanceof SyntaxError) return c.json(invalid('invalidJson'), 400);
    console.error(err);
    return c.json(new AppError(500, 'unexpected'), 500);
  });

export {LiveRoom} from './live.ts';
export default app;
