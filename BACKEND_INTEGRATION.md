# NAYSPERA — Pre-Registration Backend Contract

The public pre-launch experience is a VIP username reservation and referral landing page. It uses
Supabase through a server route and requires only these values in `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
```

No OpenAI key or Supabase service-role key is used. Although the variables are prefixed
`NEXT_PUBLIC_` for Next.js deployment compatibility, the application reads them only in the server
route. The anon key is public by design; Supabase grants and row-level security must protect the
database. REST requests send the key in `apikey` only; they do not send a Bearer authorization header.

## Required table

Create `public.pre_registrations` with the following fields:

| Column | Requirements |
|---|---|
| `id` | Primary key; UUID or identity |
| `full_name` | Required text |
| `email` | Required text, unique |
| `username` | Required text, unique |
| `referral_username` | Nullable text |
| `regional_alerts` | Boolean, default `false` |
| `device_type` | Required text: `Android`, `iOS`, or `Desktop` |
| `ip_hash` | Required text; SHA-256 digest calculated server-side |
| `referrals_count` | Integer, non-null, default `0` |

Enable RLS. Permit anonymous registration inserts and the narrow reads needed for the live count and
username lookup. Do **not** grant anonymous reads of `email` or unrestricted table access. The
registration insert uses `Prefer: return=minimal`, so a successful insert does not require SELECT
permission on any column. The route builds the initial VIP pass from the submitted name and username;
`referrals_count` starts at zero. Duplicate-email recovery reads only safe fields, filtered by email;
if column grants prevent filtering by email, provide a restricted `SECURITY DEFINER` lookup RPC and
adapt that recovery path. Unique constraints on email and username are required.

For the current table contract, the minimal count/handle read and insert grants are:

```sql
grant usage on schema public to anon;
grant select (id, full_name, username, referrals_count)
  on public.pre_registrations to anon;
grant insert (full_name, email, username, referral_username, regional_alerts, device_type, ip_hash)
  on public.pre_registrations to anon;

alter table public.pre_registrations enable row level security;
create policy "Public can read founder count and safe handles"
  on public.pre_registrations for select to anon using (true);
create policy "Public can reserve a username"
  on public.pre_registrations for insert to anon with check (true);
```

Apply equivalent policies if they already exist rather than creating duplicate policy names. The
column grants prevent direct REST reads of email and IP hashes. The duplicate-email lookup filters by
email, which requires a separate restricted RPC when email column access is intentionally withheld.

## API

### `GET /api/pre-register`

Returns `{ "totalCount": 123 }`, using Supabase's exact count. With `?username=handle`, returns the
same count plus `full_name`, `username`, and `referrals_count` for the matching handle, or
`registration: null` if it does not exist.

### `POST /api/pre-register`

Accepts JSON:

```json
{
  "full_name": "Avery Example",
  "username": "avery",
  "email": "avery@example.com",
  "referral_username": "founder",
  "regional_alerts": false
}
```

The route trims names, lowercases email/username/referral username, validates inputs, detects
Android/iOS/Desktop from the user-agent, hashes the first `x-forwarded-for` address with SHA-256,
and inserts via the Supabase REST API. Successful responses contain
`{ full_name, username, referrals_count, alreadyRegistered: false }`. If the email unique constraint
is hit, the existing safe fields are returned with `alreadyRegistered: true`; a username conflict
returns HTTP 409. The insert requests `return=minimal`, avoiding SELECT permissions on inserted
columns. Configuration or upstream failures return a generic message, never credentials or database
internals.

## Referral flow

The landing page reads `/?ref=username` into the optional referral field. A successful registration
shows the VIP Founder Pass and a copy button for `${window.location.origin}/?ref=${username}`.
`referrals_count` is returned from the registration row; incrementing that count and validating
referral relationships must be handled by a trusted database trigger or backend workflow. The
trigger should only count valid, unique referrals and must not accept client-supplied count changes.

## Route gating

`/login`, `/signup`, `/reset-password`, and every route in `(platform)` render the shared Early Access
Locked page and link back to `/`. Keep these routes gated until the post-launch product and its
backend are ready.
