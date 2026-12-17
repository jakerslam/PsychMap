import pg from "pg";
import { readFile } from "node:fs/promises";
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
try {
  for (const file of ["001.sql","002.sql","003.sql","004.sql","005.sql","006.sql"])
    await pool.query(await readFile(new URL("../migrations/"+file,import.meta.url),"utf8"));
} finally {await pool.end();}
