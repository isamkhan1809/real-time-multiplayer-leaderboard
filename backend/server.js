const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

app.use(cors());
app.use(express.json());

// Ensure data directory exists
const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

// Initialize SQLite database
const db = new Database(path.join(dataDir, 'leaderboard.db'));

// Create tables
db.exec(`
  CREATE TABLE IF NOT EXISTS players (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    game_name TEXT NOT NULL,
    elo INTEGER DEFAULT 1200,
    wins INTEGER DEFAULT 0,
    losses INTEGER DEFAULT 0,
    draws INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS matches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    player1_id INTEGER NOT NULL,
    player2_id INTEGER NOT NULL,
    winner_id INTEGER,
    player1_score REAL DEFAULT 0,
    player2_score REAL DEFAULT 0,
    game_name TEXT NOT NULL,
    played_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (player1_id) REFERENCES players(id),
    FOREIGN KEY (player2_id) REFERENCES players(id)
  );
`);

// ELO calculation
const K_FACTOR = 32;

function expectedScore(playerElo, opponentElo) {
  return 1 / (1 + Math.pow(10, (opponentElo - playerElo) / 400));
}

function calculateNewElo(playerElo, opponentElo, actualScore) {
  const expected = expectedScore(playerElo, opponentElo);
  return Math.round(playerElo + K_FACTOR * (actualScore - expected));
}

function updateElos(player1Id, player2Id, winnerId, isDraw) {
  const player1 = db.prepare('SELECT * FROM players WHERE id = ?').get(player1Id);
  const player2 = db.prepare('SELECT * FROM players WHERE id = ?').get(player2Id);

  if (!player1 || !player2) return;

  let p1Score, p2Score;

  if (isDraw) {
    p1Score = 0.5;
    p2Score = 0.5;
  } else if (winnerId === player1Id) {
    p1Score = 1.0;
    p2Score = 0.0;
  } else {
    p1Score = 0.0;
    p2Score = 1.0;
  }

  const newP1Elo = calculateNewElo(player1.elo, player2.elo, p1Score);
  const newP2Elo = calculateNewElo(player2.elo, player1.elo, p2Score);

  const updatePlayer = db.prepare(`
    UPDATE players SET
      elo = ?,
      wins = wins + ?,
      losses = losses + ?,
      draws = draws + ?
    WHERE id = ?
  `);

  if (isDraw) {
    updatePlayer.run(newP1Elo, 0, 0, 1, player1Id);
    updatePlayer.run(newP2Elo, 0, 0, 1, player2Id);
  } else if (winnerId === player1Id) {
    updatePlayer.run(newP1Elo, 1, 0, 0, player1Id);
    updatePlayer.run(newP2Elo, 0, 1, 0, player2Id);
  } else {
    updatePlayer.run(newP1Elo, 0, 1, 0, player1Id);
    updatePlayer.run(newP2Elo, 1, 0, 0, player2Id);
  }
}

function getLeaderboard(gameName, limit = 50) {
  let query = `
    SELECT id, name, game_name, elo, wins, losses, draws,
           CASE WHEN (wins + losses + draws) > 0
                THEN ROUND(wins * 100.0 / (wins + losses + draws), 1)
                ELSE 0 END as win_rate,
           created_at
    FROM players
  `;
  const params = [];
  if (gameName) {
    query += ' WHERE game_name = ?';
    params.push(gameName);
  }
  query += ' ORDER BY elo DESC LIMIT ?';
  params.push(limit);
  return db.prepare(query).all(...params);
}

// REST Endpoints

