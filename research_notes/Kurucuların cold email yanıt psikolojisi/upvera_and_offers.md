# Upvera's value proposition and how founder-facing platforms recruited founders through outreach

Research date: 2026-10-22. All Upvera facts were read directly from Upvera's public pages, its public API and its App Store and Product Hunt listings (read-only; no sign-up and no forms submitted). Live numbers (ranks, votes, counts) are snapshots from 2026-10-22 and will change.

---

## Q1. What is Upvera, and what does each domain serve? (features, audience, stage, pricing, social proof, tone, inconsistencies)

### Takeaway
Upvera is a "build in public" / "progress" platform from Istanbul, founded in 2026 by Tuna Akgün. Founders post one line a day about their startup. Work from connected sources (GitHub, App Store, Vercel, npm) is read automatically and its ownership is verified. The community reacts with "Prime/Pass", and startups are ordered on "Ranks" by a computed "Upvera Value". Paid visibility is ruled out on every plan. The product is very early: the iOS app went live on 2026-09-06 and has 0 ratings, the public value API lists 9 startups, and the Product Hunt launch went live on 2026-10-22. It has three sites. upvera.co is the product site, upvera.dev covers developers (MCP server, Sign in with Upvera, badges, API) and upvera.tech covers technology and trust (verifiable ledger, research reports, rule registry).

### Cited Findings

