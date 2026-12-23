import {bindings, defineConfig} from 'cf/config';

import * as entrypoint from './worker/index.ts' with {type: 'cf-worker'};

/**
 * Fill these in to go live; see "Deploy" in the README. Sign-in methods without a value are hidden.
 * The all-zero database only exists locally.
 */
const DATABASE_ID = '00000000-0000-4000-8000-000000000000';
const DOMAIN = 'tourny.pochen.me';
const EMAIL_FROM = '';
const GITHUB_CLIENT_ID = '';

export default defineConfig(({mode}) => ({
  worker: {
    name: 'tourny',
    entrypoint,
    compatibilityDate: '2026-12-01',
    workersDev: !DOMAIN,
    domains: DOMAIN ? [DOMAIN] : [],
    observability: {logs: {enabled: true}},
    assets: {notFoundHandling: 'single-page-application', runWorkerFirst: ['/api/*']},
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