// POST /api/players — register player
app.post('/api/players', (req, res) => {
  const { name, game_name } = req.body;
  if (!name || !game_name) {
    return res.status(400).json({ error: 'name and game_name are required' });
  }
  try {
    const stmt = db.prepare('INSERT INTO players (name, game_name) VALUES (?, ?)');
    const result = stmt.run(name.trim(), game_name.trim());
    const player = db.prepare('SELECT * FROM players WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json(player);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/leaderboard
app.get('/api/leaderboard', (req, res) => {
  const { game, limit } = req.query;
  try {
    const leaderboard = getLeaderboard(game, parseInt(limit) || 50);
    res.json(leaderboard);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/match — record match
app.post('/api/match', (req, res) => {
  const { player1_id, player2_id, winner_id, player1_score, player2_score, game_name } = req.body;
  if (!player1_id || !player2_id || !game_name) {
    return res.status(400).json({ error: 'player1_id, player2_id, and game_name are required' });
  }
  try {
    const isDraw = !winner_id || winner_id === null;
    const stmt = db.prepare(`
      INSERT INTO matches (player1_id, player2_id, winner_id, player1_score, player2_score, game_name)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const result = stmt.run(
      player1_id,
      player2_id,
      winner_id || null,
      player1_score || 0,
      player2_score || 0,
      game_name
    );

    updateElos(player1_id, player2_id, winner_id, isDraw);

    const match = db.prepare('SELECT * FROM matches WHERE id = ?').get(result.lastInsertRowid);
    const leaderboard = getLeaderboard(game_name);
    io.to(`game:${game_name}`).emit('leaderboard:update', { leaderboard, match });

    res.status(201).json(match);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/player/:id/history
app.get('/api/player/:id/history', (req, res) => {
  const { id } = req.params;
  try {
    const player = db.prepare('SELECT * FROM players WHERE id = ?').get(id);
    if (!player) return res.status(404).json({ error: 'Player not found' });

    const matches = db.prepare(`
      SELECT m.*,
             p1.name as player1_name, p1.elo as player1_elo,
             p2.name as player2_name, p2.elo as player2_elo,
             CASE WHEN m.winner_id = p1.id THEN p1.name
                  WHEN m.winner_id = p2.id THEN p2.name
                  ELSE 'Draw' END as winner_name
      FROM matches m
      JOIN players p1 ON m.player1_id = p1.id
      JOIN players p2 ON m.player2_id = p2.id
      WHERE m.player1_id = ? OR m.player2_id = ?
      ORDER BY m.played_at DESC
      LIMIT 50
    `).all(id, id);

    res.json({ player, matches });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/games — list distinct game names
app.get('/api/games', (req, res) => {
  try {
    const games = db.prepare('SELECT DISTINCT game_name FROM players ORDER BY game_name').all();
    res.json(games.map(g => g.game_name));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/players — list all players (optional game filter)
app.get('/api/players', (req, res) => {
  const { game } = req.query;
  try {
    let query = 'SELECT * FROM players';
    const params = [];
    if (game) {
      query += ' WHERE game_name = ?';
      params.push(game);
    }
    query += ' ORDER BY name ASC';
    const players = db.prepare(query).all(...params);
    res.json(players);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Socket.io events
io.on('connection', (socket) => {
  console.log(`Client connected: ${socket.id}`);

  // Subscribe to leaderboard room
  socket.on('leaderboard:subscribe', (game_name) => {
    const room = `game:${game_name}`;
    socket.join(room);
    const leaderboard = getLeaderboard(game_name);
    socket.emit('leaderboard:data', { game_name, leaderboard });
    console.log(`Socket ${socket.id} subscribed to ${room}`);
  });

  // Unsubscribe
  socket.on('leaderboard:unsubscribe', (game_name) => {
    socket.leave(`game:${game_name}`);
  });

  // Submit match via socket
  socket.on('match:submitted', (data) => {
    const { player1_id, player2_id, winner_id, player1_score, player2_score, game_name } = data;
    if (!player1_id || !player2_id || !game_name) return;

    try {
      const isDraw = !winner_id || winner_id === null;
      const stmt = db.prepare(`
        INSERT INTO matches (player1_id, player2_id, winner_id, player1_score, player2_score, game_name)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      const result = stmt.run(
        player1_id,
        player2_id,
        winner_id || null,
        player1_score || 0,
        player2_score || 0,
        game_name
      );

      updateElos(player1_id, player2_id, winner_id, isDraw);

      const match = db.prepare('SELECT * FROM matches WHERE id = ?').get(result.lastInsertRowid);
      const leaderboard = getLeaderboard(game_name);

      io.to(`game:${game_name}`).emit('leaderboard:update', { leaderboard, match });
      socket.emit('match:confirmed', { success: true, match });
    } catch (err) {
      socket.emit('match:error', { error: err.message });
    }
  });

  socket.on('disconnect', () => {
    console.log(`Client disconnected: ${socket.id}`);
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`Leaderboard server running on http://localhost:${PORT}`);
});
