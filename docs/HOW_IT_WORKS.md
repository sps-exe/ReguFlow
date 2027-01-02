# How ReguFlow works

## The path of one leftover

```mermaid
flowchart LR
  A["I have: cloth cuttings"] --> B["Guide: rags, filling, yarn, bags"]
  B --> C["Who fits: score, distance, truck cost"]
  C --> D["Chat and offer"]
  D --> E["Deal"]
  E --> F["Handed over"]
```

## 1. The guide

`public/guide.js` is one list. Each entry has the words people use for it, its uses (what for, who, what to do first), what it can **replace**, and cautions. The page reads it directly, so answers are instant. The server reads the same file, so both always agree.

"500 tonnes of slag" is turned into plain single words, then compared with every entry. The longest phrase that fits wins. One wrong or swapped letter is forgiven in words of five letters or more.

To add a material, add one entry. A test checks that every entry is complete and finds itself.

## 2. Matching

A post that **has** something is compared with every post that **needs** something:

| Points | For |
|---|---|
| 60 | The same thing |
| 45 | A stand-in: foundry sand for someone who asked for river sand |
| 40 | Same kind, with a shared word in the title |
| up to 25 | Distance, falling off with every km |
| up to 15 | Enough of it |
| +5 | Both sides want it regularly |
| -25 | The truck costs more than the load |

For machines the title must also share a word, because a lathe is no use to someone who needs a printing press.

## 3. Accounts and privacy

- **Google sign-in:** Google confirms the person. The server keeps a signed cookie that page scripts cannot read. No passwords are stored.
- **Guests** get a temporary account. Nobody else can see their posts, and they can only write to example businesses.
- Emails are never sent to other people.
- A chat can be read only by its two people. Posts can be changed only by their owner. Both are tested.
- Deleting an account deletes its posts, chats and deals.

## 4. Deals

Only the **newest** offer can be accepted, and only by the other side. Accepting takes the post off the list in the same step, so two buyers cannot both get it.

Example businesses follow simple rules: they take an offer within 10% of their price, and answer any other with a counter-offer.

After the handover each side can give 1 to 5 stars. Only ratings from signed-in businesses count, and deleting a post does not remove a rating. A post that has a deal cannot be deleted.

## 5. Alerts

When a signed-in business posts something, it is matched at once. Owners of posts that score 50 or more get an alert under *My stuff*. If they turned on notices, their browser shows one too, also for new messages and accepted offers.

Notices use Web Push, which browser makers run for free. The server makes its own key on first use and keeps it in the database. It only calls the known push services.

## 6. Staying up for years

- If the database cannot be reached at start, the site runs in demo mode instead of going down. Restart it to try the database again.
- Fonts and drawings are part of the project. Only the Google button comes from outside.
- Limits stop one person from filling the free database: 10 posts and 200 messages a day (guests 3 and 40), 300 MB of photos in all.
- Three reports from signed-in people hide a post.

## Known limits

- Matching compares the 500 newest open posts. Beyond that it should move into the database.
- Unknown cities still work, but show no distance.
