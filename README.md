# Unhinged

One wild question. Fifteen seconds. Twenty people a day.

An invite-only dating app. People answer a question in a 15-second video, choose whether to show their face or reveal it on match, and reply to what someone said instead of swiping.

## Setup

You need a free Supabase project and any free static host.

1. **Database.** In Supabase, open the SQL editor, paste all of `supabase/1-setup.sql` and run it once.
2. **Sign-ups.** In Authentication, under Email, turn off "Confirm email" unless you have added your own email (SMTP) service.
3. **Invite code.** Edit and run part A of `supabase/2-invites-and-admin.sql`.
4. **Connect the app.** Put your project URL, publishable key and contact details in `public/config.js`. Never use the secret or `service_role` key.
5. **Host it.** Build command `npm run build`, output folder `dist`. The site must be on https or phones will block the camera.
6. **Make yourself the reviewer.** Join through the app, then run part B of `supabase/2-invites-and-admin.sql`. The review desk appears under You.

To run it on a computer: `npm install`, then `npm run dev`.

## How it works

- **Rules live in the database.** Tables are closed. The app can only call the functions in `1-setup.sql`, which enforce age, invites, 20 scenes and 5 replies a day, and who can see a face.
- **Videos** sit in a private bucket. Each one opens through a link that expires after an hour, and only for people allowed to see it. The blurred copy is made on the phone from a few pixels per frame.
- **Chats are end-to-end encrypted.** Each phone makes an ECDH P-256 key pair. Messages use AES-256-GCM with a key derived for that chat. The server stores ciphertext, and can still see who chats and when. A recovery code, shown once, opens old chats on a new phone. There is no forward secrecy: someone who gets a person's private key could read that person's stored messages. Compare the safety number to rule out an impostor. This has not had an independent security audit.
- **First replies are not encrypted**, so they can be screened for contact details.
- **Sample scenes** fill the feed while few people have posted. They come after every real scene, are always marked "Sample" and can't be replied to. Set `samples` to `false` in `public/config.js` to turn them off.
- **Scenes go up straight away.** A report of nudity, impersonation or someone under 18 hides a scene at once and sends it to the review desk. To check every scene first, set `review_required` to `true` in `public.settings` and update the wording in `src/Legal.tsx` and `src/Onboarding.tsx`.

## Known limits

- No password reset until you connect an email service in Supabase.
- Age is self-declared. There is no ID or selfie check.
- No push notifications. The app checks for news every 15 seconds while it's open.
- Free Supabase projects pause after a week without activity.

## Before a public launch

Have a lawyer read the rules and privacy text in `src/Legal.tsx`, name a Grievance Officer, arrange cover so urgent reports are handled within 2 hours, add a real age check, and clear the name, since it contains the name of another dating app.

## Tests

`tests/rules.mjs` attacks the back end directly. `tests/walk.py` takes two people and a reviewer through the whole app. `tests/run.sh` runs both against a local Postgres, PostgREST and auth server; set `STACK_DIR` to the folder holding those binaries.
