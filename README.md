# Finnair Virtual Crew Center

Static pages (HTML, CSS, JavaScript) plus one Vercel function in `api/` that talks to a Neon Postgres database and to Discord.

    index.html, style.css, app.js   the website
    config.js                       ranks, licences, points, fleet (the server reads this too)
    db.js                           website data layer (calls /api/rpc)
    api/index.js                    the single serverless function
    server/                         database logic, Discord bot, setup page
    schema.sql                      the tables (the setup page creates them for you)

No secret is stored in the code. The database address and the bot keys are read from environment variables.

## Setup (one time)

1. **Neon**: open your project, click Connect, copy the connection string (`postgresql://...`).
2. **Discord**: https://discord.com/developers/applications
   - General Information: copy the *Application ID* and the *Public Key*.
   - Bot: click Reset Token and copy it. No privileged intents are needed.
3. **Vercel** > Project > Settings > Environment Variables. Add these for Production (and Preview if you use it):

   | Name | Value |
   | --- | --- |
   | `DATABASE_URL` | the Neon connection string |
   | `DISCORD_PUBLIC_KEY` | Public Key |
   | `DISCORD_APP_ID` | Application ID |
   | `DISCORD_BOT_TOKEN` | Bot token |
   | `SETUP_KEY` | any long random text you make up |
   | `SITE_URL` | optional, your site address, shown in bot replies |

4. Push to GitHub and let Vercel deploy (framework preset "Other", no build command). Redeploy after adding or changing variables.
5. Open `https://YOUR-SITE/api/setup?key=YOUR_SETUP_KEY` once. It creates the tables and registers the slash commands. Then delete `SETUP_KEY` in Vercel to switch that page off.
6. Discord Developer Portal > General Information > **Interactions Endpoint URL**: `https://YOUR-SITE/api/discord` and save. Discord tests it right away.
7. Invite the bot: OAuth2 > URL Generator > scopes `applications.commands` and `bot`, open the link, pick your server.

## How pilots use it

- `/register` in Discord opens a private form for a username and a passcode, then the same username and passcode sign in on the website.
- `/pirep` files a flight (flight number, from, to, aircraft, type, hours, minutes). It appears in the Logbook as pending.
- `/logbook` shows the last five flights. `/passcode` sets a new passcode.
- `/fleet` publicly lists aircraft. `/aircraft-assign` and `/aircraft-release` publicly announce assignments. `/aircraft-add` is staff-only.
- The website Fleet page has the same card-style workflow. Staff can add, edit and delete aircraft; the fleet starts empty. Pilots can only assign/release aircraft for themselves.

Points are worked out on the server from `config.js`, so editing the fleet, ranks or points there changes both the website and the bot (aircraft are stored in the database and sync immediately between the website and Discord).

## Adding aircraft and making someone staff

The fleet starts empty. First make an administrator using the SQL below, then sign in to the website and open Menu > Fleet to add aircraft, or use `/aircraft-add` in Discord.

## Making someone staff

Staff see Add Aircraft and fleet edit/delete controls, as well as Approve / Reject on pending PIREPs in the Logbook. In the Neon SQL Editor:

    UPDATE pilots SET is_staff = true WHERE lower(username) = lower('YourUsername');

## Local testing

The `/api` folder needs Vercel: `npm i -g vercel`, `vercel link`, `vercel env pull .env.local`, `vercel dev`. Opening index.html directly shows the pages but cannot sign in.


### Public Discord registration welcome
- `/register` still opens a private form. The username and passcode are never posted publicly.
- After successful registration, the bot posts a public welcome message in the channel where `/register` was used. The welcome message contains only the pilot username and a welcome notice; it does not contain the passcode.
- Registration errors and account/passcode management responses remain private.
