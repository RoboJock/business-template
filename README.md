# business-template

A one-location business website template. The sample site is a pottery studio, but the business name, photos, hours, address, and services all come from saved data, so the same pages work for another shop, office, or studio.

The project, Worker, database, and repo are named `business-template`. The sample business name appears only on the webpage.

## What it does

- Homepage with photos, hours, location, services, contact info, and a Book a visit button
- Email and password accounts
- Signed-in booking with limited spots per time slot
- Automatic booking confirmation
- Customer cancel, which opens the slot again
- One review per account, editable later
- Owner page for hours, slot counts, booking window, bookings, staff roles, and editor permission
- Staff page for the day's appointments
- Editor mode for public photos, text, and which reviews show
- Dark and light mode with a small sun/moon button

Bookings, accounts, reviews, and slot limits are real rules stored in D1.

## Sample logins

- Owner: `owner@northline.example` / `owner-demo`
- Staff: `staff@northline.example` / `staff-demo`

New customers can make their own account from the Account page.

## Sample photos

The photos in `public/photos/` are real free stock photographs from Pexels. Credits and source links are in `public/photos/CREDITS.md`. There are no AI-generated images.

The owner or an editor can change photos by picking one of those files or pasting an image link.

## Run locally

You need Node.js and the Cloudflare CLI (`cf`).

```sh
npm install
cf d1 migrations apply f0a7c283-7313-46c4-bbb0-aecf3abc318e --local
cf dev
```

Open the local URL `cf dev` prints, usually `http://localhost:5173/`.

Local data stays on this computer. `cf dev` uses a local D1 database, not the live one.

If the database ID ever changes, use the ID in `cloudflare.config.ts`.

## Editor mode

The owner, or anyone the owner gives editor permission, can click **Edit site**. Changes stay as a draft. Visitors keep seeing the last published site until someone clicks **Publish**. **Discard** throws the draft away.

Hours, slot counts, the booking window, and bookings stay on the owner page and save live.

## GitHub

This folder can be a Git repo. Do not push until you choose private or public.

```sh
git init
git add .
git commit -m "Add the business-template site"
gh repo create business-template --source=. --remote=origin
git push -u origin HEAD
```

Use `--private` or `--public` on `gh repo create` after you decide.

## Deploy

Do not deploy until the local site looks right.

```sh
cf d1 migrations apply f0a7c283-7313-46c4-bbb0-aecf3abc318e
cf deploy
```

`cf deploy` builds the site and publishes the Worker. Stay on the Cloudflare free plan. This project does not use R2, Firebase, or paid APIs.
