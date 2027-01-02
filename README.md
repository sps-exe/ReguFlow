# ReguFlow: don't need it? Someone does.

**[Try it live](https://reguflow.onrender.com)** (free server: the first visit after a quiet spell can take about a minute).

[![Tests](https://github.com/sps-exe/ReguFlow/actions/workflows/test.yml/badge.svg)](https://github.com/sps-exe/ReguFlow/actions/workflows/test.yml)

A marketplace for things you no longer need. Mostly big industrial items (machines, leftover material, equipment), and everyday things too: kitchen appliances, furniture, vehicles, electronics.

![A truck carrying a lathe, a fridge, a sofa and a bicycle.](docs/story.png)

## What you can do

- **Browse and search** by word, category and city, and sort by price. No account needed.
- **Sell something**, or post that you are **looking for** it, with up to 4 photos.
- **See matches:** each post shows the posts on the other side that fit it. This is what a plain classifieds site does not do.
- **Chat and make offers.** Your email is never shown to other people.
- **Manage your posts:** edit, mark sold, delete, or delete your whole account.

![Cards for things for sale and wanted.](docs/marketplace.png)

![A lathe for sale, showing a post from someone looking for one.](docs/matches.png)

ReguFlow does not handle money or delivery. Posts marked "example" are made up.

## Run it

You need Node 24 or newer.

```bash
git clone https://github.com/sps-exe/ReguFlow.git
cd ReguFlow
npm ci --prefix server
npm start
```

Open <http://localhost:5001>. With no settings it uses a database held in memory, filled with examples, and sign-in is off.

```bash
npm test --prefix server   # the web app: accounts, posts, photos, chat, privacy
npm test                   # the team's matching and distance core
```

## Put it online

Set these three environment variables (see [`server/.env.example`](server/.env.example)):

| Variable | What it is |
|---|---|
| `DATABASE_URL` | A Postgres connection string, for example from [Neon](https://neon.tech) |
| `GOOGLE_CLIENT_ID` | A Google OAuth "Web application" client ID, with your site's address under *Authorised JavaScript origins* |
| `SESSION_SECRET` | Any long random text |

Build with `npm ci --prefix server`, start with `npm start`. Tables are created on first start.

## How it is built

A plain HTML, CSS and JavaScript page (no framework) and a Node.js and Express server on Postgres.

- **Sign-in:** Google confirms who you are; the server keeps a signed, HTTP-only cookie. No passwords are stored.
- **Photos:** shrunk in the browser, checked on the server, stored in the database.
- **Matching:** opposite side, same category, shared words in the title; same city ranks higher.
- **Limits:** 10 posts and 200 messages per person per day.

## Team

ReguFlow began as a four-person university project (Team T0010) about matching factory byproducts. This is my copy, rebuilt into a general marketplace. The team version is in the [team repository](https://github.com/WhiteShadow005/Project_ReguFlow_AP_2026) and this repo's history.

| Member | Role in the team version |
|---|---|
| Arnav Gupta ([@WhiteShadow005](https://github.com/WhiteShadow005)), group lead | Architecture and core platform |
| Ashwin Maurya ([@ashwincraft80](https://github.com/ashwincraft80)) | Logistics, deal steps and impact engine |
| **Shaurya Pratap Singh ([@sps-exe](https://github.com/sps-exe))** | Geolocation and spatial indexing |
| Yashvardhan Mundhra | ESG analytics and impact accounting |

The team's technical notes are in [`docs/TEAM_NOTES.md`](docs/TEAM_NOTES.md) and the database coursework in [`dbms/`](dbms/).
