<p align="center">
  <img src="https://capsule-render.vercel.app/api?type=waving&height=220&text=Real-Time%20Multiplayer%20Leaderboard&fontAlign=50&fontAlignY=40&color=timeGradient&customColorList=6,8,12,14,20&fontColor=ffffff&fontSize=36&animation=fadeIn" width="100%" />
</p>

<p align="center">
  <img src="https://readme-typing-svg.demolab.com?font=JetBrains+Mono&weight=600&size=22&pause=1000&color=9333EA&center=true&vCenter=true&multiline=true&repeat=true&width=700&height=120&lines=Real-Time+Multiplayer+Leaderboard;ELO+Rating+System+%7C+Live+WebSocket+Updates;Match+History+%7C+Player+Profiles+%7C+Embeddable;Node.js+%7C+Socket.io+%7C+SQLite+%7C+React" alt="Typing SVG" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" />
  <img src="https://img.shields.io/badge/Express-000000?style=for-the-badge&logo=express&logoColor=white" />
  <img src="https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" />
  <img src="https://img.shields.io/badge/Socket.io-010101?style=for-the-badge&logo=socket.io&logoColor=white" />
  <img src="https://img.shields.io/badge/SQLite-07405E?style=for-the-badge&logo=sqlite&logoColor=white" />
  <img src="https://img.shields.io/badge/License-MIT-9333EA?style=for-the-badge" />
</p>

---

## Overview

A full-stack real-time multiplayer leaderboard system featuring live ELO rating updates, persistent match history, player profiles with progression charts, and an embeddable widget — all powered by WebSockets.

- Live leaderboard with instant rank updates via Socket.io
- ELO rating engine recalculates after every match
- Per-game filtering — run Chess, Valorant, and Street Fighter on one server
- Player profiles with ELO history line chart and head-to-head records
- Embeddable compact widget via `?widget=true` URL param
- Dark purple UI (`#0d1117` / `#9333ea`) with animated rank change highlights

---

## ELO Rating System

This project uses the classic ELO rating algorithm, the same system used in chess and many competitive games.

| Scenario | Formula |
|---|---|
| Expected Score | `E = 1 / (1 + 10^((opponent_elo - player_elo) / 400))` |
| New ELO | `new_elo = old_elo + K * (actual_score - expected_score)` |
| K-Factor | `32` (standard competitive K-factor) |
| Win | actual score = `1.0` |
| Loss | actual score = `0.0` |
| Draw | actual score = `0.5` each |

**Example:** A 1200-ELO player beating a 1400-ELO opponent gains ~26 ELO points (upset bonus). Losing to them costs only ~6 points.

---

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/players` | Register a new player `{ name, game_name }` |
| `GET` | `/api/players` | List all players (optional `?game=NAME`) |
| `GET` | `/api/leaderboard` | ELO-sorted leaderboard (`?game=NAME&limit=50`) |
| `POST` | `/api/match` | Record a match result + trigger ELO recalc |
| `GET` | `/api/player/:id/history` | Player profile + match history |
| `GET` | `/api/games` | List all distinct game names |

### Socket.io Events

| Event | Direction | Payload |
|-------|-----------|---------|
| `leaderboard:subscribe` | Client → Server | `game_name` — join game room |
| `leaderboard:data` | Server → Client | `{ game_name, leaderboard }` — initial snapshot |
| `leaderboard:update` | Server → Client | `{ leaderboard, match }` — broadcast on match |
| `match:submitted` | Client → Server | Full match data — process via socket |
| `match:confirmed` | Server → Client | `{ success, match }` |

---

## Quick Start

### Prerequisites

- Node.js 18+
- npm or yarn

### 1. Backend

```bash
cd backend
npm install
npm run dev
# Server starts at http://localhost:3001
```

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
# App opens at http://localhost:5173
```

### 3. Register Players and Play

1. Open `http://localhost:5173`
2. Go to **Register** → add players with a game name (e.g. `Chess`)
3. Go to **Submit Match** → select two players, enter scores, pick a winner
4. Watch **Leaderboard** update in real time across all open browser tabs

---

## Project Structure

```
real-time-multiplayer-leaderboard/
├── backend/
│   ├── server.js          # Express + Socket.io + SQLite server
│   ├── package.json
│   └── data/
│       └── leaderboard.db # Auto-created on first run
└── frontend/
    ├── index.html
    ├── vite.config.js     # API + WebSocket proxy to :3001
    └── src/
        ├── main.jsx       # React entry point
        ├── App.jsx        # Full dashboard (4 views)
        └── App.css        # Dark purple theme
```

---

## Embeddable Widget

Add a compact live top-10 table to any webpage:

```html
<iframe
  src="http://localhost:5173?widget=true"
  width="480"
  height="440"
  style="border:none; border-radius:12px;"
/>
```

The widget connects via Socket.io and updates in real time — no refresh needed.

---

## Multi-Game Support

Each player is registered under a specific game name. The leaderboard, match submission, and widget all support per-game filtering. Run a single server for multiple competitive communities simultaneously.

---

<p align="center">
  <img src="https://capsule-render.vercel.app/api?type=waving&section=footer&height=120&color=timeGradient&customColorList=6,8,12,14,20" width="100%" />
</p>
