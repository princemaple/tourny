import {Hono} from 'hono';
import type {Context, MiddlewareHandler} from 'hono';
import {deleteCookie, getCookie, setCookie} from 'hono/cookie';
import {HTTPException} from 'hono/http-exception';

import type {User} from '../shared/types.ts';
import type {App} from './env.ts';
import {invalid} from './errors.ts';
import {object, text} from './validate.ts';

const SESSION_DAYS = 30;
const LINK_MINUTES = 15;
const MAX_LINKS_PER_EMAIL = 5;
const MAX_LINKS_PER_IP = 20;
const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;

const now = () => Math.floor(Date.now() / 1000);
const isHttps = (c: Context) => new URL(c.req.url).protocol === 'https:';
const cookieName = (c: Context, name: string) => (isHttps(c) ? `__Host-${name}` : name);

const encode = (bytes: Uint8Array) =>
  Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
const newToken = () => encode(crypto.getRandomValues(new Uint8Array(32)));
const hash = async (token: string) =>
  encode(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))));

const cookie = (c: Context, maxAge: number) =>
  ({path: '/', httpOnly: true, secure: isHttps(c), sameSite: 'Lax', maxAge}) as const;

/** Resolves the signed-in user, and blocks writes sent from other sites. */
export const session: MiddlewareHandler<App> = async (c, next) => {
  const origin = c.req.header('origin');
  if (!['GET', 'HEAD'].includes(c.req.method) && origin) {
    const host = c.req.header('host') ?? new URL(c.req.url).host;
    if (URL.parse(origin)?.host !== host) {
      throw new HTTPException(403, {message: 'Requests from other sites are not allowed.'});
    }
  }

  const token = getCookie(c, cookieName(c, 'session'));
  const user =
    token &&
    (await c.env.DB.prepare(
      `SELECT u.id, u.email FROM session s JOIN user u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
      .bind(await hash(token), now())
      .first<User>());
  c.set('user', user || null);
  await next();
};

export function requireUser(c: Context<App>): User {
  const user = c.get('user');
  if (!user) throw new HTTPException(401, {message: 'Sign in to continue.'});
  return user;
}

async function signIn(c: Context<App>, userId: string) {
  const token = newToken();
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM session WHERE expires_at <= ?').bind(now()),
    c.env.DB.prepare('INSERT INTO session (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(
      await hash(token),
      userId,
      now() + SESSION_DAYS * 86400,
    ),
  ]);
  setCookie(c, cookieName(c, 'session'), token, cookie(c, SESSION_DAYS * 86400));
}

const methods = (c: Context<App>) => ({
  email: !!(c.env.DEV_LOGIN || (c.env.EMAIL && c.env.EMAIL_FROM)),
  github: !!(c.env.GITHUB_CLIENT_ID && c.env.GITHUB_CLIENT_SECRET),
});

export const auth = new Hono<App>()
  .get('/session', c => c.json({user: c.get('user'), methods: methods(c)}))

  .post('/email', async c => {
    if (!methods(c).email) throw invalid('Signing in by email is not set up.');
    const email = text(object(await c.req.json())['email'], 'Email', 254).toLowerCase();
    if (!EMAIL.test(email)) throw invalid('Enter a valid email address.');

    const ip = c.req.header('cf-connecting-ip') ?? 'local';
    const since = now() - LINK_MINUTES * 60;
    const recent = await c.env.DB.prepare(
      `SELECT (SELECT count(*) FROM login_token WHERE email = ?1 AND created_at > ?3) AS email,
              (SELECT count(*) FROM login_token WHERE ip = ?2 AND created_at > ?3) AS ip`,
    )
      .bind(email, ip, since)
      .first<{email: number; ip: number}>();
    if (recent!.email >= MAX_LINKS_PER_EMAIL || recent!.ip >= MAX_LINKS_PER_IP) {
      throw new HTTPException(429, {message: 'Too many sign-in links. Try again in 15 minutes.'});
    }

    const token = newToken();
    await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM login_token WHERE created_at <= ?').bind(since),
      c.env.DB.prepare('INSERT INTO login_token (token_hash, email, ip) VALUES (?, ?, ?)').bind(
        await hash(token),
        email,
        ip,
      ),
    ]);

    // The token sits in the fragment, so it never reaches server logs or referrers.
    const path = `/login/verify#${token}`;
    if (c.env.DEV_LOGIN) return c.json({devLink: path});

    const link = new URL(path, c.req.url).href;
    await c.env.EMAIL!.send({
      to: email,
      from: {email: c.env.EMAIL_FROM!, name: 'Tourny'},
      subject: 'Sign in to Tourny',
      text: `Open this link to sign in to Tourny:\n\n${link}\n\nIt works once, for ${LINK_MINUTES} minutes. If you didn't ask for it, ignore this email.`,
      html: `<p><a href="${link}">Sign in to Tourny</a></p><p>The link works once, for ${LINK_MINUTES} minutes. If you didn't ask for it, ignore this email.</p>`,
    });
    return c.json({});
  })

  // A POST made by the page, so that email scanners opening the link don't use it up.
  .post('/verify', async c => {
    const token = text(object(await c.req.json())['token'], 'Link', 100);
    const row = await c.env.DB.prepare(
      'DELETE FROM login_token WHERE token_hash = ? AND created_at > ? RETURNING email',
    )
      .bind(await hash(token), now() - LINK_MINUTES * 60)
      .first<{email: string}>();
    if (!row) throw invalid('This sign-in link has expired or was already used.');

    const user = await c.env.DB.prepare(
      `INSERT INTO user (id, email) VALUES (?, ?)
       ON CONFLICT (email) DO UPDATE SET email = excluded.email RETURNING id, email`,
    )
      .bind(crypto.randomUUID(), row.email)
      .first<User>();
    await signIn(c, user!.id);
    return c.json({user});
  })

  .post('/logout', async c => {
    const name = cookieName(c, 'session');
    const token = getCookie(c, name);
    if (token) {
      await c.env.DB.prepare('DELETE FROM session WHERE token_hash = ?')
        .bind(await hash(token))
        .run();
    }
    deleteCookie(c, name, {path: '/', secure: isHttps(c)});
    return c.json({});
  })

  .get('/github', c => {
    if (!methods(c).github) return c.redirect('/login?error=github');
    const state = newToken();
    setCookie(c, cookieName(c, 'oauth'), state, cookie(c, 600));
    const params = new URLSearchParams({
      client_id: c.env.GITHUB_CLIENT_ID!,
      redirect_uri: new URL('/api/auth/github/callback', c.req.url).href,
      scope: 'user:email',
      state,
    });
    return c.redirect(`https://github.com/login/oauth/authorize?${params}`);
  })

  .get('/github/callback', async c => {
    const name = cookieName(c, 'oauth');
    const expected = getCookie(c, name);
    deleteCookie(c, name, {path: '/', secure: isHttps(c)});
    const {code, state} = c.req.query();
    if (!methods(c).github || !code || !expected || state !== expected) {
      return c.redirect('/login?error=github');
    }

    const account = await githubAccount(c.env.GITHUB_CLIENT_ID!, c.env.GITHUB_CLIENT_SECRET!, code);
    if (!account) return c.redirect('/login?error=github');

    // Someone who signed in by email before keeps the same account.
    const db = c.env.DB;
    let user = await db
      .prepare('SELECT id FROM user WHERE github_id = ?')
      .bind(account.id)
      .first<{id: string}>();
    user ??= await db
      .prepare(
        `INSERT INTO user (id, email, github_id) VALUES (?, ?, ?)
         ON CONFLICT (email) DO UPDATE SET github_id = excluded.github_id RETURNING id`,
      )
      .bind(crypto.randomUUID(), account.email, account.id)
      .first<{id: string}>();
    await signIn(c, user!.id);
    return c.redirect('/');
  });

async function githubAccount(clientId: string, secret: string, code: string) {
  const exchange = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: {accept: 'application/json', 'content-type': 'application/json'},
    body: JSON.stringify({client_id: clientId, client_secret: secret, code}),
  });
  const {access_token} = await exchange.json<{access_token?: string}>();
  if (!access_token) return null;

  const get = async <T>(path: string) => {
    const res = await fetch(`https://api.github.com${path}`, {
      headers: {authorization: `Bearer ${access_token}`, 'user-agent': 'tourny'},
    });
    return res.ok ? res.json<T>() : null;
  };
  const [profile, emails] = await Promise.all([
    get<{id: number}>('/user'),
    get<{email: string; primary: boolean; verified: boolean}[]>('/user/emails'),
  ]);
  const primary = emails?.find(e => e.primary && e.verified);
  return profile && primary ? {id: profile.id, email: primary.email.toLowerCase()} : null;
}
