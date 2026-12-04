import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Request, RequestHandler, Response } from 'express';
import { config } from '../config/env';
import { ApiError, route } from '../lib/api';

export type Role = 'viewer' | 'operator' | 'admin';
type Session = { username: string; role: Role; expiresAt: number };
const sessions = new Map<string, Session>();
const attempts = new Map<string, { count: number; expiresAt: number }>();
const cookieName = 'nacc_session';
const lifetime = 8 * 60 * 60 * 1000;
const attemptWindow = 60_000;
const capacity = 5000;
const roles: Role[] = ['viewer', 'operator', 'admin'];

const digest = (value: string) => createHash('sha256').update(value).digest();

export function sessionToken(cookies: string | undefined): string | undefined {
  const token = cookies?.split(';').map(cookie => cookie.trim()).find(cookie => cookie.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
  return token && /^[a-f0-9]{64}$/.test(token) ? token : undefined;
}

export function getSession(token: string | undefined) {
  if (!token) return undefined;
  const key = digest(token).toString('hex');
  const session = sessions.get(key);
  if (session && session.expiresAt > Date.now()) return session;
  sessions.delete(key);
  return undefined;
}

export function isAllowedOrigin(origin: string | undefined) {
  return origin === undefined || config.corsOrigins.includes(origin);
}

export const requireWriteOrigin: RequestHandler = (req, _res, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      (!isAllowedOrigin(req.headers.origin) || req.headers['sec-fetch-site'] === 'cross-site')) {
    return next(new ApiError(403, 'INVALID_ORIGIN', 'Request origin is not allowed'));
  }
  next();
};

function cookieOptions(req: Request) {
  return {
    httpOnly: true,
    secure: config.production || process.env.NACC_SECURE_COOKIE === 'true' || Boolean(req.headers.origin?.startsWith('https://')),
    sameSite: 'strict' as const,
    path: '/',
  };
}

function roleFor(username: string): Role | undefined {
  const name = username.toLowerCase();
  if (name === 'admin') return undefined; // Reserved for the separately configured local account.
  if (config.admins.has(name)) return 'admin';
  if (config.operators.has(name)) return 'operator';
  if (config.viewers.has(name)) return 'viewer';
  return undefined;
}

async function authenticate(username: string, password: string) {
  if (username.toLowerCase() === 'admin') {
    if (username === 'admin' && config.adminPassword && timingSafeEqual(digest(password), digest(config.adminPassword))) {
      return { username, role: 'admin' as const };
    }
    return undefined;
  }
  if (config.mock || !config.gitea.url || !roleFor(username)) return undefined;
  try {
    const response = await fetch(`${config.gitea.url}/api/v1/user`, {
      headers: { Authorization: `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}` },
      redirect: 'error',
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) return undefined;
    const user = await response.json() as { login?: unknown };
    if (typeof user.login !== 'string' || user.login.toLowerCase() !== username.toLowerCase()) return undefined;
    const role = roleFor(user.login);
    if (role) return { username: user.login, role };
  } catch {
    throw new ApiError(502, 'AUTH_PROVIDER_UNAVAILABLE', 'Authentication provider unavailable');
  }
}

function throttle(key: string, limit: number) {
  const now = Date.now();
  for (const [id, entry] of attempts) {
    if (entry.expiresAt <= now) attempts.delete(id);
  }
  const entry = attempts.get(key);
  if ((!entry && attempts.size >= capacity) || (entry && entry.count >= limit)) {
    throw new ApiError(429, 'LOGIN_RATE_LIMITED', 'Too many login attempts. Try again shortly');
  }
  attempts.set(key, { count: (entry?.count ?? 0) + 1, expiresAt: entry?.expiresAt ?? now + attemptWindow });
}

function issueSession(req: Request, res: Response, user: Pick<Session, 'username' | 'role'>) {
  const now = Date.now();
  for (const [key, session] of sessions) {
    if (session.expiresAt <= now) sessions.delete(key);
  }
  if (sessions.size >= capacity) throw new ApiError(503, 'SESSION_LIMIT', 'Session capacity reached');
  const oldToken = sessionToken(req.headers.cookie);
  if (oldToken) sessions.delete(digest(oldToken).toString('hex'));
  const token = randomBytes(32).toString('hex');
  const expiresAt = now + lifetime;
  sessions.set(digest(token).toString('hex'), { ...user, expiresAt });
  res.cookie(cookieName, token, { ...cookieOptions(req), maxAge: lifetime });
  res.json({ success: true, data: { ...user, expiresAt: new Date(expiresAt).toISOString() } });
}

export const login = route(async (req, res) => {
  const { username, password } = req.body ?? {};
  if (typeof username !== 'string' || !/^[a-z\d_.-]{1,80}$/i.test(username) ||
      typeof password !== 'string' || !password || password.length > 1024) {
    throw new ApiError(400, 'INVALID_CREDENTIALS_FORMAT', 'Valid username and password are required');
  }
  throttle(`ip:${req.ip}`, 30);
  throttle(`user:${username.toLowerCase()}`, 8);
  const user = await authenticate(username, password);
  if (!user) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid credentials');
  attempts.delete(`user:${username.toLowerCase()}`);
  issueSession(req, res, user);
});

export const mockLogin = route(async (req, res) => {
  if (!config.mockGuest) throw new ApiError(404, 'NOT_FOUND', 'Endpoint not found');
  throttle(`ip:${req.ip}`, 30);
  issueSession(req, res, { username: 'demo', role: 'viewer' });
});

export const logout: RequestHandler = (req, res) => {
  const token = sessionToken(req.headers.cookie);
  if (token) sessions.delete(digest(token).toString('hex'));
  res.clearCookie(cookieName, cookieOptions(req));
  res.json({ success: true });
};

export const requireAuth: RequestHandler = (req, res, next) => {
  const session = getSession(sessionToken(req.headers.cookie));
  if (!session) return next(new ApiError(401, 'AUTH_REQUIRED', 'Authentication required'));
  res.locals.user = session;
  next();
};

export const getCurrentUser: RequestHandler = (_req, res) => {
  const { username, role, expiresAt } = res.locals.user as Session;
  res.json({ success: true, data: { username, role, expiresAt: new Date(expiresAt).toISOString() } });
};

export function requireRole(role: Role): RequestHandler {
  return (_req, res, next) => {
    const user = res.locals.user as Session;
    if (roles.indexOf(user.role) < roles.indexOf(role)) return next(new ApiError(403, 'FORBIDDEN', 'Insufficient permissions'));
    next();
  };
}
