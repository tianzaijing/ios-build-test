import { createPool, migrate } from './db.mjs';
const pool = createPool();
try { await migrate(pool); console.log('Database tables are ready.'); }
finally { await pool.end(); }
