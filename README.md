# Unhinged

**One wild question. Fifteen seconds. Twenty people a day.**

An invite-only video dating app for people with something to say. You answer a question in a 15-second video, called a scene. Others reply to what you said instead of swiping on how you look.

**[Open the app](https://unhinged.siddhantjp-05.workers.dev)** (best on a phone, invite code needed)

![Welcome screen, daily questions, the feed and an encrypted chat](docs/screens.png)

## What it does

- **Answer, don't pose.** Three questions a day, recorded in the app. No uploads from the gallery.
- **Choose when to be seen.** Show your face straight away, or keep it blurred until you match.
- **Twenty scenes a day.** Five replies a day, so people read before they write.
- **Pick your questions.** Filter the feed by question, or shuffle it.
- **Private chats.** Messages after a match are end-to-end encrypted.
- **Safety tools.** Report, block, unmatch, pause and delete your account from inside the app.

## Built with

| Part | Technology |
| --- | --- |
| App | React, TypeScript, Vite |
| Accounts, database, video storage | Supabase (Postgres) |
| Encryption | Web Crypto: ECDH P-256, HKDF, AES-256-GCM |
| Hosting | Cloudflare |

## How it works

- **The rules live in the database.** Every table is closed to the browser. The app can only call a fixed set of database functions, and those enforce age, invites, daily limits, blocks and who can see a face.
- **Videos are private.** Each one opens through a link that expires after an hour, and only for people allowed to see it. The blurred copy is made on the phone, from a few pixels per frame.
- **The server can't read chats.** Each phone makes its own keys and the server stores only encrypted text. It can see who chats and when. First replies aren't encrypted, so they can be screened for contact details.
- **Reports act fast.** A report of nudity, impersonation or someone under 18 hides the scene at once and sends it to the review desk.
- **Sample scenes keep early feeds lively.** They are computer-made, always marked "Sample", can't be replied to, and come after every real scene.

## Project layout

```
src/        the app: screens, state, encryption
supabase/   database setup, access rules, invites
public/     settings, icons, sample scenes
tests/      security and end-to-end tests
```

## Run it yourself

1. Create a Supabase project. In the SQL editor, run `supabase/1-setup.sql`.
2. In Authentication, under Email, turn off "Confirm email", or connect an email service.
3. Create an invite code with part A of `supabase/2-invites-and-admin.sql`.
4. Put your project URL and publishable key in `public/config.js`. Never use the secret key.
5. Run `npm install`, then `npm run dev`.

To deploy, connect the repository to Cloudflare with the build command `npm run build` and the deploy command `npx wrangler deploy`.

To open the review desk, join through the app and run part B of `supabase/2-invites-and-admin.sql`.

## Tests

- `tests/rules.mjs` makes 87 checks against the back end, including attempts to break its access rules.
- `tests/walk.py` takes two people and a reviewer through the whole app, from joining to deleting an account.
- `tests/samples.py` checks that sample scenes are marked and stay behind real ones.

`tests/run.sh` runs all three against a local back end. Set `STACK_DIR` to a folder holding the PostgREST and Supabase Auth binaries.

## Status and roadmap

Unhinged is an invite-only pilot. Planned before a public launch:

- Age and selfie verification (age is self-declared today)
- Password reset by email
- Push notifications
- An independent security audit, and forward secrecy for chats
- Legal review of the terms and privacy notes, a named Grievance Officer, and a trademark check on the name

## Credits

Sample scenes use Microsoft Rocketbox avatars (MIT). Full credits are in [`public/samples/credits.txt`](public/samples/credits.txt).
