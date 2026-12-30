// Runs the real migration in a throwaway Postgres. PGLITE=path/to/@electric-sql/pglite/dist/index.js node --test tests/rules.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFile } from 'node:fs/promises'; import { pathToFileURL } from 'node:url';
const { PGlite } = await import(pathToFileURL(process.env.PGLITE)); const db = new PGlite();
await db.exec(`create role anon nologin; create role authenticated nologin; create schema auth; create schema storage;
 create table auth.users(id uuid primary key default gen_random_uuid(), email text);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true),'')::uuid $$;
 create table storage.buckets(id text primary key, name text, public bool, file_size_limit bigint, allowed_mime_types text[]);
 create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text); alter table storage.objects enable row level security;
 grant usage on schema auth, storage to anon, authenticated; grant all on storage.objects to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
 alter default privileges in schema public grant all on tables to anon, authenticated;`);
for (const f of ['20261226000000_tracker', '20261227000000_no_target', '20261230000000_photo_order', '20261231000000_trips']) await db.exec(await readFile(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), 'utf8'));
const me = '11111111-1111-1111-1111-111111111111', other = '22222222-2222-2222-2222-222222222222';
const as = async (role, uid, sql) => { await db.exec(`set request.uid='${uid || ''}'; set role ${role}`); try { return await db.query(sql); } finally { await db.exec('reset role'); } };
const no = (role, uid, sql) => assert.rejects(as(role, uid, sql), sql);
test('only the owner email can sign up, once', async () => {
  await assert.rejects(db.query(`insert into auth.users(id,email) values('${other}','x@x.com')`));
  await db.exec(`insert into private.owner(email) values('Owner@Test.local')`);
  await assert.rejects(db.query(`insert into auth.users(id,email) values('${other}','x@x.com')`));
  await db.query(`insert into auth.users(id,email) values('${me}','owner@test.local')`);
  await assert.rejects(db.query(`insert into auth.users(email) values('owner@test.local')`));
  assert.equal((await as('authenticated', me, 'select public.is_owner() o')).rows[0].o, true); assert.equal((await as('authenticated', other, 'select public.is_owner() o')).rows[0].o, false); assert.equal((await as('anon', '', 'select public.is_owner() o')).rows[0].o, false); });
test('owner adds visits and photos', async () => {
  await as('authenticated', me, `insert into visits(station_id,visited_on,note,public_from) values('1111','2026-01-02','Shannon 13-60', now()-interval '1 minute')`);
  await as('authenticated', me, `insert into visits(station_id,visited_on) values('2222','2026-01-02')`);
  for (const s of ['1111', '2222']) await as('authenticated', me, `insert into photos(station_id,path,thumb_path,width,height) values('${s}','${s}/a.jpg','${s}/b.jpg',10,10)`);
  await as('authenticated', me, `insert into storage.objects(bucket_id,name) values('photos','1111/a.jpg')`);
  await no('authenticated', me, `insert into visits(station_id,visited_on) values('3333', current_date + 3)`); await no('authenticated', me, `update visits set note='ring 07700 900123'`); await no('authenticated', me, `update visits set note='a@b.com'`); });
test('visitors see only public visits and photos, and no timing', async () => {
  assert.deepEqual((await as('anon', '', 'select station_id from visits')).rows, [{ station_id: '1111' }]); assert.deepEqual((await as('anon', '', 'select station_id from photos')).rows, [{ station_id: '1111' }]);
  for (const q of ['select public_from from visits', 'select created_at from visits', 'select created_at from photos', 'select * from visits', 'select * from date_suggestions', 'select * from private.owner']) await no('anon', '', q);
  assert.equal((await as('anon', '', 'select * from storage.objects')).rows.length, 0); });
test('visitors cannot add, edit or delete anything', async () => {
  for (const t of ['visits', 'photos', 'settings', 'date_suggestions']) { await no('anon', '', `delete from ${t}`); await no('anon', '', `truncate ${t}`); }
  await no('anon', '', `insert into visits(station_id) values('4444')`); await no('anon', '', `update visits set note='x'`); await no('anon', '', `update settings set raised=9`); await no('anon', '', `insert into photos(station_id,path,thumb_path,width,height) values('1111','1111/z','1111/y',1,1)`);
  await no('anon', '', `insert into storage.objects(bucket_id,name) values('photos','x.jpg')`); assert.equal((await as('anon', '', 'delete from storage.objects returning id')).rows.length, 0); });
test('another signed-in person cannot change or read private things', async () => {
  await no('authenticated', other, `insert into visits(station_id) values('4444')`); await no('authenticated', other, `insert into storage.objects(bucket_id,name) values('photos','x.jpg')`);
  for (const q of [`update visits set note='x' returning station_id`, 'delete from visits returning station_id', 'delete from photos returning id', 'update settings set raised=9 returning id', 'select * from visits', 'select * from date_suggestions', 'delete from storage.objects returning id']) assert.equal((await as('authenticated', other, q)).rows.length, 0, q); });
test('owner can edit and undo', async () => {
  assert.equal((await as('authenticated', me, `update settings set raised=425 returning id`)).rows.length, 1); await no('authenticated', me, `update settings set donate_url='https://evil.example/'`);
  await as('authenticated', me, `delete from visits where station_id='1111'`); assert.equal((await db.query(`select count(*)::int n from photos where station_id='1111'`)).rows[0].n, 0); assert.equal((await as('authenticated', me, `delete from storage.objects returning id`)).rows.length, 1); });
test('trips are private to the owner and old copies cannot overwrite', async () => {
  const id = '33333333-3333-3333-3333-333333333333', add = `insert into trips(id,name,data) values('${id}','Secret trip','{"days":[]}') returning rev`;
  await no('anon', '', add); await no('authenticated', other, add); assert.equal((await as('authenticated', me, add)).rows[0].rev, 1);
  for (const q of ['select * from trips', 'select name from trips', `update trips set name='x'`, 'delete from trips', 'truncate trips']) await no('anon', '', q);
  for (const q of ['select * from trips', `update trips set name='x' returning id`, 'delete from trips returning id']) assert.equal((await as('authenticated', other, q)).rows.length, 0, q);
  assert.equal((await as('authenticated', me, `update trips set name='New' where id='${id}' and rev=1 returning rev`)).rows[0].rev, 2); assert.equal((await as('authenticated', me, `update trips set name='Old' where id='${id}' and rev=1 returning rev`)).rows.length, 0);
  await no('authenticated', me, `update trips set data='[]'`); assert.equal((await as('authenticated', me, 'delete from trips returning id')).rows.length, 1); });
