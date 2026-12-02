# NAYSPERA — VIP Pre-Registration & Platform Preview

NAYSPERA is a creator community in pre-launch. The site combines VIP username pre-registration, a
shareable referral loop, and a Pre-Launch Testing Preview of the platform. It is built with Next.js
16 (App Router), React 19, and JavaScript.

## Run locally

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # production build
npm run start    # serve the production build
```

Copy `.env.local.example` to `.env.local` and set `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_ANON_KEY` to enable VIP reservations and the live founder count. These values
are used by the server-side pre-registration route; no OpenAI or service-role key is required.

## VIP pre-registration

The public landing page at `/` lets visitors reserve a VIP username and receive a Founder Pass.
Reservations go through `POST /api/pre-register`; the live founder count is returned by
`GET /api/pre-register`. The pass is saved in the browser so its holder can enter the platform
preview on that device.

## Viral referral system

Each Founder Pass provides a shareable link in the form `/?ref=username`. Visitors arriving through
that link have the referring username filled into the registration form. Referral information and
the referral count are associated with the registration, creating a simple invite-and-share loop
for growing the pre-launch community.

## Pre-Launch Testing Preview

After reserving a username, visitors can enter the creator platform preview using their saved VIP
pass. Posts, likes, follows, and other preview interactions are stored locally in the browser; this
mode is for testing and is not a cloud account. The `/login`, `/signup`, and `/reset-password` flows
are also local demos and are not connected to Supabase Auth. Full cloud accounts are coming later.

## Routes

| Route | Purpose | Access |
|---|---|---|
| `/` | VIP username pre-registration, founder count, and referral pass | Public |
| `/login`, `/signup`, `/reset-password` | Local-only account flow demos | Public |
| `/discover`, `/explore`, `/following`, `/studio`, `/profile`, etc. | Creator platform testing preview | VIP pass required |
| `GET/POST /api/pre-register` | Pre-registration and referral API | Public |

## Supabase setup

Create `public.pre_registrations` with the fields, unique constraints, and row-level security
described in [BACKEND_INTEGRATION.md](./BACKEND_INTEGRATION.md). The pre-registration API uses the
anonymous key with restricted database permissions; do not expose email addresses or add a
service-role key.
