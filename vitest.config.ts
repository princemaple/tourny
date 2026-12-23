import {cloudflareTest, readD1Migrations} from '@cloudflare/vitest-plugin';
import {defineConfig} from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {test: {name: 'shared', include: ['shared/**/*.spec.ts', 'src/**/*.spec.ts']}},
      {
        plugins: [
          cloudflareTest(async () => ({
            config: true,
            miniflare: {
              bindings: {DEV_LOGIN: '1', MIGRATIONS: await readD1Migrations('migrations')},
            },
          })),
        ],
        test: {name: 'worker', include: ['worker/**/*.spec.ts']},
      },
    ],
  },
});
