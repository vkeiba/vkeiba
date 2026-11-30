# vKeiba (仮想競馬) 🏇
**Virtual Paddock, Parimutuel Wagering & Club Derby Standings**

A complete, full-stack horse racing betting web application with live stream video embedding (Kick & YouTube), anonymous persistent accounts across devices, real-time parimutuel pool calculations (Win, Place, Exacta, Trifecta), and club leaderboards.

---

## 🌟 Key Features

1. **Anonymous Yet Persistent Accounts (By Device)**
   - Zero login friction: Visitors get an instant anonymous trainer profile with **1,000 PTS** starting chips.
   - Balances and pending bets automatically persist across visits in browser storage.
   - **Cross-Device Sync:** Generate a secure, expiring 6-digit sync code on one device (e.g., Phone) and enter it on another (e.g., PC) to link the same bankroll without passwords or emails.

2. **Live Video Streaming Support**
   - Embeds **Kick streams** (`player.kick.com/channel`) or **YouTube Live streams** directly alongside the paddock and betting slip.
   - Expandable / collapsible player with live indicator.

3. **Authentic Parimutuel (Tote) Wagering Engine**
   - Independent pools for each bet type:
     - **WIN**: 1st place finisher.
     - **PLACE**: Top 2 finishers (split pool).
     - **EXACTA**: 1st and 2nd in exact order.
     - **TRIFECTA**: 1st, 2nd, and 3rd in exact order.
   - Includes automatic consolation / fallback rules if nobody hits an exotic combination, ensuring fair outcomes in private club environments.

4. **Live Leaderboards & Club Battles**
   - **Individual Bettor Rankings:** Rank, handle, club badge, chips, net profit, and win rate %.
   - **Club Derby Standings:** Aggregated team bankrolls and average member profits across rival clubs (Team Spica, Team Rigil, Team Canopus, Team Capella, and Independents).

5. **Built-In Anonymous Paddock Live Chat**
   - Real-time chat room built right into the paddock alongside the betting slip.
   - Fully anonymous: every participant posts simply as `Neigha` with no user IDs, handles, or club tags exposed.
   - **Official Settlement Alerts:** Broadcasts real-time alerts whenever official race podium payouts are declared!

6. **Race Marshall Admin Suite (`/admin`)**
   - Protected by the `ADMIN_KEY` environment variable (validated server-side with `HttpOnly` signed session cookies).
   - **Netkeiba 1-Click Race Import:** Paste any Netkeiba link (e.g. `https://en.netkeiba.com/race/shutuba.html?race_id=...`) to auto-fill the race number, stakes title, track distance, and full runner fields with real names, jockeys, and official JRA 8-bracket colors.
   - **Race Management:** Create new race paddocks with runners, jockeys, silk colors, and morning-line reference odds. One-click gate controls: **Open Wagering** $\leftrightarrow$ **Lock Gates** $\rightarrow$ **Settle & Pay Out**.
   - **Club Derby Management:** Create, edit, rename, recolor, or delete rival clubs. Live member counters track how many bettors belong to each team. Safe deletion automatically reassigns existing bettors.

---

## 🚀 Quick Start (Running Locally or on Vercel + Turso)

The app is built with Next.js, Tailwind CSS, and uses `@libsql/client` — supporting both zero-config local SQLite (`file:data/vkeiba.db`) and remote **Turso** databases (`TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN`).

```bash
cd /home/pete/vkeiba

# Run development server
npm run dev

# Or build & run production server
npm run build
npm run start -- -p 3000
```

### Deploying to Vercel + Turso
Set these environment variables in Vercel Project Settings:
* `ADMIN_KEY` — strong random secret for `/admin`
* `TURSO_DATABASE_URL` — e.g. `libsql://your-db-name.turso.io`
* `TURSO_AUTH_TOKEN` — your Turso database auth token

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🔐 Admin Access

Set `ADMIN_KEY` in `.env.local` (or your server environment) before starting the app, then navigate to [http://localhost:3000/admin](http://localhost:3000/admin):

```bash
ADMIN_KEY=your-strong-random-secret npm run dev
```

---

## 📁 Project Architecture

```
vkeiba/
├── data/
│   └── vkeiba.db                     # SQLite database (ACID atomic ledger)
├── src/
│   ├── app/
│   │   ├── page.tsx                  # Live Paddock, Stream & Betting arena
│   │   ├── leaderboard/page.tsx      # Individual & Club Derby leaderboards
│   │   ├── admin/page.tsx            # Marshall control dashboard
│   │   └── api/
│   │       ├── auth/session/         # Anonymous session generator & profile
│   │       ├── auth/sync/generate/   # 6-digit expiring sync code generator
│   │       ├── auth/sync/claim/      # 6-digit sync code redemption
│   │       ├── races/                # Active races & live pool totals
│   │       ├── bets/                 # Atomic bet placement & bet history
│   │       ├── leaderboard/          # Rankings & statistics
│   │       └── admin/races/          # Create, lock, and settle races
│   ├── components/
│   │   ├── Navbar.tsx                # Brand, chip balance, club badge, sync
│   │   ├── BettingSlip.tsx           # Win/Place/Exacta/Trifecta slip
│   │   ├── LiveStreamEmbed.tsx       # Kick / YouTube player
│   │   ├── DeviceSyncModal.tsx       # 6-digit code generator & entry UI
│   │   └── ProfileModal.tsx          # Handle & Club affiliation selector
│   └── lib/
│       ├── db.ts                     # Database schema & initial seeding
│       ├── payouts.ts                # Parimutuel math & fallback engine
│       └── types.ts                  # TypeScript interfaces
```
