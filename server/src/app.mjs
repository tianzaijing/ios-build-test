import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { authenticate, credentialsSchema, hashPassword, issueTokens, tokenHash, verifyPassword } from './auth.mjs';

const storeSchema = z.object({ version: z.literal(1), contacts: z.array(z.unknown()), books: z.array(z.unknown()), entries: z.array(z.unknown()), settlements: z.array(z.unknown()), reminders: z.array(z.unknown()), members: z.array(z.unknown()), relations: z.array(z.string()), occasions: z.array(z.string()) }).passthrough();
const syncSchema = z.object({ familyId: z.string().uuid(), baseRevision: z.number().int().min(0), store: storeSchema }).strict();
const invitationSchema = z.object({ email: z.string().trim().toLowerCase().email().max(254), role: z.enum(['editor','viewer']).default('editor') }).strict();
const tokenSecret = () => {
  if ((process.env.JWT_SECRET || '').length < 32) throw new Error('JWT_SECRET must contain at least 32 characters');
  return process.env.JWT_SECRET;
};
const sendError = (res, status, error) => res.status(status).json({ error });

export function createApp(pool) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', process.env.TRUST_PROXY === '1' ? 1 : false);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' }, contentSecurityPolicy: false }));
  const origins = (process.env.CORS_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean);
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (!origin) return next();
    if (origins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Vary', 'Origin');
      if (req.method === 'OPTIONS') return res.status(204).end();
      return next();
    }
    return sendError(res, 403, '此来源不能访问服务');
  });
  app.use(express.json({ limit: '12mb', strict: true }));
  app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: true, legacyHeaders: false }));
  app.get('/health', async (_req, res) => {
    try { await pool.query('SELECT 1'); res.json({ ok: true, service: 'renqing-ledger-api' }); }
    catch { sendError(res, 503, '数据库暂不可用'); }
  });

  app.post('/api/auth/register', async (req, res, next) => {
    try {
      const input = credentialsSchema.parse(req.body);
      if (!input.displayName) return sendError(res, 400, '请填写姓名');
      const id = randomUUID();
      const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
      const result = await pool.query('INSERT INTO accounts(id,email,password_hash,display_name,is_admin) VALUES($1,$2,$3,$4,$5) RETURNING id,email,display_name,is_admin', [id, input.email, await hashPassword(input.password), input.displayName, input.email === adminEmail]);
      const tokens = await issueTokens(pool, result.rows[0]);
      res.status(201).json(tokens);
    } catch (error) { if (error.code === '23505') return sendError(res, 409, '这个邮箱已经注册'); next(error); }
  });
  app.post('/api/auth/login', async (req, res, next) => {
    try {
      const input = credentialsSchema.omit({ displayName: true }).parse(req.body);
      const result = await pool.query('SELECT * FROM accounts WHERE email=$1', [input.email]);
      const account = result.rows[0];
      if (!account || !(await verifyPassword(input.password, account.password_hash))) return sendError(res, 401, '邮箱或密码不正确');
      if (account.disabled_at) return sendError(res, 403, '此账号已停用，请联系管理员');
      await pool.query('UPDATE accounts SET last_login_at=now() WHERE id=$1', [account.id]);
      res.json(await issueTokens(pool, account));
    } catch (error) { next(error); }
  });
  app.post('/api/auth/refresh', async (req, res, next) => {
    try {
      const token = z.string().min(32).max(200).parse(req.body?.refreshToken);
      const currentHash = tokenHash(token);
      const result = await pool.query('SELECT s.id,a.id AS account_id,a.email,a.display_name,a.is_admin,a.disabled_at FROM refresh_sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now()', [currentHash]);
      const row = result.rows[0];
      if (!row || row.disabled_at) return sendError(res, 401, '登录已失效，请重新登录');
      await pool.query('UPDATE refresh_sessions SET revoked_at=now() WHERE id=$1', [row.id]);
      res.json(await issueTokens(pool, { id: row.account_id, email: row.email, display_name: row.display_name, is_admin: row.is_admin }));
    } catch (error) { next(error); }
  });
  app.post('/api/auth/logout', authenticate(pool), async (req, res, next) => {
    try { await pool.query('UPDATE refresh_sessions SET revoked_at=now() WHERE account_id=$1 AND revoked_at IS NULL', [req.account.id]); res.json({ ok: true }); }
    catch (error) { next(error); }
  });
  app.get('/api/auth/me', authenticate(pool), (req, res) => res.json({ id: req.account.id, email: req.account.email, displayName: req.account.display_name, isAdmin: req.account.is_admin }));

  const auth = authenticate(pool);
  app.get('/api/sync', auth, async (req, res, next) => {
    try {
      const result = await pool.query('SELECT f.id,f.name,f.revision,f.store_json,f.updated_at,m.role FROM family_members m JOIN families f ON f.id=m.family_id WHERE m.account_id=$1', [req.account.id]);
      res.json(result.rows[0] ? { ...result.rows[0], store: result.rows[0].store_json } : { familyId: null });
    } catch (error) { next(error); }
  });
  app.post('/api/sync', auth, async (req, res, next) => {
    const client = await pool.connect();
    try {
      const input = syncSchema.parse(req.body);
      const json = JSON.stringify(input.store);
      if (Buffer.byteLength(json, 'utf8') > 10 * 1024 * 1024) return sendError(res, 413, '账本超过 10 MB，请先检查数据');
      await client.query('BEGIN');
      const membership = await client.query('SELECT role FROM family_members WHERE family_id=$1 AND account_id=$2 FOR UPDATE', [input.familyId, req.account.id]);
      if (!membership.rows[0]) { await client.query('ROLLBACK'); return sendError(res, 403, '你不属于这个家庭账本'); }
      if (membership.rows[0].role === 'viewer') { await client.query('ROLLBACK'); return sendError(res, 403, '当前账号只有查看权限'); }
      const family = await client.query('SELECT revision FROM families WHERE id=$1 FOR UPDATE', [input.familyId]);
      if (!family.rows[0] || Number(family.rows[0].revision) !== input.baseRevision) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: '账本已在其他设备更新，请先同步最新数据再继续', revision: Number(family.rows[0]?.revision ?? -1) });
      }
      const updated = await client.query('UPDATE families SET store_json=$2::jsonb,store_bytes=$3,revision=revision+1,updated_at=now() WHERE id=$1 RETURNING revision,updated_at', [input.familyId, json, Buffer.byteLength(json, 'utf8')]);
      await client.query('COMMIT');
      res.json(updated.rows[0]);
    } catch (error) { await client.query('ROLLBACK').catch(() => {}); next(error); }
    finally { client.release(); }
  });
  app.post('/api/sync/create-family', auth, async (req, res, next) => {
    const client = await pool.connect();
    try {
      const input = z.object({ name: z.string().trim().min(1).max(100), store: storeSchema }).strict().parse(req.body);
      const json = JSON.stringify(input.store);
      if (Buffer.byteLength(json, 'utf8') > 10 * 1024 * 1024) return sendError(res, 413, '账本超过 10 MB，请先检查数据');
      await client.query('BEGIN');
      const existing = await client.query('SELECT family_id FROM family_members WHERE account_id=$1 FOR UPDATE', [req.account.id]);
      if (existing.rows[0]) { await client.query('ROLLBACK'); return sendError(res, 409, '账号已经加入家庭账本'); }
      const familyId = randomUUID();
      const family = await client.query('INSERT INTO families(id,name,created_by,store_json,store_bytes) VALUES($1,$2,$3,$4::jsonb,$5) RETURNING id,name,revision,updated_at', [familyId, input.name, req.account.id, json, Buffer.byteLength(json, 'utf8')]);
      await client.query('INSERT INTO family_members(family_id,account_id,role) VALUES($1,$2,\'owner\')', [familyId, req.account.id]);
      await client.query('COMMIT');
      res.status(201).json({ ...family.rows[0], role: 'owner' });
    } catch (error) { await client.query('ROLLBACK').catch(() => {}); next(error); }
    finally { client.release(); }
  });

  app.post('/api/family/invitations', auth, async (req, res, next) => {
    try {
      const input = invitationSchema.parse(req.body);
      const result = await pool.query('SELECT f.id,f.name FROM family_members m JOIN families f ON f.id=m.family_id WHERE m.account_id=$1 AND m.role=\'owner\'', [req.account.id]);
      if (!result.rows[0]) return sendError(res, 403, '只有家庭创建者可以邀请成员');
      const target = await pool.query('SELECT id,disabled_at FROM accounts WHERE email=$1', [input.email]);
      if (!target.rows[0] || target.rows[0].disabled_at) return sendError(res, 404, '该邮箱尚未注册或账号已停用');
      if (target.rows[0].id === req.account.id) return sendError(res, 400, '不能邀请自己');
      const member = await pool.query('INSERT INTO family_members(family_id,account_id,role) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING account_id,role,joined_at', [result.rows[0].id, target.rows[0].id, input.role]);
      if (!member.rows[0]) return sendError(res, 409, '该账号已经加入家庭或已有其他家庭');
      res.status(201).json({ familyId: result.rows[0].id, familyName: result.rows[0].name, member: member.rows[0] });
    } catch (error) { if (error.code === '23505') return sendError(res, 409, '该账号已经加入其他家庭'); next(error); }
  });

  app.post('/api/admin/session', async (req, res, next) => {
    try {
      const input = credentialsSchema.omit({ displayName: true }).parse(req.body);
      const result = await pool.query('SELECT * FROM accounts WHERE email=$1 AND is_admin=true', [input.email]);
      if (!result.rows[0] || result.rows[0].disabled_at || !(await verifyPassword(input.password, result.rows[0].password_hash))) return sendError(res, 401, '管理员邮箱或密码不正确');
      res.json(await issueTokens(pool, result.rows[0]));
    } catch (error) { next(error); }
  });
  app.get('/api/admin/overview', auth, async (req, res, next) => {
    try {
      if (!req.account.is_admin) return sendError(res, 403, '只有管理员可以进入后台');
      const [accounts, families, recent] = await Promise.all([
        pool.query('SELECT count(*) AS total,count(*) FILTER(WHERE disabled_at IS NULL) AS active FROM accounts'),
        pool.query('SELECT count(*) AS total,coalesce(sum(store_bytes),0) AS bytes FROM families'),
        pool.query('SELECT id,email,display_name,is_admin,disabled_at,created_at,last_login_at FROM accounts ORDER BY created_at DESC LIMIT 100'),
      ]);
      res.json({ accounts: accounts.rows[0], families: families.rows[0], recentAccounts: recent.rows });
    } catch (error) { next(error); }
  });
  app.get('/api/admin/families', auth, async (req, res, next) => {
    try {
      if (!req.account.is_admin) return sendError(res, 403, '只有管理员可以进入后台');
      const rows = await pool.query('SELECT f.id,f.name,f.revision,f.store_bytes,f.created_at,f.updated_at,a.email AS owner_email,(SELECT count(*) FROM family_members m WHERE m.family_id=f.id) AS member_count FROM families f JOIN accounts a ON a.id=f.created_by ORDER BY f.updated_at DESC LIMIT 100');
      res.json(rows.rows);
    } catch (error) { next(error); }
  });
  app.put('/api/admin/accounts/:id/status', auth, async (req, res, next) => {
    try {
      if (!req.account.is_admin) return sendError(res, 403, '只有管理员可以进入后台');
      if (req.account.id === req.params.id) return sendError(res, 400, '不能停用当前管理员账号');
      const disabled = z.object({ disabled: z.boolean() }).strict().parse(req.body).disabled;
      const row = await pool.query('UPDATE accounts SET disabled_at=CASE WHEN $2 THEN now() ELSE NULL END WHERE id=$1 RETURNING id,email,display_name,disabled_at', [req.params.id, disabled]);
      if (!row.rows[0]) return sendError(res, 404, '账号不存在');
      if (disabled) await pool.query('UPDATE refresh_sessions SET revoked_at=now() WHERE account_id=$1 AND revoked_at IS NULL', [req.params.id]);
      res.json(row.rows[0]);
    } catch (error) { next(error); }
  });

  app.use((error, _req, res, _next) => {
    if (error instanceof z.ZodError) return res.status(400).json({ error: error.issues.map(issue => issue.message).join('；') });
    console.error('API request failed:', error.message);
    res.status(500).json({ error: '服务暂时无法完成操作，请稍后重试' });
  });
  return app;
}
