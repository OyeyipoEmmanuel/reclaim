# Demo video script (3 minutes)

Recorded on **gno.land mainnet** with the live website. Say the lines in your own words; the clicks matter more than
the exact words.

## Before you record

1. Adena on **Mainnet**, with about 5 GNOT spare.
2. Deposit Guard extension installed (latest release) and turned on.
3. Post twice on fairbook, so you have something to reclaim: open
   `https://gno.land/r/nym-deleo123/reclaim/demo/fairbook$help`, use **AddPost**, sign with Adena. Each post locks
   about 0.5 GNOT.
4. Open these tabs:
   - https://reclaim-pearl.vercel.app
   - https://reclaim-pearl.vercel.app/address/YOUR_G1_ADDRESS
   - https://reclaim-pearl.vercel.app/guard
   - https://reclaim-pearl.vercel.app/realms
   - https://gno.land/r/nym-deleo123/reclaim/home
5. Close other tabs and notifications. Zoom the browser to 110–125% so text is readable.

## Script

| Time | Screen | Do | Say |
|---|---|---|---|
| 0:00–0:20 | Home page | Scroll slowly through "What Reclaim does" | "On gno.land, everything you store in an app locks some of your GNOT. You get it back when the data is deleted, but the refund goes to whoever deletes it, not to you. Reclaim fixes that." |
| 0:20–0:55 | Scan page | Click **Connect wallet**, then show the table | "This is my address on mainnet. Reclaim shows, app by app, how much I've locked, how much I can get back now, and where each number comes from. Here: my posts on fairbook." |
| 0:55–1:40 | Scan page | Tick fairbook, click **Reclaim**. The Deposit Guard box appears; point at the refund. Click **Continue to wallet**, approve in Adena. Wait for the receipt. | "One click. Before my wallet even opens, Deposit Guard tries the transaction and shows what I'll get back. I approve… and the receipt shows the exact refund the chain paid me." |
| 1:40–2:15 | Guard page | Paste `gnokey maketx call -pkgpath gno.land/r/nym-deleo123/reclaim/demo/drain -func Greet -args alice`, click **Check** | "Now a call that looks harmless: 'Greet'. Reclaim tries it for free. It locks GNOT in drain, and also in unfairbook, an app I never called, where moderators keep your deposit. That's a hidden cost my wallet would never show." |
| 2:15–2:35 | Realms page | Scroll the grades, open one F and one A | "Every app gets a fairness grade from its code and from the refunds we see on chain. Grades are published on chain, and authors can reply." |
| 2:35–2:50 | GitHub: `realms/p/nym-deleo123/reclaim/owned` | Show `owned.New(terms.Fair())` | "For developers: one line makes storage fair by default. Only the owner can free their data. Moderators can hide it, not take the refund." |
| 2:50–3:00 | gnoweb home page | Show `gno.land/r/nym-deleo123/reclaim/home` | "Reclaim is live on gno.land mainnet. Your storage deposit is yours." |

## Tips

- Record at 1080p. Free options: OBS Studio, or the Windows key + Alt + R (Xbox Game Bar).
- If a step is slow (Adena, the chain), cut the wait out when editing.
- Upload to YouTube as **Unlisted** and paste the link into DoraHacks and the README.
