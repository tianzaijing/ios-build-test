import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(10).max(72),
  displayName: z.string().trim().min(1).max(80).optional(),
}).strict();
const hashToken = value => createHash('sha256').update(value).digest('hex');
const secrets = () => {
  if ((process.env.JWT_SECRET || '').length < 32) throw new Error('JWT_SECRET must contain at least 32 characters');
  return process.env.JWT_SECRET;
};
export const hashPassword = password => bcrypt.hash(password, 12);
export const verifyPassword = (password, hash) => bcrypt.compare(password, hash);

export async function issueTokens(pool, account) {
  const accessToken = jwt.sign({ role: account.is_admin ? 'admin' : 'user' }, secrets(), { subject: account.id, expiresIn: '15m', issuer: 'renqing-ledger' });
  const refreshToken = randomUUID() + '.' + randomUUID();
  const sessionId = randomUUID();
  await pool.query('INSERT INTO refresh_sessions(id,account_id,token_hash,expires_at) VALUES($1,$2,$3,now()+interval \'30 days\')', [sessionId, account.id, hashToken(refreshToken)]);
  return { accessToken, refreshToken, expiresIn: 900, account: { id: account.id, email: account.email, displayName: account.display_name, isAdmin: account.is_admin } };
}

export function authenticate(pool) {
  return async (req, res, next) => {
    try {
      const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      const payload = jwt.verify(token, secrets(), { issuer: 'renqing-ledger' });
      const result = await pool.query('SELECT id,email,display_name,is_admin,disabled_at FROM accounts WHERE id=$1', [payload.sub]);
      const account = result.rows[0];
      if (!account || account.disabled_at) return res.status(401).json({ error: '登录已失效，请重新登录' });
      req.account = account;
      next();
    } catch (error) { res.status(401).json({ error: error.name === 'TokenExpiredError' ? '登录已过期，请重新登录' : '登录凭证无效' }); }
  };
}

export const tokenHash = hashToken;
