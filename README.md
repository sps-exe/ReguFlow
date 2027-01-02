# ReguFlow: your leftovers are someone's raw material

**[Try it live](https://reguflow.onrender.com)** and press *Try as a guest*. No sign-up needed. (Free server: the first visit after a quiet spell can take about a minute.)

[![Tests](https://github.com/sps-exe/ReguFlow/actions/workflows/test.yml/badge.svg)](https://github.com/sps-exe/ReguFlow/actions/workflows/test.yml)

A classifieds site waits for a buyer who already knows what to search for. But a garment factory with a room full of cloth cuttings does not know that a workshop across town buys cleaning rags.

**ReguFlow tells a business what its leftovers and old machines are good for, who can use them, and whether the trip is worth it.** Then the two sides chat, agree a price and hand it over.

![The truck story: things marked "Waste?" are loaded and become useful again.](docs/story.png)

## How it works

1. **Say what you have:** "500 kg cloth cuttings", "old lathe", even "parali". It shows the uses, who takes it, what to do first and what to be careful about.
2. **Or say what you need:** "river sand". It shows leftovers that can do the same job.
3. **See who fits,** with a score, the distance, and the truck's cost next to the value of the load.
4. **Chat and make an offer.** One press accepts it.
5. **Hand it over** with a printable slip, then rate each other. Your page adds up what you kept out of the dump.

**You do not have to keep checking.** When someone posts a thing that fits yours, ReguFlow tells you, even when the site is closed if you allow it. Posts can be one-time, weekly or monthly, because factories make waste every week and buyers want a steady source.

![What cloth cuttings are good for, and who needs them now.](docs/guide.png)

![Slag for sale, with the cement plant that needs it and what the truck would cost.](docs/matches.png)

**Guests** try all of this with made-up example businesses that answer by themselves. Guest posts are visible only to that guest and are deleted after two days.

## What is inside

| Part | What it does |
|---|---|
| [`public/guide.js`](public/guide.js) | The knowledge: 40 kinds of leftovers and machines, their uses, what they can replace, cautions and legal limits. Understands plurals, typing mistakes and some Hindi words |
| [`server/match.js`](server/match.js) | Who fits whom: same thing or a stand-in (60), distance (25), amount (15), minus 25 if the truck costs more than the load |
| [`src/services/geolocation.js`](src/services/geolocation.js) | Distance and truck cost, from the team's first version |
| [`server/server.js`](server/server.js) | Accounts, posts, photos, chat, offers, deals |
| [`server/notices.js`](server/notices.js) | Notices that arrive when the site is closed |
| [`server/db.js`](server/db.js) | Tables and example businesses, on Postgres |
| [`public/`](public/) | The page: plain HTML, CSS and JavaScript, no framework, drawings made by hand in SVG |

How it all fits together: [`docs/HOW_IT_WORKS.md`](docs/HOW_IT_WORKS.md).

## Run it

You need Node 24.

```bash
git clone https://github.com/sps-exe/ReguFlow.git
cd ReguFlow
npm ci --prefix server
npm start
```

Open <http://localhost:5001>. With no settings it runs in demo mode: a database in memory and guest visits.

```bash
npm test --prefix server   # the app: guide, matching, privacy, chat, deals, guests
npm test                   # the team's matching and distance core
```

## Put it online for free

Any free Node host works, with a free Postgres such as [Neon](https://neon.tech). Build with `npm ci --prefix server`, start with `npm start`. Tables are made on the first start.

| Variable | What it is |
|---|---|
| `DATABASE_URL` | Postgres connection string. Without it, or if it stops working, the site stays up in demo mode |
| `GOOGLE_CLIENT_ID` | Google OAuth "Web application" client ID, with the site's address under *Authorised JavaScript origins* and `<site>/api/login/google` under *Authorised redirect URIs*. Needs `DATABASE_URL` |
| `SESSION_SECRET` | Any long random text. Keeps people signed in after a restart |

There are no paid services and no AI calls.

## Limits

- The guide is a starting point, not legal or safety advice. Material must be tested, and some waste may go only to authorised recyclers; the app says so where it applies.
- Distances are straight lines between city centres, and truck costs are a rough estimate (₹8.50 per tonne per km plus ₹1,500).
- ReguFlow does not handle money, transport or legal waste papers.

## Team

ReguFlow began as a four-person university project (Team T0010) that matched factory by-products. This is my copy, rebuilt as the product above. The team version is in the [team repository](https://github.com/WhiteShadow005/Project_ReguFlow_AP_2026) and this repo's history.

| Member | Role in the team version |
|---|---|
| Arnav Gupta ([@WhiteShadow005](https://github.com/WhiteShadow005)), group lead | Architecture and core platform |
| Ashwin Maurya ([@ashwincraft80](https://github.com/ashwincraft80)) | Logistics, deal steps and impact engine |
| **Shaurya Pratap Singh ([@sps-exe](https://github.com/sps-exe))** | Geolocation and spatial indexing |
| Yashvardhan Mundhra | ESG analytics and impact accounting |

The team's notes are in [`docs/team/`](docs/team/) and the database coursework in [`dbms/`](dbms/).