**What each domain serves**
- **upvera.co (product site).** Page title: "Upvera · The build in public platform for startup founders". Hero: "Meet Upvera — Where founders share what they build, every day, while they build it. The community weighs in with Prime and Pass, and your work turns into value on Ranks." Bare upvera.co redirects to /en/, and Turkish is available at /tr/. — [upvera.co/en](https://upvera.co/en/)
- **upvera.dev (developer site).** Headline: "Build on what founders actually ship. Upvera keeps a verified, day-by-day record of startups built in public. Plug your AI into it over MCP, let people sign in with their Upvera identity, and show numbers that come with a receipt." It lists six offerings: MCP server (Live), Agent Skill (Live), Sign in with Upvera (marked "Rolling out"), Value badge (Live), Public day roots (Live) and Value API · Webhooks (Live). — [upvera.dev](https://upvera.dev/)
- **upvera.tech (technology/trust site).** Headline: "Built to be checked. Upvera keeps the record of how companies are built." It describes five systems (UTR-26-01 to 05: Proof Engine, Value Engine, Day Roots, Upvera ID, Trust Signals) and 12 numbered research reports dated 2026-10-20/21. It also hosts a public "rule registry" with 54 versioned rules and browser tools such as a domain TXT checker and a guide on checking a startup's claims. — [upvera.tech](https://upvera.tech/)
- The About page describes the site family this way: upvera.co is "the product site", app.upvera.co is "the web app… Startup, profile and post pages are public here", upvera.dev is "for developers", and upvera.tech is "Upvera Technology… tools to check the public record". — [upvera.co/en/about](https://upvera.co/en/about/)
- **www subdomains.** `https://www.upvera.co` works. `https://www.upvera.dev` and `https://www.upvera.tech` failed with a TLS error ("unable to verify the first certificate"). From this research machine, those www hostnames resolved to a router address (192.168.1.1), which suggests they have no public DNS record. The apex domains (`upvera.dev`, `upvera.tech`) load normally. — observed while fetching [www.upvera.dev](https://www.upvera.dev) / [www.upvera.tech](https://www.upvera.tech) versus [upvera.dev](https://upvera.dev/) / [upvera.tech](https://upvera.tech/) (environment-dependent; worth re-checking from another network)

**Core problem and value proposition, in Upvera's own words**
- "Proof, not claims. Every layer of your startup is read from its source: connected accounts, verified ownership, sealed days and your value on Ranks." — [upvera.co/en](https://upvera.co/en/)
- "Every day, one line. Write what you did in a few words; if your proof is connected, Upvera fills in the rest. The days add up, and the process becomes your strongest story." — [upvera.co/en](https://upvera.co/en/)
- FAQ, "How is Upvera different from launch sites?": "Launch sites put a product in front of people for a single day. Upvera shows the journey itself… One doesn't replace the other; when you do launch, your days on Upvera are the story you tell." — [upvera.co/en](https://upvera.co/en/)
- The promotion guide says: "Upvera isn't a launch day; it's where the days before and after a launch live." It also states that Ranks orders startups "by posting rhythm, verified proof and community wings, not by launch-day votes." — [How to promote your startup](https://upvera.co/en/guides/how-to-promote-your-startup/)
- The same guide names "Going silent after launch" as a mistake, recommends asking "for feedback rather than votes" on launch day, and says to keep posting after launch. — [How to promote your startup](https://upvera.co/en/guides/how-to-promote-your-startup/)
- Ecosystem page, on founders: "Everything you do while building piles up somewhere. Upvera gathers it on one page and puts it in front of the right people." — [upvera.co/en/ecosystem](https://upvera.co/en/ecosystem/)

**Features (as named by Upvera)**
- **Feed** (daily progress from followed founders); **Discover**, ordered by the "Prism" algorithm, which learns from Primes and Passes, follows and interests; **Prime/Pass** reactions ("lift progress, not polish"); **Ranks** (startups ordered by "Upvera Value"). — [upvera.co/en/about](https://upvera.co/en/about/)
- **Proof links and ownership verification.** "GitHub, the App Store, Vercel or npm: connect once and your days fill themselves." Ownership is proven "with a file on its domain or by installing a GitHub App". — [upvera.co/en/about](https://upvera.co/en/about/)
- **Sealed days.** "A day's posts and source events are written to an append-only ledger and the day is sealed. Daily roots are published in a public repository." — [upvera.co/en/about](https://upvera.co/en/about/); [github.com/upvera-co/ledger-roots](https://github.com/upvera-co/ledger-roots)
- **Upvera Value, UPV and wings.** Upvera Value is "a reading of a startup's verified work, computed by Upvera and unitless. It is not a price and not what a company is worth." UPV is "credit that only works inside Upvera. It can't be cashed out." A wing "is not an investment, and no money goes to the startup." — [upvera.co/en/about](https://upvera.co/en/about/)
- **Value "receipt".** Each change in value is itemized. The example shown is Upvera's own startup going from 345.26 to 359.93 over 24 hours, broken down into Work, Momentum, People and Catch-up lines. — [upvera.tech](https://upvera.tech/)
- **Upi**, the AI assistant: "it never writes numbers itself; it shows them from live data". — [App Store listing](https://apps.apple.com/us/app/upvera/id6805657940)
- **MCP server.** Connects Claude, ChatGPT, Cursor and VS Code. "Add Upvera to Claude Code and let it draft your progress post from today's commits. You publish it." — [upvera.dev](https://upvera.dev/)
- **Value badge.** "A live SVG of a startup's Upvera Value for READMEs, sites and decks" at `app.upvera.co/badge/{slug}.svg`. The badge includes a 30-day sparkline and 30-day change. — [upvera.dev](https://upvera.dev/); [upvera.dev/llms.txt](https://upvera.dev/llms.txt)
- **Sign in with Upvera** (OpenID Connect: pairwise IDs, a "proof-of-personhood tier" and a "verified-founder claim"). — [upvera.dev](https://upvera.dev/)
- **App 1.7.0 (2026-10-20) release notes.** Upi at the top of Messages, video posts, a new Ranks, "Worlds: daily community votes on well-known tech products", a startup panel (proof connections, team invites, roadmap), Upvera ID, achievements. The App Store description also lists Messages/Collective (team channels), "Ember" (24-hour day record that seals into a Log) and "Drops" (Story-style sharing, and "Rewind" summarizing the last 30 days). — [App Store lookup](https://itunes.apple.com/lookup?id=6805657940)

**Target audience**
- "Startup founders, independent builders, people who like finding new projects early, and investors". The footer also has "Upvera for founders / builders / investors / hunters". — [upvera.co/en/about](https://upvera.co/en/about/)
- Very early founders are explicitly welcome. FAQ: "My startup is brand new and tiny. Is it still a fit? Yes. Upvera is made for the beginning of the road…" — [upvera.co/en](https://upvera.co/en/)
- For investors: "Upvera isn't an investment platform; no investing happens on it." — [upvera.co/en/ecosystem](https://upvera.co/en/ecosystem/)

**Pricing**
- **Free:** $0, "Free forever". Includes 1 startup, Upi "Fast level, 40 messages a day", Home/Discover/Ranks/messaging, proof links and founder card sharing.
- **Build:** $14.99/month. Includes 3 startups, all of Upi (200 messages/day), Collective team channels, Ember+, Drops+ and Rewind, 3 UPV/month and a Builder badge.
- **Scale:** $29.99/month. Includes unlimited startups, 10 Upis and 400 messages/day, advanced analytics, 8 UPV/month and a Scale badge.
- Billing goes through the App Store, with "Cancel anytime". — [upvera.co/en](https://upvera.co/en/#pricing)
- Yearly prices are $149.99 (Build) and $299.99 (Scale), and "there are no ads". — [upvera.co/llms.txt](https://upvera.co/llms.txt)
- The Value API offers "keys and signed webhooks on Scale". — [upvera.dev](https://upvera.dev/)

**Stage and traction (snapshot 2026-10-22)**
- iOS app: released 2026-09-06; version 1.7.0 shipped 2026-10-20; **0 ratings**; genre Business; languages EN and TR; seller "Tuna Akgun". — [App Store lookup API](https://itunes.apple.com/lookup?id=6805657940)
- Android: "Coming soon. Get notified". — [upvera.co/en](https://upvera.co/en/)
- Developer changelog: MCP server and first day roots went live 2026-10-17, Sign in with Upvera 2026-10-18, permanent addresses 2026-10-19, and upvera.dev opened 2026-10-20. — [upvera.dev/changelog](https://upvera.dev/changelog/)
- Ledger: "9 days chained to the genesis of 2026-10-13". — [upvera.tech](https://upvera.tech/)
- The public Value API (`/api/v1/startups`, as_of 2026-10-22T18:32Z) returned **9 startups**:
  - #1 Upvera (value 361.28, 8 wings), #2 Stawrate (159.13), #3 Worchitect (148.61), #4 Mixology Atlas, #5 Kays, #6 Dizi Film Takibi – FDP, #7 Trust RFQ, #8 AquoStudio, #9 Envy AI (100, 0 wings).
  - Several taglines are in Turkish.
  - [app.upvera.co/api/v1/startups](https://app.upvera.co/api/v1/startups)
- The public "Build log" on app.upvera.co shows Turkish-language posts, such as a long Mixology Atlas launch post. It also shows founder posts from Tuna Akgün with engagement counts in the single digits. — [app.upvera.co](https://app.upvera.co/)
- **Product Hunt:** the listing "Upvera: The network where builders turn progress into value" has launchState "live" and was scheduled for 2026-10-22 00:01 PT. At the snapshot it had 1 vote, 1 comment, daily rank 375 and no "featuredAt" value. — [producthunt.com/products/upvera](https://www.producthunt.com/products/upvera)
- **GitHub:** the only public repo, `upvera-co/ledger-roots`, was created 2026-10-13 and has 0 stars. — [github.com/upvera-co/ledger-roots](https://github.com/upvera-co/ledger-roots)

**Social proof**
- No named testimonials, customer logos or user counts appear on upvera.co. The homepage feed, ranking and post examples use illustrative startups and people (Kiln "Focus timer", Atlas Notes, Pebble, Ledger, Mosaic, Northwind; "Deniz Kaya", "Selin", "Arda"…). None of these appear in the real public API list. — [upvera.co/en](https://upvera.co/en/); [app.upvera.co/api/v1/startups](https://app.upvera.co/api/v1/startups)
- The trust signals are mainly verifiability claims rather than user proof:
  - "Most platforms ask you to trust their numbers. Upvera gives you ways to check its own."
  - "Don't take our word for it. Three ways to check Upvera without trusting Upvera."
  - [upvera.tech](https://upvera.tech/)
- "Upvera is built on Upvera — We share every day of our own build, in the open, on our own platform." — [upvera.co/en](https://upvera.co/en/)

**Tone of voice**
- The product sites are calm, terse, declarative and principle-led:
  - "Proof, not claims."
  - "Visibility can't be bought on any plan."
  - "An agent may write. A person publishes."
  - "Make today day one."
  - [upvera.co/en](https://upvera.co/en/); [upvera.tech](https://upvera.tech/)
- The founder's own in-app posts are much more hype-driven, for example "We clearly don't know how to slow down", "we went a little insane with this one" and "We're building some crazy shit." — [app.upvera.co](https://app.upvera.co/)

**Inconsistencies and unclear points across the three domains**
- **Category label varies by surface:**
  - "build in public platform" — [upvera.co/en](https://upvera.co/en/)
  - "progress platform" — [about](https://upvera.co/en/about/)
  - "the network of the building process" — [App Store](https://itunes.apple.com/lookup?id=6805657940)
  - "value network for people who build" — [Product Hunt](https://www.producthunt.com/products/upvera)
  - "A social network that makes the journey from idea to product visible" — Upvera's own startup tagline in the [API](https://app.upvera.co/api/v1/startups)
  - "building, made visible" — [app.upvera.co](https://app.upvera.co/) title
- **"Upvera by the numbers" strip on the homepage.** The server-rendered HTML shows "days on the App Store: 1" and "ads. Visibility can't be bought: 9". Yet llms.txt says the app has been live since 2026-09-06, and the site elsewhere says "no ads". These look like placeholder or animation-start values, possibly corrected by client-side JS; this was not visually confirmed. — [upvera.co/en](https://upvera.co/en/); [upvera.co/llms.txt](https://upvera.co/llms.txt)
- **Sign in with Upvera status.** upvera.dev labels it "Rolling out", while the changelog says "The OpenID Connect provider went live" on 2026-10-18. — [upvera.dev](https://upvera.dev/); [upvera.dev/changelog](https://upvera.dev/changelog/)
- **Proof sources.** The product site names four (GitHub, App Store, Vercel, npm), plus "and more". The tech site's Proof Engine also mentions "revenue tools and the product itself". — [upvera.co/en](https://upvera.co/en/); [upvera.tech](https://upvera.tech/)
- **Release date.** A founder post from about 2 days earlier said "Upvera 1.7.0 drops October 22", but the App Store shows 1.7.0 released 2026-10-20. — [app.upvera.co](https://app.upvera.co/); [App Store lookup](https://itunes.apple.com/lookup?id=6805657940)
- **Missing pages.** No blog exists on upvera.co. "Guides" (5 articles in EN and TR) serve that role. A changelog exists only on upvera.dev, and upvera.tech has "Releases" (rule versions). — [upvera.co/llms.txt](https://upvera.co/llms.txt); [upvera.dev/changelog](https://upvera.dev/changelog/)
- **Social links:** X @UpveraApp, Instagram @upverahq, LinkedIn /company/upverahq. Contact is destek@upvera.co ("destek" is Turkish for "support"). — [upvera.co/en/about](https://upvera.co/en/about/)

### Inferences
- **Peer framing.** Upvera launched on Product Hunt on the same day as this research. "I just launched on PH too" is therefore an authentic peer frame for emails to recent PH launchers. However, the PH traction at the snapshot (1 vote, rank 375) means Upvera cannot credibly promise distribution or visibility yet.
- **Audience size.** With about 9 ranked startups and a feed that is largely Turkish-language, an English-speaking PH founder who clicks through will find a very small community. Outreach should be honest about being early, for example "be one of the first 50". Implying an established audience is likely to backfire when the founder checks.
- **Illustrative sample data.** Kiln, Atlas Notes and the other sample startups could read as fake social proof to a skeptical founder unless they are clearly labelled as examples.
- **Self-ranking.** Upvera's own startup sits at #1 on its own Ranks with value 361, more than double #2. Outsiders may see this as self-serving.
- **Pre-outreach fixes (to check, not confirmed bugs):** the "1 day on the App Store" and "9 ads" counters, and the www.upvera.dev / www.upvera.tech hostnames. Founders who receive cold email typically check the sender's site.
- **Tone mismatch.** The product sites' tone ("Proof, not claims") suits skeptical, spam-weary founders. The founder's hype tone in the app does not match it.
- **Crypto confusion.** The UPV/wings/"value" vocabulary may trigger crypto or "token" suspicion even though the site explicitly disclaims money and investment. Leading an email with UPV/wings is probably unwise.

### Gaps
- Real user, startup and post counts were not found. The value API returned 9 startups; whether it paginates or caps at 9 is unknown.
- The homepage counters were not rendered visually; only the server HTML was read, so the "1" and "9" values may be animation start values.
- No pricing page beyond the homepage section exists. Yearly prices appear only in llms.txt.
- X, LinkedIn and Instagram profiles were not opened, so follower counts are unknown.

---

## Q2. What would a founder who launched on Product Hunt in the last few weeks concretely gain from Upvera?

### Takeaway
Upvera's own copy positions it as the antidote to launch-day spikes. It offers a persistent, verified public record of the days before and after a launch, auto-filled from GitHub, App Store, Vercel or npm. Its features map well to post-launch needs for **credibility** (verified proof, sealed days, a value receipt), **staying visible after the spike** (daily posts, Feed, Discover) and **content/distribution help** (MCP drafts from commits, Drops and Rewind sharing, an embeddable badge). Its weakest point today is raw audience size and distribution.

### Cited Findings
- **Positioning against launch sites** (direct copy to reuse):
  - "Launch sites put a product in front of people for a single day… when you do launch, your days on Upvera are the story you tell." — [upvera.co/en FAQ](https://upvera.co/en/)
  - "Upvera isn't a launch day; it's where the days before and after a launch live." — [promotion guide](https://upvera.co/en/guides/how-to-promote-your-startup/)
- **Post-launch silence is the pain Upvera names:**
  - "Most founders squeeze promotion into launch day… then silence."
  - "What if attention drops after launch?"
  - [promotion guide](https://upvera.co/en/guides/how-to-promote-your-startup/)
- **Evidence that the post-PH drop-off is real** (external example): OpenStatus finished #2 Product of the Day with 416 upvotes, yet got only 687 visits, about 10 users and 0 paying customers. Its founder concluded PH doesn't deserve "a serious place in marketing strategy". — [OpenStatus blog, 2025-10-22](https://www.openstatus.dev/blog/our-producthunt-launch-brutal-reality)
- **Credibility and trust.** PH rankings are widely distrusted; OpenStatus reports upvotes for sale at about $40 per 100 and sees VC-backed tools carried by friends and investors. — [OpenStatus](https://www.openstatus.dev/blog/our-producthunt-launch-brutal-reality) Upvera's counter-offer:
  - "There is no field where a founder types traction. Work is read where it lives."
  - "visibility can't be bought on any plan."
  - [upvera.tech](https://upvera.tech/); [upvera.co/en](https://upvera.co/en/)
- **Low effort after launch:** "connect once and your days fill themselves"; the MCP server lets Claude Code, Cursor, VS Code or ChatGPT draft a progress post "from today's commits. You publish it." — [upvera.co/en](https://upvera.co/en/); [upvera.dev](https://upvera.dev/)
- **Embeddable proof:** the live value badge for README, site or deck shows a 30-day sparkline and change. — [upvera.dev/llms.txt](https://upvera.dev/llms.txt)
- **Shareable recap:** "Drops — Share your profile, startup and posts as a Story, and let Rewind sum up your last 30 days" (Rewind is listed under the Build plan on pricing). — [App Store](https://itunes.apple.com/lookup?id=6805657940); [upvera.co/en pricing](https://upvera.co/en/#pricing)
- **Audience types:**
  - Hunters: "Catch launches on day one… Your Prime becomes a new startup's first visibility."
  - Investors: "know a startup by its days, not its deck."
  - [upvera.co/en/ecosystem](https://upvera.co/en/ecosystem/)
- **Feedback:** Prime/Pass reactions and messaging with founders; Pass "helps Discover learn what not to show you". — [upvera.co/en/about](https://upvera.co/en/about/)
- **Persistent public page:** "Every startup on Upvera gets a public page." — [upvera.co/en/about](https://upvera.co/en/about/)
- **Free tier is enough to try:** 1 startup, proof links, Feed, Discover, Ranks, messaging. — [upvera.co/en pricing](https://upvera.co/en/#pricing)

### Inferences
Mapping post-launch needs to Upvera features:

| Post-launch need | Upvera feature | Strength today |
|---|---|---|
| Keep momentum and attention after the PH spike | Daily one-line posts, Feed, Discover, Ranks by rhythm | Concept strong; audience small |
| Credibility that isn't buyable votes | Proof links + ownership verification, sealed days, value "receipt", "visibility can't be bought" | Strongest, most differentiated |
| Content to post everywhere after launch | MCP/Upi drafts from commits, Drops/Rewind, founder card | Useful for dev-tool founders using Claude Code or Cursor |
| Social proof assets | Live value badge (README, site, deck) | Low value while Upvera is unknown |
| Feedback/users | Prime/Pass, messaging, hunters persona | Weak until the community grows |
| Investor visibility | "know a startup by its days" | Speculative at current scale |

- The best-fit recipients are probably technical founders with a public GitHub repo, npm package, Vercel deploy or App Store app. For them, connecting is near-zero effort and the "verified proof" angle is concrete. Non-technical or service businesses get less from proof links.
- The most defensible hook is a reframe rather than a distribution promise: "your PH day is over; your build log doesn't have to be", "proof instead of upvotes". Recipients can verify that claim, which matters for skeptical founders (see Q6).

### Gaps
- Upvera publishes no data on outcomes for its founders (traffic, users or investor contacts gained).
- It is unclear whether startup pages on app.upvera.co are indexed and rank in search, which is a possible SEO/backlink benefit. Not verified.

---

## Q3. How did comparable platforms (Product Hunt, BetaList, Indie Hackers, Starter Story, Uneed, Peerlist, Microlaunch, DevHunt, AppSumo…) recruit their first makers/founders?

### Takeaway
The pattern that recurs across documented cases is personal, one-to-one outreach by the founder of the platform. Each case offered something founders already wanted, usually exposure or a story told about them, and asked for very little. Several platforms also put the founder's product on the platform first and let the founder discover it. Early efforts were small and high-touch (dozens to low hundreds of people), most recipients declined, and growth compounded once early participants shared their own feature. Documented cold-email templates with measured results from these platforms are almost nonexistent.

### Cited Findings

**Product Hunt (origin story, 2013–2014; historical)**
- Started as a Linkydink email list. Hoover invited "maybe a couple dozen people" he knew, mostly startup people. Forwarding grew it to "a couple hundred", and the list later passed 43,000 subscribers. — [First Round Review, 2015](https://review.firstround.com/product-hunt-is-everywhere-this-is-how-it-got-there/)
- He contacted people directly by email and Twitter in the tone of "emailing a friend" and rarely sent mass emails. He emailed mockups to influential followers for feedback before building, which made early users feel like insiders. — [First Round Review](https://review.firstround.com/product-hunt-is-everywhere-this-is-how-it-got-there/)
- **Makers' first contact was seeing their own product listed:** "makers often first encounter the site by seeing their own product listed", which brought free exposure; a green "M" maker badge rewarded makers who joined comment threads. — [First Round Review](https://review.firstround.com/product-hunt-is-everywhere-this-is-how-it-got-there/)
- Exclusivity: commenting and submitting were invite-only, and invitees had to tweet their invite, which spread the word. — [First Round Review](https://review.firstround.com/product-hunt-is-everywhere-this-is-how-it-got-there/)
- In a 2014 HN thread, commenters called PH's unrequested notifications to makers spam, while PH's operators said many founders were happy to be notified. This came from a search snippet; the thread itself was not fully read. — [HN item 8048705](https://news.ycombinator.com/item?id=8048705)

**Indie Hackers (2016; historical)**
- Courtland Allen built a list of **140 companies** and spent "days" finding emails and cold-emailing all of them to ask for revenue-transparent interviews. "The vast majority" declined, and one replied "Fuck off." Reasons for declining: not wanting to share revenue, or fear of clones in competitive niches. Allen observed that those who did share "have benefited a lot because people really resonate with transparency." — [Garrett Dimon interview with Courtland Allen (c. 2017)](https://garrettdimon.com/starting-and-sustaining/interviews/courtland-allen)
- Each profiled business got a short founder interview, so the offer was free exposure plus a story. — [Software Engineering Daily](https://softwareengineeringdaily.com/2016/11/04/indie-hackers-with-courtland-allen/) (via search summary)

**Starter Story (2017 onward; historical)**
- Pat Walls "emailed founders a list of questions" about how they built their companies and turned the answers into written case studies. He positioned it as "almost like a mini Forbes for bootstrap businesses", and over about 8 years it grew to "thousands" of case studies. — [Simon Owens, 2026-03-10](https://simonowens.substack.com/p/how-starter-story-grew-from-a-side)
- The following come from a search summary of HubSpot acquisition coverage, not verified from the primary source. Recruiting got easier once sample case studies existed, interviewees shared their write-ups on social media (some posts took off on Reddit, HN and PH), and he switched from live interviews to an emailed Q&A template so founders could answer on their own time. — [pulse2.com](https://pulse2.com/hubspot-acquires-entrepreneur-media-brand-starter-story)
- An aggregator claims Walls cold-emailed "6,000+ businesses". This is unverified and secondary. — [onepage-research](https://onepage-research.sliplane.app/products/starter-story)

**BetaList (2010–2015; historical)**
- Marc Köhlbrugge started BetaList as a Tumblr page while seeking beta testers for his own app. He pitched TechCrunch's co-editor in "a couple of brief emails", presenting BetaList as bigger than it was, and won a mention that drove early growth. Featured pre-launch startups included IFTTT, Fab and Mailbox. — [Mixergy](https://mixergy.com/interviews/marc-kohlbrugge-betalist); [Typefully "10 years of BetaList"](https://typefully.com/marckohlbrugge/10-years-of-betalist-Uq3vYQJ) (via search summary)
- By 2015: 4,565+ startups featured and about 700 submissions a month. Founders came inbound once the audience existed. — [PerformanceIn, 2015](https://performancein.com/news/2015/02/26/ones-watch-story-behind-startup-directory-betalist/) (via search summary)

**Uneed (2019 onward)**
- Thomas Sanlis added tools himself, one tool a day for more than three years, so the directory was populated before makers were asked for anything. Listing tools created "reciprocal backlink opportunities with those tool sites". — [Starter Story breakdown](https://www.starterstory.com/uneed-breakdown)
- Monetization: free listing, or pay $50 to skip the waiting list. — [Starter Story breakdown](https://www.starterstory.com/uneed-breakdown)
- He pivoted the directory into a launch platform out of growing dissatisfaction with Product Hunt, and revenue grew to about $7k/month (self-reported). — [Indie Hackers post](https://indiehackers.com/post/E4c93HRVYcCQl3GMvvhN) (via search summary; page returned 403)

**Peerlist (2022–2023)**
- Akash Bhadange said Peerlist passed 20,000 users, 60% of them verified, without marketing spend. — [TechCrunch, 2023-01-23](https://techcrunch.com/2023/01/23/hubspot-dharmesh-shah-peerlist-investment-linkedin-alternative) (via search summary)
- Growth came from an invite-only beta, with users putting their Peerlist profile links in Twitter bios and resumes. — [subscribed.fyi](https://subscribed.fyi/?p=20771) (secondary)
- No source documents manual cold outreach.

**AppSumo (2010; historical)**
- Noah Kagan cold-emailed a Reddit co-founder, offered breakfast, and asked for free ad space because the promotion would be valuable to Redditors. His first deal used a friend's product on a revenue split ($7 per Pro sale). Kagan's takeaway: it "can't hurt to ask… especially when you're offering value". — [AppSumo blog](https://appsumo.com/blog/how-noah-kagan-built-appsumo) (via search summary)
- Accounts conflict on whether Imgur or Reddit came first. — [Starter Story AppSumo breakdown](https://www.starterstory.com/appsumo-breakdown)

**Microlaunch / DevHunt**
- Microlaunch's creator says the goal is "to help product makers with early product exposure", with a monthly ranking format. — [AlternativeTo](https://alternativeto.net/software/microlaunch/about) (via search summary)
- DevHunt: free submission with a dofollow backlink, $49 featured placement, GitHub-authenticated voting. This comes from a third-party skill file and is unverified. — [sharedcontext.ai](https://sharedcontext.ai/skills/external/sales-skills/sales-devhunt)

**A PH-adjacent outreach case (Reply.io)**
- A short cold email ("four-sentence… written in broken English") to one highly engaged PH user (500+ followers, 700+ upvotes, about 60 products submitted) led to an introduction and a #2 finish on Product Hunt. Reply.io credits targeting the right person, not the wording. — [Reply.io blog](https://reply.io/blog/sales/how-using-our-own-app-got-us-to-number-2-on-product-hunt-and-50k-in-revenue/) (via search summary)

### Inferences
- Common winning formula: **(1)** a founder-to-founder personal note, **(2)** an offer centred on the recipient (their story, exposure, or their product already shown), **(3)** a tiny ask, **(4)** exclusivity or early-insider framing, **(5)** a loop where participants share their own feature.
- Upvera can mirror the Indie Hackers and Starter Story offer of "we tell your story". It could offer to feature a founder's post-launch build log, or a short "what happened after your PH launch" Q&A on Upvera's guides or X. That gives the founder exposure before Upvera asks for anything.
- The Product Hunt and Uneed "list first" pattern is attractive but conflicts with Upvera's principles. Proof requires the founder's own verified ownership, and pages are founder-created. Listing someone without consent would undercut "Proof, not claims" (see Q6).
- Expect most recipients to ignore or decline even good outreach. Allen's "vast majority" declined. Small, carefully chosen batches beat volume.

### Gaps
- None of these platforms has a published cold-email template with measured reply rates. The Indie Hackers 1.0 retrospective and the DevHunt origin story returned 403 and could not be read.
- No first-hand outreach accounts for Microlaunch, DevHunt, Peerlist's Launchpad, Gumroad's early creators or Launch HN were found. Launch HN is YC-internal and not an outreach channel.

---

## Q4. "Give-first" offers that worked on founders, and what felt spammy

### Takeaway
Documented give-first successes for founder-facing platforms take the form of exposure: a feature, an interview, a listing, a badge, an introduction. Public evidence that free audits or teardowns lift founder reply rates is thin and anecdotal. The spam signature founders describe is a generic pitch to sell a service (upvotes, Reddit promotion, paid featured spots, agency work) sent right after a launch, with no real knowledge of the product.

### Cited Findings
- **Exposure as the gift:**
  - Indie Hackers interviews and Starter Story case studies offered founders a published story; participants who shared "have benefited a lot". — [Garrett Dimon / Courtland Allen](https://garrettdimon.com/starting-and-sustaining/interviews/courtland-allen); [Simon Owens](https://simonowens.substack.com/p/how-starter-story-grew-from-a-side)
  - Product Hunt makers discovered their products already listed, with free exposure. — [First Round Review](https://review.firstround.com/product-hunt-is-everywhere-this-is-how-it-got-there/)
  - Uneed's listings created reciprocal backlinks. — [Starter Story](https://www.starterstory.com/uneed-breakdown)
- **Audit-style offer (anecdotal):** an Indie Hackers founder sent 43 cold emails, got 17 replies and 1 paying customer. A commenter credited the replies to the sender's expertise in spotting broken websites, i.e. a specific, useful observation, rather than the tool. This came from a search summary; the page returned 403. — [Indie Hackers post](https://www.indiehackers.com/post/i-sent-43-cold-emails-with-my-own-tool-17-replied-1-paid-heres-the-unofficial-launch-329774e623)
- **Value plus a tiny ask:** Kagan asked Reddit for free ads because the deal itself was valuable to Reddit's users. — [AppSumo blog](https://appsumo.com/blog/how-noah-kagan-built-appsumo) (via search summary)
- **What felt spammy:**
  - **Ziva** (launched on PH 2026-02-23): about 32 unread emails within 30 hours, "almost all unsolicited pitches" selling generic services, template-driven and showing no knowledge of the product. One pitch, from snoogrow.com with subject "where ziva.sh users lurk", offered automated Reddit promotion in r/godot, a subreddit that bans AI content. The author's conclusion: don't post on PH. — [Ziva blog, 2026-02-24](https://ziva.sh/blogs/dont-post-on-product-hunt)
  - **OpenStatus:** at 9 AM on launch day the founder got an email "congratulating me on the launch and my product" and assumed it was broken AI outreach. His LinkedIn inbox filled with offers to sell upvotes. — [OpenStatus, 2025-10-22](https://www.openstatus.dev/blog/our-producthunt-launch-brutal-reality)
- **Fatigue with AI outreach tools.** On a PH listing for a cold-email generator, a commenter noted "the flood of AI-wrapper email outreach services… makes it hard to see whats actually interesting". — [hunted.space listing](https://www.hunted.space/product/cold-email-generator/launches/cold-email-generator-2) (via search summary)

### Inferences
Give-first offers Upvera can make from what it already has (all inferences, untested):
- **(a) A short, specific observation about their launch** that shows the email was not mass-generated (see Q5).
- **(b) An invitation to be featured**, for example in an Upvera guide or X thread about "what happened after launch week", or as a case study of a founder who keeps building in public. This follows the Indie Hackers and Starter Story pattern.
- **(c) A ready-to-use asset:**
  - the guide "How to promote your startup… after launch" (free, no sign-up);
  - for dev-tool founders, the one-line `claude mcp add` command that turns their commits into a post draft;
  - the domain TXT checker or the "check a startup's claims" tools on upvera.tech.

Offers to avoid: anything resembling the spam categories founders complain about. That means no upvotes, no paid "featured" spots, no "we can promote you to X users", and no badge-for-a-fee. Upvera's "visibility can't be bought" principle is a strong contrast to make explicit.

### Gaps
- No controlled data was found comparing give-first offers (audit, report, feature) against plain asks for founder audiences specifically.
- No examples were found of a platform sending founders a free personalized launch analytics report, or how such a report was received.

---

## Q5. Using launch data for relevance — referencing a founder's specific launch (date, rank, category, comments)

### Takeaway
Referencing a founder's launch is now the default move of spammers ("congrats on your launch"), so it no longer signals relevance by itself. Founders treat an early, generic congratulations as an automation tell. Specific, verifiable references can still work. Examples include engaging with something said in the launch comments, or pointing at a concrete detail of the product or its trajectory. So can targeting precisely, as in Reply.io's one email to one highly engaged PH user.

### Cited Findings
- A generic launch-day congratulation was read as "broken AI outreach". — [OpenStatus](https://www.openstatus.dev/blog/our-producthunt-launch-brutal-reality)
- Launch-day senders "apparently scraped the address from the Product Hunt launch page". Pitches arrived "at all hours", and two more came in while the author was writing the post. — [Ziva](https://ziva.sh/blogs/dont-post-on-product-hunt)
- Targeting beat wording: Reply.io researched one PH user's profile (followers, upvotes, products submitted) before sending a short email. — [Reply.io](https://reply.io/blog/sales/how-using-our-own-app-got-us-to-number-2-on-product-hunt-and-50k-in-revenue/) (via search summary)
- Founder-community advice on PH outreach: "the standard rules of cold emails apply", with specificity about the recipient as the central point. — [Indie Hackers thread](https://www.indiehackers.com/post/whats-new-tips-for-a-successful-product-hunt-launch-a33abbfe1f) (via search summary)
- Upvera's own copy gives a data-based, non-flattering angle for after a launch. It names "Going silent after launch" as a mistake and recommends that founders "share what you learned and keep posting". — [Upvera promotion guide](https://upvera.co/en/guides/how-to-promote-your-startup/)
- Real post-launch outcome data shows why a founder may be receptive a few weeks later: 416 upvotes but only about 10 users. — [OpenStatus](https://www.openstatus.dev/blog/our-producthunt-launch-brutal-reality)

### Inferences
- **Timing:** emailing 1–3 weeks after the launch, rather than on launch day, avoids the spam flood and meets the founder in the "post-launch silence" that Upvera's guide describes. This timing is untested.
- **Relevance markers that are hard to fake:**
  - a quote from or reply to a specific maker comment;
  - a concrete product detail;
  - a public signal of continued building, such as a recent GitHub commit, App Store update or changelog entry, which ties directly to Upvera's "proof read from source" idea;
  - a peer note: "we launched on PH on 22 Oct too".
- **Avoid leading with rank or upvote numbers.** It mirrors the vanity metrics Upvera says it rejects, and it reads like the scraped-data emails founders complain about.
- **Disclose the data source.** One line such as "saw your Show HN / PH launch on <date>" is honest. Over-detailed data recall (rank, vote count, comment count) may feel surveilled. This is an inference; no direct evidence was found.

### Gaps
- No published experiment measured how founders respond to emails citing launch rank, date or category versus generic emails.
- No data was found specific to Show HN outreach. Searches returned only generic VC cold-email material.

---

## Q6. Pitfalls: platforms and vendors that burned reputation with founders through spammy outreach

### Takeaway
The post-launch founder inbox is saturated with low-quality pitches: upvote sellers, Reddit astroturfing bots, generic agencies and directory or featured-listing upsells. Some founders now conclude that launching on PH itself isn't worth the inbox damage. The paid-directory ecosystem is widely viewed as snake oil, and bulk "claim/featured listing" emails are recognized as spam even by directory-software vendors. The lesson for Upvera is to behave visibly unlike those senders.

### Cited Findings
- **Ziva's founder** recommends not posting on PH at all because of the flood (32 pitches in 30 hours). He suggests PH should hide launchers' emails behind a captcha. — [Ziva, 2026-02-24](https://ziva.sh/blogs/dont-post-on-product-hunt)
- **OpenStatus:** upvote sellers on LinkedIn, 100 upvotes for about $40, and the conclusion "Product Hunt is Dead, Prove me Wrong!" The founder was unsure whether to even display the PH badge. — [OpenStatus, 2025-10-22](https://www.openstatus.dev/blog/our-producthunt-launch-brutal-reality)
- **Directory submissions as "snake-oil":** paid listing fees range from $10 to $150 with no link between price and quality, and Fiverr gigs promise hundreds of submissions backed only by "proof of submission". — [Peerlist article by Abhishek Iyer](https://peerlist.io/zztopz/articles/my-journey-of-submitting-to-ai-saas-directories) (via search summary)
- An SEO practitioner who runs a directory says mass submission stopped working years ago. Thin directories with no traffic or editorial review "can actively hurt you". — [alexcloudstar.com, 2026](https://www.alexcloudstar.com/blog/startup-directory-submissions-seo-2026) (via search summary)
- A directory-software vendor's own support documentation says mass unsolicited emails to "Claim Listings" or imported contact lists "would be considered SPAM". — [Brilliant Directories support](https://support.brilliantdirectories.com/support/solutions/articles/5000558357) (via search summary)
- **Product Hunt's own early lesson** (historical): keeping submissions invite-only kept out self-promoters, and notifying makers without being asked drew "spam" complaints from some HN users in 2014. — [First Round Review](https://review.firstround.com/product-hunt-is-everywhere-this-is-how-it-got-there/); [HN 8048705](https://news.ycombinator.com/item?id=8048705) (via search summary)

### Inferences
Lessons for Upvera's outreach (inferred from the above; untested):
1. **Never sell visibility.** Lead with "visibility can't be bought on any plan, no ads". It is the exact opposite of the upvote and featured-spot spam, and recipients can verify it on Upvera's site.
2. **No paid tiers in the first email.** Build/Scale and UPV should not appear. Founders associate post-launch emails with upsells.
3. **Don't create pages for founders without consent.** "We've already listed you, claim your profile" emails are a known spam pattern. They also contradict Upvera's ownership-verification model.
4. **Send from a person.** Tuna Akgün as founder, plain text, a real reply address, and no tracking-heavy templates.
5. **Small, hand-picked batches.** Mass sends to every PH launcher would put Upvera in the same bucket as snoogrow-style vendors. Any public complaint would hurt a platform whose brand is "Proof, not claims".
6. **Fix site inconsistencies before sending:**
   - the "1 day on the App Store" and "9 ads" counters (if they really render that way);
   - the www subdomains;
   - unlabeled sample startups;
   - the mixed category labels.

   Skeptical founders will check the site, and any mismatch reads as "claims, not proof".
7. **Be explicit that UPV and "value" are not crypto or investment.** The site already says so, but the email should avoid those terms entirely.

### Gaps
- No case study was found of a specific launch platform publicly apologizing for or reversing an outreach campaign. The evidence is founder anecdotes, not systematic.
- No data was found on unsubscribe or complaint rates for founder-targeted outreach by platforms.
