import {Hono} from 'hono';

import {auth, session} from './auth.ts';
import type {App} from './env.ts';
import {AppError, invalid, notFound} from './errors.ts';
import {tournaments} from './tournaments.ts';

const app = new Hono<App>()
  .basePath('/api')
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
