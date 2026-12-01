import crypto from 'node:crypto';

interface Session {
  token: string;
  expiresAt: number;
}

// In-memory session store
const sessions = new Map<string, Session>();

function hashPassword(password: string): string {
  return crypto.createHash('sha256').update(password).digest('hex');
}

function generateToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function isAuthRequired(passwordHash: string | undefined | null): boolean {
  return !!passwordHash;
}

export function validateSession(token: string | undefined): boolean {
  if (!token) return false;
  const session = sessions.get(token);
  if (!session) return false;
  if (Date.now() > session.expiresAt) {
    sessions.delete(token);
    return false;
  }
  return true;
}

export function createSession(expiryHours: number): string {
  const token = generateToken();
  sessions.set(token, {
    token,
    expiresAt: Date.now() + expiryHours * 60 * 60 * 1000,
  });
  return token;
}

export function invalidateSession(token: string | undefined): void {
  if (token) sessions.delete(token);
}

export function clearAllSessions(): void {
  sessions.clear();
}

export function hashAppPassword(password: string): string {
  return hashPassword(password);
}

export function verifyAppPassword(password: string, hash: string): boolean {
  return hashPassword(password) === hash;
}