# Dosely — Pharmacy MVP (ApDe Project)

Express + PostgreSQL backend and React web app for the pharmacy module.
Platform & People (setup, auth, users, shops, patients, phones, notifications): **Izaz**.

## Setup

You need **Node 20+** and **PostgreSQL 14+**.
On a Mac: `brew install node postgresql@16 && brew services start postgresql@16`.

```bash
# 1. Get the code and install packages
git clone https://github.com/SkIzazAhmed/Dosely.git && cd Dosely
npm install

# 2. Point it at a database
cp .env.example .env            # then edit DATABASE_URL (user, password, port)
createdb pharmacy_mvp           # or: psql -c 'CREATE DATABASE pharmacy_mvp'

# 3. Create the tables and demo data
npm run migrate                 # applies src/db/migrations/*.sql in order
npm run seed                    # demo users, shops, staff, patients, phones, medicines, stock

# 4. Run it
npm start                       # builds the web app the first time, then open http://localhost:3000
```

Open **http://localhost:3000** in a browser and log in. Every demo user's password is `Dosely@123`:

| Email | Sees |
| --- | --- |
| `doctor@dosely.dev` | Find medicine (who has it now), send a request, follow it to the end |
| `shopkeeper@dosely.dev` | Jayanagar's request inbox: acknowledge, dispense, refer the rest; inventory and stock in |
| `owner.kor@dosely.dev` | Koramangala: accept referrals, check the patient at pickup and hand over |
| `admin@dosely.dev` | Add users (doctors with their registration number) and medicines |

The server status page (database, version, token) moved to **http://localhost:3000/status**.
`curl -H 'accept: application/json' localhost:3000/` still gives the status as JSON.

Or check it from the terminal — log in as the demo doctor (password for every demo user: `Dosely@123`):

```bash
curl -s -X POST localhost:3000/auth/login -H 'content-type: application/json' \
  -d '{"email":"doctor@dosely.dev","password":"Dosely@123"}'
```

**After `git pull`:** run `npm install && npm run migrate && npm run seed` again (`npm start` rebuilds the web app by itself). Migrations only apply what's new,
and seeds skip anything that already exists, so this is always safe.

**Run the tests:** `npm test`. They need the database from `.env`; they add their own users, shops and patients with
random names, so they don't disturb the demo data (but use a separate database if you want it spotless:
`createdb dosely_test && DATABASE_URL=postgres://…/dosely_test npm test`).

