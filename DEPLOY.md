# Going live

This guide puts Activeverse on the internet with a real database, real email and HTTPS.
Some steps need accounts only you can create (hosting, email, domain). Each one is marked **You**.

## What you need

| Item | Why | Cost (typical) |
|---|---|---|
| **You:** a GitHub account, with this project pushed to a repository | Render deploys from it | Free |
| **You:** a Render account (render.com) | Hosts the site and the Postgres database | Free tier to start; paid tiers for reliability |
| **You:** a Resend account (resend.com) and an API key | Sends confirmation and reset emails | Free tier to start |
| **You (optional):** a domain, such as activeverse.app | A proper web address | Around 10–20 per year |

Free hosting tiers sleep when idle and free Postgres databases expire after a set period. Use paid tiers before real users rely on the app, and turn on backups.

## 1. Check the project locally

```bash
npm install
npm test          # all tests must pass before you deploy
```

## 2. Put the project on GitHub

**You:** create a new private repository, then push this project folder to it. Do not commit `.env` or `data/`. `.gitignore` already excludes them.

## 3. Create the site on Render (one click)

1. **You:** in Render, choose **New → Blueprint**, and pick your repository. Render reads `render.yaml`, which creates the web service and the Postgres database.
2. Render asks for the values marked as needed:
   - `APP_URL`: `https://activeverse.onrender.com` (use the address Render gives you, or your own domain later)
   - `RESEND_API_KEY`: the key from Resend
   - `MAIL_FROM`: a sender address. Until you verify your own domain in Resend, use `Activeverse <onboarding@resend.dev>`. That sender can only deliver to the address you signed up to Resend with.
   - `XAI_API_KEY`: leave empty for now. Sensei uses demo replies until you choose a provider (see below).
3. Deploy. When it is live, open `https://<your-site>/healthz`. You should see `{"ok":true,"database":"postgres"}`.

The server refuses to start in production if the database, email key, HTTPS address or demo-off setting is missing. The error message says exactly what to set.

## 4. Test it like a real user

1. Open the site and create an account.
2. Check your inbox for the confirmation email, and click the link.
3. Use **Forgot your password?** and check that the reset link opens the new-password page.
4. Add a friend with a second account (use a different browser or a private window).

## 5. Your own domain (optional)

**You:** in Render, open the service → **Settings → Custom domains**, and add your domain. Update the DNS records as Render shows. Then change `APP_URL` to your domain. Verify the domain in Resend so emails come from your own address.

## 6. Before you invite real users

- [ ] Replace the placeholder character art, and confirm the licence of every YouTube lesson.
- [ ] Write a privacy policy and terms of use. The app stores names, emails, and activity logs. Read up on the data protection rules in the countries where you launch.
- [ ] Add an age check at sign-up if you accept users under 18.
- [ ] Turn on database backups (paid Render tiers).
- [ ] Check the Sensei provider choice and its terms, if you turn on live AI.

## Sensei (live AI)

Sensei currently calls xAI's API (`XAI_API_KEY`). Tell me which provider you want, such as Groq, and I will switch it. Put the key only in the hosting dashboard, never in the code or the chat.

## Running it another way

- **Docker:** `docker build -t activeverse . && docker run -p 4173:4173 --env-file .env activeverse`. Set `DATABASE_URL` in `.env` to a Postgres database you control.
- **Local, no database:** `npm start`. Data goes to `data/activeverse.json`. Use this for testing only.
