import type {User} from '../shared/types.ts';

/** Optional bindings are only declared in cloudflare.config.ts once they are configured. */
export type Bindings = Env & {
  EMAIL?: SendEmail;
  EMAIL_FROM?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  DEV_LOGIN?: string;
};

export type App = {Bindings: Bindings; Variables: {user: User | null}};