| Script | What it does |
| --- | --- |
| `npm start` | build the web app if its code changed, then run the server |
| `npm run dev` | run the server, restarting on file changes |
| `npm run dev:web` | the web app with live reload at http://localhost:5173/app/ (keep `npm run dev` running for the API) |
| `npm run build:web` | rebuild the web app into `web/dist` |
| `npm run migrate` | apply pending migrations |
| `npm run migrate:status` | list applied `[x]` and pending `[ ]` migrations |
| `npm run seed` | run `src/db/seeds/*.js` (idempotent) |
| `npm run db:setup` | migrate + seed |
| `npm test` | all unit and database tests (database tests are skipped if Postgres isn't reachable) |
| `npm run jobs:notifications` | SMS/email delivery job on its own (`-- --once` for one pass) |
| `npm run jobs:once` | request/referral jobs once |
| `npm run job:expiry`, `npm run job:low-stock` | daily stock jobs once |

### Background jobs

`npm start` runs these inside the server. Each has its own switch in `.env`:

| Jobs | Owner | Default | Switch |
| --- | --- | --- | --- |
| Notification delivery: SMS/email sending, retries (every 5 s) | Izaz | on | `NOTIFY_WORKER=off` |
| Requests/referrals: expiry, holds, reminders, patient SMS batches | Anushka | on | `JOBS_DISABLED=true` |
| Stock: expiryScan + lowStockScan (daily 06:00 India time) | Rachana | off | `ENABLE_JOBS=true` |

In development SMS and email are **stubs**: they're printed in the server log as `[SMS stub] → +91… : …`,
never really sent.

### If something goes wrong

| Problem | Fix |
| --- | --- |
| `password authentication failed` / `ECONNREFUSED` | `DATABASE_URL` in `.env` doesn't match your Postgres user, password or port. Homebrew Postgres usually needs `postgres://<your-mac-username>@localhost:5432/pharmacy_mvp` |
| `database "pharmacy_mvp" does not exist` | `createdb pharmacy_mvp` |
| `Migration … was changed after it was applied` | someone edited an applied migration; `git checkout` that file and add a new migration instead (or start a fresh database) |
| `/health` says `"db":"down"` | Postgres isn't running: `brew services start postgresql@16` |
| Port 3000 in use | `PORT=3001 npm start` |
| Login says `INVALID_CREDENTIALS` for demo users | run `npm run seed`; check `SEED_PASSWORD` in `.env` |

## Layout

```
src/
  app.js, server.js
  config/            env values (config/index.js)
  db/
    pool.js          pg Pool + query()
    transaction.js   withTransaction(fn, { client? })
    migrate.js       migration runner
    seed.js          seed runner
    migrations/      NNN_name.sql
    seeds/           NNN_name.js  -> export async function seed(client)
  middleware/        auth, rbac, idempotency, errorHandler
  shared/            errors, enums, validate, password, jwt, asyncHandler
  modules/           auth, users, doctors, shops, patients, phones, notifications, …
```

## Demo logins

After `npm run seed` (password for all: `Dosely@123`, or `SEED_PASSWORD` in `.env`):

| Email | Role | Notes |
| --- | --- | --- |
| admin@dosely.dev | ADMIN | |
| doctor@dosely.dev | DOCTOR | registration no. KMC-100245, can send requests |
| doctor.noreg@dosely.dev | DOCTOR | no registration no., can't send requests |
| shopkeeper@dosely.dev | SHOPKEEPER | OWNER of DSL-JAY-01 (Jayanagar) |
| staff@dosely.dev | SHOPKEEPER | STAFF of DSL-JAY-01 |
| owner.kor@dosely.dev | SHOPKEEPER | OWNER of DSL-KOR-02 and DSL-WHF-04 |
| owner.ind@dosely.dev | SHOPKEEPER | OWNER of DSL-IND-03 |

### Demo shops and patients

| Code | Shop | Area, pincode | Notes |
| --- | --- | --- | --- |
| DSL-JAY-01 | Jayanagar Health Pharmacy | Jayanagar, 560011 | has an OWNER and a STAFF member |
| DSL-KOR-02 | Koramangala MedPlus Point | Koramangala, 560095 | |
| DSL-IND-03 | Indiranagar Care Chemists | Indiranagar, 560038 | no coordinates |
| DSL-WHF-04 | Whitefield Night Pharmacy | Whitefield, 560066 | **inactive** — can't receive requests |

Patients (added by doctor@): Arjun Mehta, Priya Nair, Rohan Das (child), Lakshmi Iyer (senior),
Sam Thomas (no DOB/gender), Meera Pillai. Look ids up with `GET /shops?search=DSL-` and `GET /patients`,
or in SQL by `code` / `full_name` — don't hard-code ids.

```bash
curl -s -X POST localhost:3000/auth/login -H 'content-type: application/json' \
  -d '{"email":"doctor@dosely.dev","password":"Dosely@123"}'
# → { "token": "eyJ…", "tokenType": "Bearer", "expiresIn": "1d", "user": { … } }
curl -s localhost:3000/auth/me -H "authorization: Bearer <token>"
```

## API so far

All routes except `POST /auth/login` need `Authorization: Bearer <token>`.
`POST` routes that create something need an `Idempotency-Key` header (any unique string, e.g. a UUID).

| Method & path | Who | What |
| --- | --- | --- |
| POST /auth/login | anyone | `{ email \| phone, password }` → token + user (phone must be verified) |
| GET /auth/google | anyone | starts "Sign in with Google" — `?redirect=<frontend url>`, or `?json=true` for `{ url }` |
| GET /auth/google/callback | Google redirects here | → Dosely token (JSON, or `<redirect>#token=…`) — see Sign in with Google |
| GET /auth/me | logged in | current user (+ `doctor` profile for doctors, `google: { linked, email }`) |
| POST /users | ADMIN | `{ role, fullName, email?, password }` |
| GET /users | ADMIN | `?role=&isActive=&search=&limit=&offset=` |
| GET /users/:id | self or ADMIN | |
| PATCH /users/:id | self or ADMIN | `{ fullName?, email?, password?, currentPassword? }` — role can't change |
| DELETE /users/:id | ADMIN | deactivates (no hard delete) |
| POST /users/:id/activate | ADMIN | |
| POST /doctors | DOCTOR (own) or ADMIN (`userId`) | `{ registrationNo?, specialization?, qualification?, clinicName? }` |
| GET /doctors, /doctors/:id | logged in | list / one |
| GET /doctors/me | DOCTOR | own profile, incl. `canSendRequests` |
| PATCH /doctors/:id | that doctor or ADMIN | |
| DELETE /doctors/:id, POST /doctors/:id/activate | ADMIN | deactivate / activate |
| POST /shops | SHOPKEEPER (becomes OWNER) or ADMIN (`ownerUserId`) | `{ name, code, drugLicenceNo, address, area, city?, pincode, latitude?, longitude? }` |
| GET /shops | logged in | `?search=&area=&pincode=&isActive=&mine=true&limit=&offset=` |
| GET /shops/:shopId | logged in | includes `myRole` (OWNER / STAFF / null) |
| PATCH /shops/:shopId | OWNER or ADMIN | any shop field |
| DELETE /shops/:shopId, POST /shops/:shopId/activate | OWNER or ADMIN | deactivate / activate |
| GET /shops/:shopId/staff | shop staff or ADMIN | `?includeRemoved=true` |
| POST /shops/:shopId/staff | OWNER or ADMIN | `{ userId, staffRole? = STAFF }` — SHOPKEEPER users only |
| PATCH /shops/:shopId/staff/:userId | OWNER or ADMIN | `{ staffRole }` |
| DELETE /shops/:shopId/staff/:userId | OWNER or ADMIN | remove; the last OWNER can't be removed or demoted |
| POST /patients | DOCTOR, SHOPKEEPER, ADMIN | `{ fullName, dateOfBirth? (YYYY-MM-DD), gender? }` |
| GET /patients | DOCTOR, SHOPKEEPER, ADMIN | `?search=&phone=&isActive=&mine=true&limit=&offset=` — phone matched after normalising |
| GET /patients/:id, PATCH /patients/:id | DOCTOR, SHOPKEEPER, ADMIN | responses include `age` |
| DELETE /patients/:id | creator or ADMIN | deactivate; `POST /patients/:id/activate` (ADMIN) |
| GET /{users,patients,shops}/:id/phones | see Phone numbers | `?includeRemoved=true`; primary first |
| POST /{users,patients,shops}/:id/phones | see Phone numbers | `{ number, label? = MOBILE, isPrimary? }` → phone + `warnings` |
| PATCH /{users,patients,shops}/:id/phones/:phoneId | see Phone numbers | `{ number?, label?, isPrimary? }` — new digits reset verification (P12) |
| DELETE /{users,patients,shops}/:id/phones/:phoneId | see Phone numbers | deactivate |
| POST /phones/:phoneId/verify | staff confirmation (see P11–P13) | marks VERIFIED, clears UNREACHABLE |
| GET /notifications | logged in | own in-app inbox: `?unreadOnly=&limit=&before=` |
| POST /notifications/:id/read, POST /notifications/read-all | logged in | |

### Using auth in your module (Rachana, Anushka)

```js
const { authenticate } = require('../../middleware/auth');
const { requireRole, requireShopStaff } = require('../../middleware/rbac');
const { idempotency } = require('../../middleware/idempotency');
const doctors = require('../doctors/doctors.service');

router.use(authenticate);                                   // sets req.user = { id, role, fullName, email, … }
router.post('/', requireRole('DOCTOR'), idempotency(), asyncHandler(async (req, res) => {
  const doctor = await doctors.assertCanSendRequests(req.user.id); // throws DOCTOR_REG_NO_REQUIRED
  …
}));
router.patch('/shops/:shopId/inventory/:id', requireShopStaff(), …);  // any active staff → req.shopStaff = { shopId, staffRole }
router.post('/shops/:shopId/thresholds', requireShopStaff({ owner: true }), …); // OWNER only
```

### Shop and patient helpers (Commit 3)

```js
const shops = require('../shops/shops.service');
const patients = require('../patients/patients.service');

await shops.assertCanReceiveRequests(shopId);   // throws NOT_FOUND / SHOP_INACTIVE (A6) — call before sending a request or referral
await patients.assertActive(patientId);          // throws NOT_FOUND / PATIENT_INACTIVE
await shops.listActiveStaffUserIds(shopId);      // [userId…] active staff with active accounts (used by notification fan-out)
await shops.listShopsForUser(userId);            // [{ shopId, staffRole }]
```

## Sign in with Google (OpenID Connect)

Optional, alongside password and phone login. Google only proves **who** someone is: the Dosely account
(role, doctor registration, shop staff role) must already exist — an ADMIN creates it as usual. After Google,
the user gets the normal Dosely JWT, so nothing else in the app changes.

- **First login** links the Dosely user whose email matches Google's **verified** email (case-insensitive).
  Later logins use Google's stable user id, so they keep working if either email changes.
- One Google account per user, one user per Google account. No account for that email → `403 OAUTH_ACCOUNT_NOT_FOUND`
  ("ask an admin to create one"); deactivated users → `403 ACCOUNT_INACTIVE`. Users without an email keep using password / phone.
- Security: authorization-code flow with **PKCE (S256)**, a single-use **state** (CSRF, 10 minutes) and a **nonce**;
  openid-client checks the ID token's signature, issuer, audience and expiry.

**Set it up (once):**
1. Google Cloud Console → *APIs & Services* → *OAuth consent screen* (External, add test users while in testing),
   then *Credentials* → *Create credentials* → *OAuth client ID* → *Web application*.
2. Add the authorised redirect URI `http://localhost:3000/auth/google/callback` (and your deployed URL later).
3. In `.env`: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` (same URI as step 2), and
   `OAUTH_ALLOWED_REDIRECTS=http://localhost:5173` (your frontend). Restart the server.

Without `GOOGLE_CLIENT_ID` the routes answer `503 OAUTH_NOT_CONFIGURED`; everything else works as before.

**From a frontend:** send the browser to `/auth/google?redirect=http://localhost:5173/after-login`. Google sends it
back through the callback to `http://localhost:5173/after-login#token=…&tokenType=Bearer&expiresIn=1d`
(or `#error=OAUTH_ACCOUNT_NOT_FOUND` etc.). Read the token from `location.hash` and use it as `Authorization: Bearer …`.
Without `?redirect`, the callback answers JSON `{ token, user, linkedNow }` — handy for trying it in a browser.

| Error | When |
| --- | --- |
| 503 `OAUTH_NOT_CONFIGURED` | `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` not set |
| 400 `OAUTH_STATE_INVALID` | login link expired (10 min), already used, or not started here |
| 403 `OAUTH_EMAIL_NOT_VERIFIED` | Google says the email isn't verified |
| 403 `OAUTH_ACCOUNT_NOT_FOUND` | no Dosely user with that email |
| 409 `OAUTH_ACCOUNT_LINKED_ELSEWHERE` | this Dosely user is already linked to another Google account |
| 502 `OAUTH_PROVIDER_ERROR` | user cancelled, bad/expired code, ID token failed checks, Google unreachable |

## Phone numbers (A9, rules P1–P13)

Who can manage numbers: **users** — themselves or ADMIN; **patients** — DOCTOR, SHOPKEEPER, ADMIN;
**shops** — anyone can read, the shop OWNER or ADMIN can change.

| Rule | What happens | Error |
| --- | --- | --- |
| P1 | Spaces, dashes, dots, brackets stripped; 10 digits, leading 0 or 91 → +91 | — |
| P2 | Must be a valid number for its country | 422 PHONE_INVALID_FORMAT |
| P3 | Indian mobiles are +91[6-9]… **and** in a mobile range (so Bengaluru 080 landlines aren't mistaken for mobiles). Landlines only as HOME / WORK / SHOP, never SMS | 422 PHONE_NOT_MOBILE |
| P4 | Same number twice on one owner (compared after normalising) | 409 PHONE_DUPLICATE_FOR_OWNER |
| P5 | Same number on two patients is allowed; response has `warnings: [{ code: 'PHONE_SHARED_WITH_PATIENT', patients: ['P**** N***'] }]` | 201 + warning |
| P6 | A verified number belongs to one user only (it's a login) | 409 PHONE_TAKEN |
| P7 | At most 5 active numbers per owner | 422 PHONE_LIMIT |
| P8 | First number becomes primary | — |
| P9 | New primary unsets the old one in the same transaction | — |
| P10 | Primary can't be removed while others exist | 409 PHONE_PRIMARY_REQUIRED |

**Edge cases 4, 9, 10** are covered end to end in `test/edge-cases.izaz.test.js`: duplicate numbers in any
spelling (4), bad formats rejected at every input and no SMS to unverified, landline or unreachable numbers (9), and
patients with no phone at all (10) — including what Anushka's referral flow sees (`getUsablePhone` → `null` → slip).

Demo numbers (seed 003): users `+91 99000 0000{1–5}` (doctor@, shopkeeper@, staff@, owner.kor@, owner.ind@ — all verified,
so `POST /auth/login { "phone": "9900000001", "password": "Dosely@123" }` works); Jayanagar shop landline `+91 80 2663 0000`;
Priya Nair and Rohan Das share `+91 98100 00102` (P5); Sam Thomas has only an **unverified** number (edge case 9);
Meera Pillai has **no phone** (edge case 10).

```js
const { normalizePhone, tryNormalize } = require('../phones/phone.validator');
normalizePhone('098765 43210');   // { e164: '+919876543210', kind: 'MOBILE', label: 'MOBILE', smsCapable: true, … }
tryNormalize('bad');              // null instead of throwing
```

DATE columns come back from the database as `'YYYY-MM-DD'` strings (not JS Dates), e.g. `dateOfBirth`, `expiryDate`.

**Anushka:** `shops` and `patients` are on `main` now (migration 003), so your 02x migration can add the
foreign keys for `stock_requests.shop_id / patient_id` and `referrals.from_shop_id / to_shop_id`.
**Rachana:** inventory can reference `shops(id)` now.

ADMIN passes `requireShopStaff` for every shop. Idempotent replays carry the header `Idempotent-Replayed: true`.

## Rate limits

Counts are kept in PostgreSQL (`rate_limit_hits`, migration 007), so every copy of the app on Vercel shares them. Callers are stored as SHA-256 hashes, never as raw IPs or emails.

| Limit | Applies to | Allowed |
| --- | --- | --- |
| `login-account` | `POST /auth/login`, per email or phone | 10 per 15 min |
| `login-ip` | `POST /auth/login`, per IP | 30 per 15 min |
| `google-ip` | `/auth/google` and its callback, per IP | 30 per 15 min |
| `api` | every other API route, per token (or IP if signed out) | 600 per min |

Not counted: the web app (`/app`), `/status`, `/health` and `/cron/run`. Over a limit the API answers `429 RATE_LIMITED` with `Retry-After`; every limited response carries `RateLimit-Limit`, `RateLimit-Remaining` and `RateLimit-Reset`. If the database can't be reached the request is let through. `RATE_LIMIT=off` turns limits off; under `npm test` they are off except in `test/rateLimit.test.js`.

## Team conventions

**Errors.** Throw `AppError` — never `res.status(…).json(…)` by hand for errors.
Every error response has this shape:

```json
{ "error": { "code": "PHONE_LIMIT_REACHED", "message": "An owner can have at most 5 phone numbers", "details": null } }
```

```js
const { AppError, fromPgError } = require('../../shared/errors');
throw new AppError('SHOP_INACTIVE');
throw AppError.validation([{ field: 'quantity', issue: 'must be > 0' }]);
// map DB constraint names to your own codes:
catch (e) { throw fromPgError(e, { inventory_shop_item_key: 'DUPLICATE' }); }
```

Add new codes to `ErrorCodes` in `src/shared/errors.js` (put them in a section for your module).

**Tables (A2).** Every table has `id bigint GENERATED ALWAYS AS IDENTITY`, `created_at`, `updated_at`,
`is_active`; foreign keys are `ON DELETE RESTRICT`; status-like columns use PostgreSQL enums.
After `CREATE TABLE`, run:

```sql
SELECT apply_conventions('my_table');        -- updated_at trigger + blocks DELETE
SELECT apply_conventions('my_log', true);    -- updated_at trigger only (deletes allowed)
```

Deactivate rows (`is_active = false`) instead of deleting them.

**Migrations.** `NNN_name.sql`, claim your number in the team chat first. Never edit a migration that is
on `main` — the runner checks checksums and stops. Add a new file instead.

**Transactions.** Anything that writes to more than one table goes through `withTransaction`, and every
query inside it uses the `client` it gives you.

## Notifications (A10) — notification.service is live

Same signatures as the Nov 4 stubs — nothing to change in your code. Rows are now real: in-app ones show up
in the person's inbox (`GET /notifications`), SMS / EMAIL ones are queued as `PENDING` for the delivery job (Commit 6).

```js
const notifications = require('../notifications/notification.service');

// Rachana — low-stock alert to every active staff member of a shop (removed staff get nothing)
await notifications.notifyShop(shopId, {
  channels: ['IN_APP'],
  type: 'LOW_STOCK',                                   // UPPER_SNAKE_CASE
  title: 'Low stock',
  body: `${itemName} is below ${threshold}`,
  data: { medicineId },
  dedupeKey: `low-stock:${shopId}:${medicineId}:${today}`,   // F6.4: once per shop + medicine per day
}, { client });             // inside your transaction: only created if you commit

// Anushka — referral SMS to a patient (≤ 160 chars). Put shopId / doctorUserId in data so the
// right person is alerted if the number turns out to be unreachable (P13).
const r = await notifications.notifyPatient(patientId, {
  type: 'REFERRAL_ACCEPTED',
  title: 'Referral',
  body: `Your medicine is ready at ${shopName}. Code ${code}`,
  data: { referralId, shopId: originShopId, doctorUserId },
  dedupeKey: `referral-sms:${referralId}`,
});
if (r.skipped.length) {
  // edge cases 9 and 10 / F4.9: no usable phone — tell staff to inform the patient in person and print the slip
  // r.skipped[0].skipReason is NO_PHONE | NO_VERIFIED_MOBILE | PHONE_UNREACHABLE
}
```

Returns `{ deduped, notifications: [{ id, channel, recipientUserId, status, phoneId, skipReason }], skipped }`.

| Channel | Who | Status when created |
| --- | --- | --- |
| IN_APP | users (a shop = all its active staff) | `SENT` — it's in their inbox |
| SMS | a user's or patient's verified, reachable mobile (primary first) | `PENDING`, or `SKIPPED` + `skipReason` |
| EMAIL | a user's email | `PENDING`, or `SKIPPED` + `NO_EMAIL` |

- **Dedupe:** a `dedupeKey` that was used before returns `{ deduped: true }` with the earlier rows and creates nothing,
  even with concurrent callers.
- **Inbox routes:** `GET /notifications?unreadOnly=&limit=&before=` → `{ items, unreadCount, nextBefore }`,
  `POST /notifications/:id/read`, `POST /notifications/read-all`.

## SMS and email delivery (A11)

`PENDING` SMS / EMAIL rows are sent by the **retryNotifications** job, which runs inside `npm start` every 5 s
(or on its own with `npm run jobs:notifications`). In development both channels are **stubs**: messages are printed
to the console (`[SMS stub] → +9198… : …`) instead of being sent.

- **SMS** go to the verified mobile picked when the notification was created; bodies over 160 characters are refused.
- **Retries:** a failed send is retried after 30 s, 1 min, 2 min, 4 min; after **5 attempts** the row is `FAILED`
  (`last_error` says why). Settings: `NOTIFY_BACKOFF_BASE_MS`, `NOTIFY_WORKER_INTERVAL_MS`.
- **Unreachable (P13):** the 3rd failed SMS in a row marks the number `UNREACHABLE` and alerts the shop / doctor.
  A message already queued keeps its remaining attempts; **new** messages skip that number until someone re-verifies it.
- A queued SMS whose number was removed, or whose digits were changed (P12), is `SKIPPED`, never sent to the wrong number.
- Several workers can run at once — rows are claimed with `FOR UPDATE SKIP LOCKED`, so nothing is sent twice.
- Try failures by hand: `NOTIFY_STUB_FAIL=+919810000101` in `.env` makes the stub fail that number.

## Phone verification and delivery rules (P11–P13)

| Rule | What happens | Error |
| --- | --- | --- |
| Verify | `POST /phones/:phoneId/verify` — staff confirmation (F5.3). Patients' numbers: DOCTOR / SHOPKEEPER / ADMIN; shop numbers: that shop's staff; a user's number: ADMIN or an OWNER of a shop they work at. Nobody verifies their own. | 403 FORBIDDEN |
| P11 | A user's primary must be verified: switching to an unverified number, or changing the digits of a user's primary while they have other numbers, is refused. Patients and shops may have an unverified primary, but SMS only goes to verified, reachable mobiles. | 422 PHONE_NOT_VERIFIED |
| P12 | `PATCH …/phones/:phoneId { number }` with new digits resets verification and the failure count | — |
| P13 | 3 failed SMS in a row mark a verified number `UNREACHABLE`; the shop (or the doctor / whoever added the patient) gets an in-app `PHONE_UNREACHABLE` alert. Re-verifying clears it. | — |

## Catalog and stock (Rachana)

Migrations `010`–`019` are claimed for catalog + stock.

- `010`: `generics`, `medicines`, `medicine_batches`, enums `dosage_form`, `base_unit`, `stock_movement_type`.
- `011`: `inventory` (one row per shop + batch: `quantity >= 0`, `0 <= reserved <= quantity`, `version`)
  and the `stock_movements` ledger, both referencing `shops`. `request_id` and `referral_id` have no
  foreign keys yet (`020` runs after `011`); a later migration adds them.
- `012`: `stock_thresholds` (per shop + medicine reorder level) and `stock_alerts` (one row per alert sent;
  its unique index is what stops repeats), plus `medicine_batches.expired_flagged_at`.
- `013`: stock idempotency keys may be up to 512 characters, so callers can prefix the client's
  255-character `Idempotency-Key` (e.g. `request:42:dispense:<key>`).

- Generic names are unique ignoring case. Medicines are unique on brand + manufacturer + form + strength;
  `prescription_required` defaults to true.
- Batch number is unique per medicine; `mrp` is INR per base unit (> 0); manufacture date must be before expiry.
- A medicine with no batches can be hard-deleted; once it has one, the delete maps to `409 MEDICINE_IN_USE`
  (deactivate it instead). Batches and generics are never hard-deleted.
- **Only stock.service writes stock (B6).** It switches on `dosely.stock_writer` for its own transaction;
  any other `INSERT`/`UPDATE` on `inventory` fails with `STOCK_WRITE_FORBIDDEN`. Inventory rows at 0 are kept.
- **The ledger is append-only (B5).** `UPDATE`, `DELETE` and `TRUNCATE` on `stock_movements` fail with
  `LEDGER_APPEND_ONLY`, even for superusers. The migration also creates a `dosely_app` role with
  `SELECT, INSERT` only on the ledger; in production the app should log in as a member of it.
- Every movement row's `delta` sign must match its type, and `ADJUSTMENT` / `EXPIRY_WRITE_OFF` need a `reason`.
- A batch is expired when its expiry date is today or earlier (India time); expired batches can't be added.

### Catalog API

| Method & path | Who | What |
| --- | --- | --- |
| GET /medicines | logged in | `?q=&genericId=&dosageForm=&prescriptionRequired=&isActive=&limit=&offset=` — `q` matches brand, generic and manufacturer; non-admins see active only |
| GET /medicines/:id | logged in | medicine + sellable batches (earliest expiry first) |
| POST /medicines | ADMIN | `{ brandName, genericId \| genericName, manufacturer, dosageForm, strength, baseUnit, prescriptionRequired?, batches?: [{ batchNo, manufactureDate?, expiryDate, mrp }] }` |
| PATCH /medicines/:id | ADMIN | any of the fields above except `genericName`; `baseUnit` is locked once batches exist |
| POST /medicines/:id/deactivate, /activate | ADMIN | |
| DELETE /medicines/:id | ADMIN | only while it has no batches, else `409 MEDICINE_IN_USE` |
| GET /medicines/:id/batches | logged in | `?includeExpired=true` |
| POST /medicines/:id/batches | ADMIN | `{ batchNo, manufactureDate?, expiryDate, mrp }` → `422 BATCH_EXPIRED`, `409 BATCH_NO_TAKEN` |
| GET /generics, /generics/:id | logged in | `?q=&isActive=` |
| POST /generics, PATCH /generics/:id | ADMIN | `{ name, description? }` (+ `isActive` on PATCH) → `409 GENERIC_NAME_TAKEN` |

`genericName` finds the generic ignoring case, or creates it. Batch numbers are stored trimmed and upper-case.

### stock.service contract (agree Nov 4)

`src/modules/inventory/stock.service.js` is the **only** code that changes stock. Every function takes
`opts = { client }` last to join your transaction (SAVEPOINT). Full JSDoc is in the file.

All seven functions are real (`stockIn`, `getAvailable`, `reserve`, `release` since Nov 8; `dispense`,
`adjust`, `writeOff` since Nov 10).

How it never oversells: `dispense` and `reserve` lock the medicine's inventory rows in `batch_id` order (so
multi-batch calls can't deadlock), pick earliest-expiry first, and every update is conditional on the stock
still being there. When two callers race for the last units, one wins and the other gets
`409 INSUFFICIENT_STOCK`. The same idempotency key never changes stock twice, even when both requests arrive
at once.

`reserve`: call it once per referral (inside the PENDING → ACCEPTED transition) and keep its `lines`;
`release` never takes `reserved` below 0, so calling it twice is safe. Held units can't be dispensed to
walk-ins; `dispense({ reservation: lines })` takes exactly the held units and clears the hold.

#### Stock routes

| Method & path | Who | Body → result |
| --- | --- | --- |
| POST /shops/:shopId/stock-in | shop staff | `{ medicineId, batchNo, manufactureDate?, expiryDate, mrp, quantity, reason? }` → `{ batch, batchCreated, inventory, movement, replayed }` |
| POST /shops/:shopId/dispense | shop staff | `{ medicineId, quantity, requestId?, referralId?, reservation?, reason? }` → `{ lines: [{ batchId, batchNo, expiryDate, quantity, movementId, balanceAfter }], replayed }` |
| POST /shops/:shopId/adjustments | shop OWNER | `{ batchId, delta, expectedVersion, reason }` → `{ inventory, movement, replayed }` |
| POST /shops/:shopId/write-offs | shop OWNER | `{ batchId, quantity?, expectedVersion?, reason }` → `{ inventory, movement, replayed }` |
| GET /shops/:shopId/inventory | shop staff | `?medicineId=&q=&expiring=90&expired=true&includeEmpty=true` → one row per batch, earliest expiry first, with `version` |
| GET /shops/:shopId/movements | shop staff | `?batchId=&medicineId=&type=` → ledger, newest first |
| GET /medicines/:id/availability | logged in | `?shopIds=1,2` → non-expired, unreserved units per active shop |
| GET /shops/:shopId/thresholds | shop staff | `?low=true` → reorder levels with `available` and `isLow` |
| PUT /shops/:shopId/thresholds/:medicineId | shop OWNER | `{ minQuantity }` (create or change) |
| DELETE /shops/:shopId/thresholds/:medicineId | shop OWNER | |

`GET /shops/:shopId/inventory?low=true` lists the batches of medicines that are below the shop's threshold.

#### Alerts and daily jobs (B12)

A medicine is **low** at a shop when its non-expired, unreserved units are below the shop's threshold.

| Alert | Sent by | At most |
| --- | --- | --- |
| `LOW_STOCK` | `dispense` (right after stock drops below the threshold) and `lowStockScan` | once per shop + medicine per day |
| `EXPIRY_ALERT` | `expiryScan`, batches expiring within 90 days | once per shop + batch per week |
| `BATCH_EXPIRED` | `expiryScan`, expired batches still holding units ("write them off") | once per shop + batch |

Alerts go to every active staff member of the shop through `notification.service.notifyShop` (IN_APP).
Each one is first recorded in `stock_alerts`; a repeat in the same period records and sends nothing,
even if two jobs overlap. The post-dispense check runs inside the dispense transaction, so a rolled-back
dispense leaves no alert. `expiryScan` also stamps newly expired batches with `expired_flagged_at`.

Run the jobs by hand with `npm run job:expiry` and `npm run job:low-stock`, or set `ENABLE_JOBS=true` and
the server runs both every day at 06:00 India time (and once shortly after start-up).

`npm run seed` adds demo stock: 10 common medicines (Dolo 650, Pan 40, Azithral 500, …) with batches at
Jayanagar, Koramangala and Indiranagar, a few expiring within 90 days, and thresholds where Dolo 650 and
Azithral 500 are low at Jayanagar. Re-running it adds nothing.

To edit stock safely: read the row from `/inventory`, send its `version` as `expectedVersion`; if someone
changed it meanwhile you get `409 STALE_INVENTORY` with the current version — reload and retry.
Rows at 0 units are hidden unless `includeEmpty=true`; `expired=true` lists expired batches that still hold
units, ready to write off.

ADMIN can use all of them. POST routes need `Idempotency-Key`. Errors: `422 BATCH_EXPIRED`, `409 BATCH_MISMATCH`, `409 INSUFFICIENT_STOCK`,
`409 STALE_INVENTORY`, `400 REASON_REQUIRED`, `409 SHOP_INACTIVE`, `409 MEDICINE_INACTIVE`,
`422 IDEMPOTENCY_KEY_REUSED`, `403 NOT_SHOP_STAFF` / `NOT_SHOP_OWNER`. `getAvailable` only counts active shops.

```js
const stock = require('../inventory/stock.service');

// Anushka — lookup: which shops have it? (non-expired, unreserved units)
const shops = await stock.getAvailable(medicineId, { shopIds });   // [{ shopId, medicineId, available, nearestExpiry }]

// referral accepted → hold the units; keep `lines` on the referral
const { lines } = await stock.reserve({ shopId, medicineId, quantity, referralId, performedBy: req.user.id }, { client });

// patient picks up → dispense exactly the reserved units
await stock.dispense({ shopId, medicineId, quantity, referralId, reservation: lines,
                       performedBy: req.user.id, idempotencyKey }, { client });

// referral rejected / expired → give the units back
await stock.release({ shopId, referralId, lines, performedBy: req.user.id }, { client });

// walk-in dispense (FEFO across batches); idempotencyKey is required
await stock.dispense({ shopId, medicineId, quantity, requestId, performedBy, idempotencyKey });
```

| Function | Errors |
| --- | --- |
| `stockIn({ shopId, medicineId, batchNo, expiryDate, manufactureDate?, mrp, quantity, performedBy, reason?, idempotencyKey? })` | 422 `BATCH_EXPIRED`, 409 `BATCH_MISMATCH` |
| `dispense({ shopId, medicineId, quantity, performedBy, idempotencyKey, requestId?, referralId?, reservation? })` | 409 `INSUFFICIENT_STOCK`, 409 `RESERVED_STOCK_EXPIRED` (held batch expired before pickup — edge case 3), 409 `SHOP_INACTIVE` (deactivated shop, unless finishing a real open request or accepted referral there — edge case 13) |
| `adjust({ shopId, batchId, delta, expectedVersion, reason, performedBy })` — OWNER | 409 `STALE_INVENTORY`, 400 `REASON_REQUIRED` |
| `writeOff({ shopId, batchId, quantity?, expectedVersion?, reason, performedBy })` — OWNER | 409 `STALE_INVENTORY`, 409 `INSUFFICIENT_STOCK` |
| `reserve({ shopId, medicineId, quantity, referralId, performedBy })` → `{ lines }` | 409 `INSUFFICIENT_STOCK` |
| `release({ shopId, referralId, lines, performedBy })` → `{ released }` | — |
| `getAvailable(medicineId, { shopIds? })` | — |

### Commit plan (Rachana)

| # | Due | Deliverable |
| --- | --- | --- |
| 1 | Tue Nov 4 | Migrations for generics, medicines, batches; stock.service stub with agreed signatures ✅ |
| 2 | Thu Nov 6 | Catalog services and routes: search, create, edit, deactivate, MEDICINE_IN_USE (B1–B3) ✅ |
| 3 | Sat Nov 8 | Inventory + stock_movements (grants revoked); real stockIn (B4, B5, B7) ✅ |
| 4 | Mon Nov 10 | Real dispense: FEFO, atomic update, batch-order locks, idempotency (B8); adjust, writeOff (B9) ✅ |
| 5 | Wed Nov 12 | reserve/release, STALE_INVENTORY, availability helper (B10), inventory list route ✅ |
| 6 | Fri Nov 14 | Thresholds (B11), expiryScan + lowStockScan jobs, post-dispense low-stock check (B12), seed stock ✅ |
| 7 | Sun Nov 16 | FEFO + concurrent dispense tests, edge cases 3, 5, 6, 14, 15; merge to main ✅ |

#### Tests (Rachana)

| What | File |
| --- | --- |
| FEFO planning (unit, no database) | `test/fefo.test.js` |
| Edge cases 3, 5, 6, 14, 15 end to end over the API | `test/edge-cases.api.test.js` |
| Concurrent dispense, idempotent races, reservations, owner edits | `test/dispense.db.test.js` |
| Stock-in, ledger and writer guards, reserve / release | `test/stock.db.test.js` |
| Inventory list, STALE_INVENTORY round trip, movements, availability | `test/inventory.api.test.js` |
| Thresholds, expiry and low-stock jobs, seed | `test/alerts.db.test.js` |
| Catalog constraints and API | `test/catalog.db.test.js`, `test/catalog.api.test.js` |

#### Done criteria (Rachana)

- [x] All 12 requirements (B1–B12) work through the API
- [x] Stock can't go negative or be dispensed twice, proven by the concurrent dispense tests
- [x] Edge cases 3, 5, 6, 14 and 15 have tests that pass
- [x] Seven commits pushed (v1–v7)
- [ ] Branch merged to main after review by Izaz

## Requests and referrals (Anushka)

Migration `020` (numbers 020–029 claimed for requests + referrals): `stock_requests`, `referrals`,
`request_number_counters`, enums `request_urgency`, `request_status`, `referral_status`, and
`next_request_no()` → `REQ-YYYY-NNNNNN`.

- One request = one medicine; quantity 1–10,000; it can only be sent when the requested quantity is more
  than the shop's available quantity (stored as `available_qty_snapshot`); doctor note ≤ 500 characters.
- `FULFILLED` needs `fulfilled_qty = requested_qty`; `PARTIALLY_FULFILLED` needs some but not all;
  `CLOSED` needs a reason.
- Referrals: at most 3 per request, no two live (`PENDING`/`ACCEPTED`) referrals to the same shop, and
  live referred quantity ≤ what is still unfulfilled (trigger, maps to `REFERRAL_LIMIT_REACHED` /
  `REFERRAL_QTY_EXCEEDED`). `REJECTED` needs a reason; `ACCEPTED` needs `hold_until`.
- `shop_id`, `patient_id`, `prescription_id`, `from_shop_id`, `to_shop_id` get their foreign keys in a
  later 02x migration, once those tables are on main.

State machines: `src/modules/requests/request.state.js` and `src/modules/referrals/referral.state.js`,
one `{ from, to, actor, guard }` table each. Any other move throws `409 INVALID_TRANSITION`.

### Requests API

| Method & path | Who | What |
| --- | --- | --- |
| POST /requests | DOCTOR with registration no. | `{ shopId, medicineId, quantity, urgency?, doctorNote?, patientId?, prescriptionId? }` → 201. Only when `quantity` > the shop's available stock, else `409 REQUEST_NOT_SHORT` |
| GET /requests?mine | DOCTOR | own requests, newest first |
| GET /requests?shopId= | shop staff, ADMIN | shop inbox, open statuses first |
| GET /requests/:id | sender, shop staff, ADMIN | one request |
| POST /requests/:id/acknowledge | shop staff, ADMIN | only from `SENT`, before expiry |
| POST /requests/:id/dispense | shop staff, ADMIN | `{ quantity }`, Idempotency-Key required; from `ACKNOWLEDGED`/`PARTIALLY_FULFILLED`, at most the unfulfilled qty; partial → `PARTIALLY_FULFILLED`, last units → `FULFILLED` |
| GET /inventory/availability | any logged-in user | `?medicine_id&min_qty[&near_shop_id][&limit]` — shops with ≥ min_qty non-expired, unreserved units, ranked by distance from `near_shop_id`, then same pincode, then same area |
| POST /requests/:id/close | shop staff, ADMIN | `{ reason }` (1–500 chars, else `400 CLOSE_REASON_REQUIRED`); from `ACKNOWLEDGED` or `PARTIALLY_FULFILLED` |
| POST /requests/:id/cancel | sending doctor, ADMIN | `{ reason? }`; cancels live referrals and releases held stock |

Lists take `&status=&limit=&offset=` and return `{ items: [{ prescriptionId, requests: [...] }], total, limit, offset }`:
requests sharing a prescription come back as one group. `ROUTINE` requests expire after 24 h, `URGENT` after 2 h.
Any status change the state machine doesn't allow (wrong status, or a failing guard such as "request has
expired") is `409 INVALID_TRANSITION` with `details: { from, to, actor, reason }`. Acknowledge is a
conditional update, so it can't race the expiry job. The action routes accept an optional `Idempotency-Key`.

A new request's `REQUEST_CREATED` notification (and the 201 body, as `alternatives`) lists the top 3 other
shops that can cover the shortfall (requested − available at the shop).

`POST /requests/:id/dispense` calls `stock.dispense` exactly as the stock.service contract says.

### Tests (Anushka)

- `test/referral.flow.integration.test.js` — the whole flow through the API with every real service: request →
  partial dispense → lookup → referral → accept (hold) → batched patient SMS → verified pickup → `FULFILLED`, with
  the stock ledger checked; and the no-show path (hold expires → stock released → refer elsewhere → pickup).
- `test/requests.edgecases.test.js` — one test per owned edge case: 1, 2, 7, 8, 11, 12, 13, 16.
- `test/request.state.test.js` — every allowed and refused transition and every guard.
- `test/requests.api.test.js`, `test/referrals.api.test.js`, `test/fulfilment.test.js`, `test/availability.test.js`,
  `test/requests.db.test.js` — routes, rules and DB checks. A few of these swap `stock.dispense` for a recording
  stand-in to check exactly what is passed to it; the two files above use the real one.

Until Izaz's `shops` / `shop_staff` tables land, `src/modules/requests/shopAccess.js` runs as a stub
(any shop id is active, any SHOPKEEPER is staff of every shop) and switches to the real checks by itself.

### Referrals API

| Method & path | Who | What |
| --- | --- | --- |
| POST /requests/:id/referrals | origin shop staff, ADMIN | `{ toShopId, quantity }`, Idempotency-Key required. From `ACKNOWLEDGED`, `PARTIALLY_FULFILLED` or `REFERRED`; target must be active and have the units now (else `409 INSUFFICIENT_STOCK` with `details.available`). Request → `REFERRED` |
| GET /requests/:id/referrals | anyone who can see the request | the request's referrals |
| GET /referrals?shopId=&status= | target shop staff, ADMIN | referral inbox, live ones first |
| GET /referrals/:id | origin or target staff, ADMIN | one referral |
| POST /referrals/:id/accept | target shop staff | reserves the units through `stock.reserve` and holds them for `REFERRAL_HOLD_HOURS` (default 24) |
| POST /referrals/:id/reject | target shop staff | `{ reason }` required (`400 REJECT_REASON_REQUIRED`) |
| POST /referrals/:id/cancel | origin shop staff | `{ reason? }`; releases held stock through `stock.release` |
| POST /referrals/:id/fulfil | target shop staff | `{ requestNo, phoneLast5? }`, Idempotency-Key required. Request number + last 5 digits of the patient's phone (request number alone for a slip patient), else `403 REFERRAL_VERIFICATION_FAILED`; dispenses the held units and raises the request's fulfilled qty |
| GET /referrals/:id/slip | origin or target staff | printable slip (shop name, address, request no.); `Accept: text/plain` for plain text |

Limits (C7): at most 3 referrals per request (`REFERRAL_LIMIT_REACHED`), one live referral per target shop
(`REFERRAL_DUPLICATE`), live referred quantity ≤ unfulfilled (`REFERRAL_QTY_EXCEEDED`). When a request's last
live referral ends it steps back to `PARTIALLY_FULFILLED` (something dispensed) or `ACKNOWLEDGED`. Target and
origin shops get in-app notifications for sent, accepted, rejected and cancelled referrals.

### Patient messages and jobs

- **C10:** when a referral is accepted and the patient has a usable phone, a message is queued; one SMS per
  patient and prescription goes out 10 minutes after the first one was queued, so referrals accepted within
  that window share one SMS (≤ 160 chars). No usable phone, or no patient on the request → the accept
  response carries a printable slip (`patientContact.method = 'SLIP'`). Table `patient_referral_messages`
  (migration 022).
- **C11:** `src/jobs/` — `expireRequests` (SENT past expiry → EXPIRED, doctor told), `expireReferralHolds`
  (ACCEPTED past hold → NO_SHOW, stock released, request steps back), `remindPendingReferrals` (PENDING for
  2 h → one reminder to the origin shop), all every 5 min, and `sendPatientReferralSms` every minute.
  `src/server.js` starts them unless `JOBS_DISABLED=true`; each run holds a PostgreSQL advisory lock, so only
  one instance runs a job at a time. `npm run jobs:once` runs them all once.

A patient's usable phone (`src/modules/referrals/patientPhone.js`, on Izaz's `phones.service`) is their primary
number if it is SMS-capable (verified mobile), else their first other SMS-capable number. An unverified number
(edge case 9) or no number (edge case 10) means a slip. Patient SMS and shop notifications go through Izaz's real
`notification.service`, and dispensing goes through Rachana's real `stock.dispense` — nothing is on a stub any more.

### Commit plan (Anushka)

| # | Due | Deliverable |
| --- | --- | --- |
| 1 | Tue Nov 4 | Migrations for stock_requests and referrals; request.state.js transition table ✅ |
| 2 | Thu Nov 6 | Create request (snapshot, number, urgency, expiry), doctor list, shop inbox (C1–C3) ✅ |
| 3 | Sat Nov 8 | Guards for every transition; acknowledge, close, cancel routes; state machine tests (C4, C5) ✅ |
| 4 | Mon Nov 10 | Availability lookup with ranking; dispense against a request (C6) ✅ |
| 5 | Wed Nov 12 | Referrals: create, accept with hold, reject, cancel (C7, C8) ✅ |
| 6 | Fri Nov 14 | Pickup verification, patient SMS batching + slip, expiry jobs, 2-hour reminder (C9–C11) ✅ |
| 7 | Sun Nov 16 | Referral flow integration test, edge cases 1, 2, 7, 8, 11, 12, 13, 16; merge to main |

## Commit plan (Izaz)

| # | Due | Deliverable |
| --- | --- | --- |
| 1 | Tue Nov 4 | Scaffold, migration 001 (enums + conventions), error codes, notification stubs ✅ |
| 2 | Thu Nov 6 | Users, bcrypt, JWT login, rbac + idempotency middleware, doctors ✅ |
| 3 | Sat Nov 8 | Shops, shop staff, patients + seed data ✅ |
| 4 | Mon Nov 10 | Phone numbers, validator, CRUD, rules P1–P10 ✅ |
| 5 | Wed Nov 12 | Rules P11–P13, verify route, real notification.service + inbox ✅ |
| 6 | Fri Nov 14 | SMS/email channels, retries with backoff, unreachable after 3 failures ✅ |
| 7 | Sun Nov 16 | Edge-case tests 4, 9, 10, fixes, README, merge to main ✅ |

## Web app (`/web`)

React + Vite, served by the same Express server at `/app`, so there is still one `npm start` and one port.

- `web/src/pages/` has one file per screen: `DoctorFind`, `DoctorRequests`, `ShopRequests`, `ShopRequest`, `ShopReferrals`, `ShopInventory`, `AdminUsers`, `AdminMedicines`, `Login`.
- `web/src/api.js` calls the API with the login token and adds an `Idempotency-Key` to every POST.
- `web/src/styles.css` holds the whole look: a request is a prescription slip with a stamp for its status, and the blister strip shows how much of it is filled (popped out = dispensed, green = held at another shop, white = still needed).
- Font: Atkinson Hyperlegible, bundled (no Google Fonts call), chosen so medicine names are hard to misread.
- Google sign-in returns to `/app/login`; it's on when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set.

## Deploy to Vercel

The repo is ready for Vercel's zero-config Express support. `index.js` exports the app. `vercel-build` builds
the web app, and the whole thing runs as one function. Background jobs can't run on timers there, so they run
through `GET /cron/run`: Vercel calls it once a day (`vercel.json`), and `.github/workflows/cron.yml` calls it every 5 minutes.

1. **Import the project.** On vercel.com, choose Add New → Project, pick `SkIzazAhmed/Dosely` and keep the detected settings
   (Framework: Express, no build command or output folder).
2. **Add a database.** In the project, go to Storage → Marketplace → **Neon** → Create, and connect it to the project.
   Vercel adds `DATABASE_URL` (pooled, used by the app) and `DATABASE_URL_UNPOOLED`.
3. **Add environment variables** (Settings → Environment Variables):

   | Name | Value |
   | --- | --- |
   | `JWT_SECRET` | output of `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
   | `CRON_SECRET` | another value made the same way |
   | `DB_POOL_MAX` | `5` |
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | only for Google sign-in (create a **new** secret for production) |
   | `GOOGLE_REDIRECT_URI` | `https://<your-project>.vercel.app/auth/google/callback`, also added under Authorized redirect URIs in Google Cloud |

4. **Create the tables** once, from your computer, using the direct (unpooled) URL from step 2:
   ```bash
   DATABASE_URL="<DATABASE_URL_UNPOOLED>" npm run migrate
   DATABASE_URL="<DATABASE_URL_UNPOOLED>" npm run seed   # optional: demo users, shops and stock (password Dosely@123)
   ```
   Run `npm run migrate` the same way after pulling changes that add migrations.
5. **Deploy** (Deployments → Redeploy, or push to `main`), then open `https://<your-project>.vercel.app`.
6. **Turn on the 5-minute jobs.** In GitHub, go to Settings → Secrets and variables → Actions and add `DOSELY_URL`
   (`https://<your-project>.vercel.app`) and `CRON_SECRET` (the same value as in Vercel).

SMS and email stay on the stub providers (they log instead of sending) until real providers are added.
