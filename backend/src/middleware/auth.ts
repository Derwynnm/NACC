/**
 * Authentication middleware and session management.
 *
 * Auth flow:
 *  1. POST /api/auth/login — tries Gitea auth first, falls back to local admin user
 *  2. On success, generates a random 32-byte hex token and stores it in an in-memory Map
 *  3. Tokens expire after 8 hours but are extended on each authenticated request
 *  4. requireAuth middleware validates the token on every protected route
 *
 * Sessions are stored in-memory (lost on server restart). For production,
 * swap the Map for Redis or a database-backed store.
 */
import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { config } from '../config/env';

// In-memory session store — maps token → { username, expiresAt }
// Sessions survive for 8 hours and auto-extend on activity
const sessions = new Map<string, { username: string; expiresAt: Date }>();

// Local admin user — password set via ADMIN_PASSWORD in .env
const localUsers: Record<string, string> = {
  admin: config.adminPassword,
};

/**
 * Generate a session token
 */
function generateToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Authenticate against Gitea API using Basic Auth
 * Returns the Gitea username on success, null on failure
 */
async function authenticateWithGitea(username: string, password: string): Promise<string | null> {
  const giteaUrl = config.gitea.url;
  if (!giteaUrl) return null;

  try {
    const basicAuth = Buffer.from(`${username}:${password}`).toString('base64');
    const response = await fetch(`${giteaUrl}/api/v1/user`, {
      method: 'GET',
      headers: {
        'Authorization': `Basic ${basicAuth}`,
        'Accept': 'application/json',
      },
    });

    if (response.ok) {
      const user = await response.json() as { login: string; full_name?: string };
      console.log(`Gitea auth successful for user: ${user.login}`);
      return user.login;
    }

    return null;
  } catch (err) {
    console.warn('Gitea authentication failed (service unreachable):', (err as Error).message);
    return null;
  }
}

/**
 * Login handler - tries Gitea first, falls back to local users
 */
export async function login(req: Request, res: Response) {
  const { username, password } = req.body;

  if (!username || !password) {
    res.status(400).json({ success: false, error: 'Username and password required' });
    return;
  }

  // Try Gitea authentication first
  const giteaUser = await authenticateWithGitea(username, password);

  if (giteaUser) {
    const token = generateToken();
    const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000); // 8 hours

    sessions.set(token, { username: giteaUser, expiresAt });

    res.json({
      success: true,
      data: {
        token,
        username: giteaUser,
        expiresAt: expiresAt.toISOString(),
      },
    });
    return;
  }

  // Fall back to local user check
  if (localUsers[username] && localUsers[username] === password) {
    const token = generateToken();
    const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000); // 8 hours

    sessions.set(token, { username, expiresAt });

    res.json({
      success: true,
      data: {
        token,
        username,
        expiresAt: expiresAt.toISOString(),
      },
    });
    return;
  }

  res.status(401).json({ success: false, error: 'Invalid credentials' });
}

/**
 * Logout handler
 */
export async function logout(req: Request, res: Response) {
  const token = extractToken(req);
  if (token) {
    sessions.delete(token);
  }
  res.json({ success: true });
}

/**
 * Get current user
 */
export async function getCurrentUser(req: Request, res: Response) {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ success: false, error: 'Not authenticated' });
    return;
  }

  const session = sessions.get(token);
  if (!session || session.expiresAt < new Date()) {
    sessions.delete(token!);
    res.status(401).json({ success: false, error: 'Session expired' });
    return;
  }

  res.json({
    success: true,
    data: {
      username: session.username,
      expiresAt: session.expiresAt.toISOString(),
    },
  });
}

/**
 * Extract token from request
 */
function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7);
  }
  return null;
}

/**
 * Authentication middleware
 */
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = extractToken(req);

  if (!token) {
    res.status(401).json({ success: false, error: 'Authentication required' });
    return;
  }

  const session = sessions.get(token);
  if (!session) {
    res.status(401).json({ success: false, error: 'Invalid session' });
    return;
  }

  if (session.expiresAt < new Date()) {
    sessions.delete(token);
    res.status(401).json({ success: false, error: 'Session expired' });
    return;
  }

  // Extend session on activity
  session.expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000);

  // Attach user to request
  (req as any).user = { username: session.username };
  next();
}

/**
 * Validate a raw token string (used by Socket.io namespace middleware
 * where we don't have an Express Request object).
 * Returns the username if the token is valid and unexpired, null otherwise.
 */
export function validateToken(token: string): string | null {
  const session = sessions.get(token);
  if (!session) return null;
  if (session.expiresAt < new Date()) {
    sessions.delete(token);
    return null;
  }
  return session.username;
}

/**
 * Optional auth - doesn't fail if not authenticated
 */
export function optionalAuth(req: Request, res: Response, next: NextFunction) {
  const token = extractToken(req);

  if (token) {
    const session = sessions.get(token);
    if (session && session.expiresAt > new Date()) {
      (req as any).user = { username: session.username };
    }
  }

  next();
}
