# RNLI station visit tracker

Iolo's personal fundraiser. Not an official RNLI site.

- Plain HTML, CSS and JavaScript, no build step. Meant for GitHub Pages, with its own Supabase project.
- `node tools/serve.mjs` runs a private test copy at http://localhost:5865/?demo with made-up visits.
- `tests/run.sh` runs everything: planner sums, database rules in a real Postgres, and the visit flow in Chromium and WebKit.
- `node tools/build-stations.mjs` refreshes the station list and prints anything new, renamed, moved or removed. Update `data/notes.json` and the `checked` date with it.
- `private/` is never committed.

## Station data
RNLI Lifeboat Station Locations, RNLI Open Data. Total 238, dataset updated December 2026, checked 26 December 2026.
Contains Open Data licensed under the GIS Open Data Licence. The credit in the footer is a licence condition.

## Privacy rules built in
- A visit is hidden from the public for 3 hours by default, so it does not show where Iolo is right now. The database enforces this.
- Photos are redrawn and stripped of EXIF, XMP and IPTC data before upload.
- Notes with an email address or phone number are refused by the page and the database.
- Trip plans are in a private table that visitors cannot read. Start places and stations go to OSRM and Nominatim, with no name attached, to work out drives.

## Supabase
Connected 27 December 2026: project `rnli-tracker` (ref `heomujjphhdgjcfcuyfv`), separate from the planner's project in the same account. Never touch the planner project.
1. Done: `supabase/migrations/*.sql` and `private/seed.sql` run once. Sign-ups are off.
2. Iolo makes the single owner account in the dashboard: Authentication, Users, Add user, Create new user, with Auto Confirm ticked. The database refuses any other email.
3. Run `node tests/live-visitor.mjs` to check the real database as a visitor. It is safe to repeat.
4. `localhost:5865` uses the real database. `localhost:5865/?demo` uses made-up visits.
