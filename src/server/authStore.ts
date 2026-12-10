import crypto from 'node:crypto';
import type { AuthUser, UserRole } from '../types/domain.ts';

interface StoredAccount {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  department: string;
  passwordHash: string;
  salt: string;
  authProvider: 'firebase' | 'local' | 'demo';
  createdAt: string;
}

interface SessionRecord {
  token: string;
  userId: string;
  expiresAt: number;
}

interface PasswordResetToken {
  email: string;
  code: string;
  expiresAt: number;
}

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { hash: derived, salt: actualSalt };
}

export function verifyPassword(password: string, expectedHash: string, salt: string): boolean {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class AuthStore {
  private accounts = new Map<string, StoredAccount>();
  private sessions = new Map<string, SessionRecord>();
  private resetTokens = new Map<string, PasswordResetToken>();
  private localAdminClaimed = false;
  private readonly sessionSecret: Buffer;

  constructor() {
    this.sessionSecret = process.env.SESSION_SECRET
      ? Buffer.from(process.env.SESSION_SECRET, 'utf8')
      : crypto.randomBytes(32);

    // Seed non-privileged sample Water Management Officer directory profiles (for admin user-management table)
    const now = new Date().toISOString();
    const initialOfficers: Array<{
      id: string;
      email: string;
      displayName: string;
      role: UserRole;
      department: string;
    }> = [
      {
        id: 'usr-admin-primary',
        email: 'spanduniha@gmail.com',
        displayName: 'Primary Utility Administrator',
        role: 'Administrator',
        department: 'Central Water Control Authority',
      },
      {
        id: 'usr-officer-elena',
        email: 'elena.vance@aquasentinel.municipal',
        displayName: 'Elena Vance',
        role: 'Water Management Officer',
        department: 'North & Central Distribution Operations',
      },
      {
        id: 'usr-officer-marcus',
        email: 'marcus.chen@aquasentinel.municipal',
        displayName: 'Marcus Chen',
        role: 'Water Management Officer',
        department: 'Harbor & Industrial Pressure Monitoring',
      },
    ];

    for (const acc of initialOfficers) {
      // Unreachable random hash for seeded directory entries until claimed or signed in via Google/reset
      const { hash, salt } = hashPassword(crypto.randomBytes(24).toString('hex'));
      this.accounts.set(acc.email.toLowerCase(), {
        ...acc,
        passwordHash: hash,
        salt,
        authProvider: acc.email === 'spanduniha@gmail.com' ? 'firebase' : 'local',
        createdAt: now,
      });
    }

    // If ADMIN_BOOTSTRAP_PASSCODE is explicitly provided via environment secret, configure local admin login
    const envPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
    if (envPasscode && envPasscode.length >= 8) {
      const admin = this.accounts.get('spanduniha@gmail.com')!;
      const { hash, salt } = hashPassword(envPasscode);
      admin.passwordHash = hash;
      admin.salt = salt;
      this.localAdminClaimed = true;
    }
  }

  public isLocalAdminSetupRequired(): boolean {
    const envPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
    if (envPasscode && envPasscode.length >= 8) return false;
    return !this.localAdminClaimed;
  }

  public claimLocalAdmin(email: string, displayName: string, password: string): { user: AuthUser; token: string } {
    if (!this.isLocalAdminSetupRequired()) {
      throw new Error('Local administrator credentials have already been configured.');
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleanEmail)) throw new Error('Enter a valid email address.');
    if (password.length < 8) throw new Error('Password must be at least 8 characters.');

    const { hash, salt } = hashPassword(password);
    const existing = this.accounts.get(cleanEmail);
    const account: StoredAccount = existing
      ? {
          ...existing,
          displayName: displayName.trim() || existing.displayName,
          role: 'Administrator',
          passwordHash: hash,
          salt,
          authProvider: 'local',
        }
      : {
          id: `usr-${crypto.randomUUID().slice(0, 8)}`,
          email: cleanEmail,
          displayName: displayName.trim() || 'Utility Administrator',
          role: 'Administrator',
          department: 'Central Water Control Authority',
          passwordHash: hash,
          salt,
          authProvider: 'local',
          createdAt: new Date().toISOString(),
        };

    this.accounts.set(cleanEmail, account);
    this.localAdminClaimed = true;
    return this.createSession(account);
  }

  public register(input: {
    email: string;
    password: string;
    displayName: string;
    department?: string;
  }): { user: AuthUser; token: string } {
    const cleanEmail = input.email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleanEmail)) throw new Error('Please enter a valid email address.');
    if (input.password.length < 8) throw new Error('Password must be at least 8 characters long.');
    if (!input.displayName.trim() || input.displayName.trim().length < 2) {
      throw new Error('Full name must be at least 2 characters.');
    }
    if (this.accounts.has(cleanEmail)) {
      throw new Error('An account with this email already exists.');
    }

    const { hash, salt } = hashPassword(input.password);
    const account: StoredAccount = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      email: cleanEmail,
      displayName: input.displayName.trim().slice(0, 100),
      // Prevent self-assigned privilege escalation: new sign-ups default to Water Management Officer
      role: 'Water Management Officer',
      department: (input.department?.trim() || 'Distribution Operations').slice(0, 100),
      passwordHash: hash,
      salt,
      authProvider: 'local',
      createdAt: new Date().toISOString(),
    };

    this.accounts.set(cleanEmail, account);
    return this.createSession(account);
  }

  public login(email: string, password: string): { user: AuthUser; token: string } {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) throw new Error('Email and password are required.');
    const account = this.accounts.get(cleanEmail);
    if (!account || !verifyPassword(password, account.passwordHash, account.salt)) {
      throw new Error('Invalid email or password.');
    }
    return this.createSession(account);
  }

  public createDemoSession(role: UserRole = 'Administrator'): { user: AuthUser; token: string } {
    const email =
      role === 'Administrator'
        ? 'demo.admin@aquasentinel.local'
        : 'demo.officer@aquasentinel.local';
    let account = this.accounts.get(email);
    if (!account) {
      const { hash, salt } = hashPassword(crypto.randomBytes(24).toString('hex'));
      account = {
        id: role === 'Administrator' ? 'usr-demo-admin' : 'usr-demo-officer',
        email,
        displayName: role === 'Administrator' ? 'Demo Utility Administrator' : 'Demo Water Officer',
        role,
        department:
          role === 'Administrator'
            ? 'Control Centre Sandbox (Simulated Data)'
            : 'District Monitoring Sandbox (Simulated Data)',
        passwordHash: hash,
        salt,
        authProvider: 'demo',
        createdAt: new Date().toISOString(),
      };
      this.accounts.set(email, account);
    }
    return this.createSession(account);
  }

  public exchangeFirebaseProfile(profile: {
    uid: string;
    email: string;
    displayName: string;
  }): { user: AuthUser; token: string } {
    const cleanEmail = profile.email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleanEmail)) throw new Error('Valid email is required for sign-in.');
    const existing = this.accounts.get(cleanEmail);
    const role: UserRole =
      cleanEmail === 'spanduniha@gmail.com'
        ? 'Administrator'
        : existing?.role ?? 'Water Management Officer';

    const { hash, salt } = hashPassword(crypto.randomBytes(24).toString('hex'));
    const account: StoredAccount = existing
      ? {
          ...existing,
          displayName: profile.displayName || existing.displayName,
          role,
          authProvider: 'firebase',
        }
      : {
          id: profile.uid.slice(0, 64),
          email: cleanEmail,
          displayName: (profile.displayName || 'Utility Operator').slice(0, 100),
          role,
          department: 'Municipal Water Authority',
          passwordHash: hash,
          salt,
          authProvider: 'firebase',
          createdAt: new Date().toISOString(),
        };

    this.accounts.set(cleanEmail, account);
    return this.createSession(account);
  }

  public requestPasswordReset(email: string): { resetCode: string; expiresAt: string } {
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleanEmail)) throw new Error('Enter a valid registered email address.');
    const account = this.accounts.get(cleanEmail);
    if (!account) {
      throw new Error('No registered operator account found for that email address.');
    }
    const code = `AQ-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const expiresAt = Date.now() + 15 * 60_000;
    this.resetTokens.set(cleanEmail, { email: cleanEmail, code, expiresAt });
    return { resetCode: code, expiresAt: new Date(expiresAt).toISOString() };
  }

  public completePasswordReset(email: string, resetCode: string, newPassword: string): void {
    const cleanEmail = email.trim().toLowerCase();
    if (newPassword.length < 8) {
      throw new Error('New password must be at least 8 characters.');
    }
    const tokenRecord = this.resetTokens.get(cleanEmail);
    if (!tokenRecord || tokenRecord.code !== resetCode.trim().toUpperCase()) {
      throw new Error('Invalid or expired password reset code.');
    }
    if (Date.now() > tokenRecord.expiresAt) {
      this.resetTokens.delete(cleanEmail);
      throw new Error('Password reset code has expired. Request a new code.');
    }
    const account = this.accounts.get(cleanEmail);
    if (!account) throw new Error('Account not found.');

    const { hash, salt } = hashPassword(newPassword);
    account.passwordHash = hash;
    account.salt = salt;
    this.resetTokens.delete(cleanEmail);
  }

  public verifySession(token: string): AuthUser | null {
    const record = this.sessions.get(token);
    if (!record) return null;
    if (Date.now() > record.expiresAt) {
      this.sessions.delete(token);
      return null;
    }
    for (const acc of this.accounts.values()) {
      if (acc.id === record.userId) {
        return this.toPublicUser(acc);
      }
    }
    return null;
  }

  public revokeSession(token: string): void {
    this.sessions.delete(token);
  }

  public listUsers(): AuthUser[] {
    return Array.from(this.accounts.values()).map((acc) => this.toPublicUser(acc));
  }

  public updateUserRole(userId: string, role: UserRole): AuthUser {
    if (role !== 'Administrator' && role !== 'Water Management Officer') {
      throw new Error('Invalid role specified.');
    }
    for (const acc of this.accounts.values()) {
      if (acc.id === userId) {
        acc.role = role;
        return this.toPublicUser(acc);
      }
    }
    throw new Error('User not found.');
  }

  private createSession(account: StoredAccount): { user: AuthUser; token: string } {
    const raw = crypto.randomBytes(24).toString('hex');
    const sig = crypto
      .createHmac('sha256', this.sessionSecret)
      .update(`${account.id}:${raw}`)
      .digest('hex')
      .slice(0, 24);
    const token = `${raw}.${sig}`;
    this.sessions.set(token, {
      token,
      userId: account.id,
      expiresAt: Date.now() + 12 * 3600_000,
    });
    return { user: this.toPublicUser(account), token };
  }

  private toPublicUser(acc: StoredAccount): AuthUser {
    return {
      id: acc.id,
      email: acc.email,
      displayName: acc.displayName,
      role: acc.role,
      department: acc.department,
      authProvider: acc.authProvider,
      createdAt: acc.createdAt,
    };
  }
}
