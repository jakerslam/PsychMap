import pg from "pg";
import assert from "node:assert/strict";
if (!process.env.DATABASE_URL?.includes("psychmap_phase3_test")) throw new Error("Use disposable test database");
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
const c=await pool.connect();
try {
  const role=await c.query("SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user");
  assert.equal(role.rows[0].rolsuper,false);assert.equal(role.rows[0].rolbypassrls,false);
  await c.query("BEGIN");
  await c.query("SELECT set_config('psychmap.subject','rls-a',true)");
  await c.query("INSERT INTO pm_subjects VALUES('rls-a') ON CONFLICT DO NOTHING");
  await c.query("SELECT set_config('psychmap.subject','rls-b',true)");
  assert.equal((await c.query("SELECT * FROM pm_subjects WHERE id='rls-a'")).rowCount,0);
  await c.query("SAVEPOINT check_write");
  await assert.rejects(c.query("INSERT INTO pm_subjects VALUES('rls-a')"));
  await c.query("ROLLBACK TO SAVEPOINT check_write");
  await c.query("ROLLBACK");
  console.log("Non-owner RLS read and write isolation passed");
} finally {await c.query("ROLLBACK").catch(()=>{});c.release();await pool.end();}
