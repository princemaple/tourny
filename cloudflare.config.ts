import {bindings, defineConfig} from 'cf/config';

import * as entrypoint from './worker/index.ts' with {type: 'cf-worker'};

/**
 * Fill these in to go live; see "Deploy" in the README. Sign-in methods without a value are hidden.
 * `cf` and `vite dev` use a local copy of the database unless told otherwise.
 */
const DATABASE_ID = '776853e0-2ed2-4c94-96bb-7bf44a08075c';
const DOMAIN = 'tourny.pochen.me';
const EMAIL_FROM = '';
const GITHUB_CLIENT_ID = 'Ov23liLrfJia1s2ZbZ1U';

export default defineConfig(({mode}) => ({
  worker: {
    name: 'tourny',
    entrypoint,
    compatibilityDate: '2026-12-01',
    workersDev: !DOMAIN,
    domains: DOMAIN ? [DOMAIN] : [],
    observability: {logs: {enabled: true}},
    assets: {notFoundHandling: 'single-page-application', runWorkerFirst: ['/api/*']},
    // Sends live scores to viewers; see worker/live.ts.
    exports: {LiveRoom: {type: 'durable-object', storage: 'sqlite'}},
    env: {
      DB: bindings.d1({name: 'tourny', id: DATABASE_ID}),
      EMAIL: !!EMAIL_FROM && bindings.sendEmail(),
      EMAIL_FROM: !!EMAIL_FROM && bindings.text(EMAIL_FROM),
      GITHUB_CLIENT_ID: !!GITHUB_CLIENT_ID && bindings.text(GITHUB_CLIENT_ID),
      GITHUB_CLIENT_SECRET: !!GITHUB_CLIENT_ID && bindings.secret(),
      // Shows the sign-in link on the page instead of emailing it. Never set in production builds.
      DEV_LOGIN: mode === 'development' && bindings.text('1'),
    },
  },
}));
