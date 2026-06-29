import React, { useState, useEffect, useCallback, useRef } from 'react';
import { io } from 'socket.io-client';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts';

// ── Helpers ──────────────────────────────────────────────────────────────────

const avatarClass = (name) => `avatar-${(name?.charCodeAt(0) || 0) % 8}`;
const initials = (name) => name ? name.slice(0, 2).toUpperCase() : '??';

const formatDate = (dt) => {
  if (!dt) return '';
  return new Date(dt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

// ── Socket singleton ──────────────────────────────────────────────────────────

let socket = null;
function getSocket() {
  if (!socket) {
    socket = io('/', {
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      transports: ['websocket', 'polling'],
    });
  }
  return socket;
}

// ── Toast ─────────────────────────────────────────────────────────────────────

function Toast({ toasts, removeToast }) {
  return (
    <div className="toast-container">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.type}`} onClick={() => removeToast(t.id)}>
          <span>{t.type === 'success' ? '✅' : '❌'}</span>
          <span>{t.message}</span>
        </div>
      ))}
    </div>
  );
}

function useToast() {
  const [toasts, setToasts] = useState([]);
  const addToast = useCallback((message, type = 'success') => {
    const id = Date.now();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3500);
  }, []);
  const removeToast = useCallback((id) => setToasts((prev) => prev.filter((t) => t.id !== id)), []);
  return { toasts, addToast, removeToast };
}

// ── Leaderboard Table ─────────────────────────────────────────────────────────

function LeaderboardTable({ players, changedIds = new Set() }) {
  if (!players || players.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon">🏆</div>
        <div className="empty-state-text">No players yet</div>
        <div className="empty-state-sub">Register players and submit matches to see the leaderboard</div>
      </div>
    );
  }

  return (
    <div className="leaderboard-table-wrap">
      <table className="leaderboard-table">
        <thead>
          <tr>
            <th>Rank</th>
            <th>Player</th>
            <th>Game</th>
            <th>ELO</th>
            <th>W / L / D</th>
            <th>Win Rate</th>
          </tr>
        </thead>
        <tbody>
          {players.map((p, idx) => {
            const rank = idx + 1;
            const rankClass =
              rank === 1 ? 'rank-1' : rank === 2 ? 'rank-2' : rank === 3 ? 'rank-3' : 'rank-other';
            const winRate = (p.wins + p.losses + p.draws) > 0
              ? ((p.wins / (p.wins + p.losses + p.draws)) * 100).toFixed(1)
              : 0;

            return (
              <tr key={p.id} className={changedIds.has(p.id) ? 'rank-changed' : ''}>
                <td>
                  <span className={`rank-badge ${rankClass}`}>{rank}</span>
                </td>
                <td>
                  <div className="player-name-cell">
                    <div className={`player-avatar ${avatarClass(p.name)}`}>{initials(p.name)}</div>
                    <span style={{ fontWeight: 600 }}>{p.name}</span>
                  </div>
                </td>
                <td>
                  <span className="match-game-tag">{p.game_name}</span>
                </td>
                <td>
                  <div className="elo-cell">
                    {p.elo}
                  </div>
                </td>
                <td>
                  <div className="wld-cell">
                    <span className="wld-w">{p.wins}W</span>
                    <span style={{ color: 'var(--text-muted)' }}>/</span>
                    <span className="wld-l">{p.losses}L</span>
                    <span style={{ color: 'var(--text-muted)' }}>/</span>
                    <span className="wld-d">{p.draws}D</span>
                  </div>
                </td>
                <td>
                  <div className="win-rate-bar">
                    <div className="bar-track">
                      <div className="bar-fill" style={{ width: `${winRate}%` }} />
                    </div>
                    <span className="win-rate-pct">{winRate}%</span>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ── Leaderboard View ──────────────────────────────────────────────────────────

function LeaderboardView({ games, connected }) {
  const [selectedGame, setSelectedGame] = useState('');
  const [players, setPlayers] = useState([]);
  const [changedIds, setChangedIds] = useState(new Set());
  const [loading, setLoading] = useState(false);
  const prevRoomsRef = useRef(new Set());

  const fetchLeaderboard = useCallback(async (game) => {
    setLoading(true);
    try {
      const url = `/api/leaderboard${game ? `?game=${encodeURIComponent(game)}&limit=50` : '?limit=50'}`;
      const res = await fetch(url);
      const data = await res.json();
      setPlayers(data);
    } catch (_) {}
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchLeaderboard(selectedGame);
  }, [selectedGame, fetchLeaderboard]);

  useEffect(() => {
    const s = getSocket();

    const handleUpdate = ({ leaderboard, match }) => {
      if (!selectedGame || match?.game_name === selectedGame || !selectedGame) {
        const ids = new Set(leaderboard.map((p) => p.id));
        setChangedIds(ids);
        setPlayers(leaderboard);
        setTimeout(() => setChangedIds(new Set()), 1200);
      }
    };

    const handleData = ({ leaderboard }) => {
      setPlayers(leaderboard);
    };

    s.on('leaderboard:update', handleUpdate);
    s.on('leaderboard:data', handleData);

    if (selectedGame) {
      s.emit('leaderboard:subscribe', selectedGame);
    }

    return () => {
      s.off('leaderboard:update', handleUpdate);
      s.off('leaderboard:data', handleData);
    };
  }, [selectedGame]);

  return (
    <div className="card">
      <div className="leaderboard-header">
        <div className="card-title">🏆 Live Leaderboard</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span className="live-badge">
            <span className="live-dot" />
            {connected ? 'Live' : 'Offline'}
          </span>
          <div className="game-filter">
            <label>Game:</label>
            <select
              className="select-input"
              value={selectedGame}
              onChange={(e) => setSelectedGame(e.target.value)}
            >
              <option value="">All Games</option>
              {games.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>
          <button className="btn btn-secondary" onClick={() => fetchLeaderboard(selectedGame)}>
            ↻ Refresh
          </button>
        </div>
      </div>
      {loading ? (
        <div className="empty-state"><div className="spinner" /></div>
      ) : (
        <LeaderboardTable players={players} changedIds={changedIds} />
      )}
    </div>
  );
}

// ── Submit Match View ─────────────────────────────────────────────────────────

function SubmitMatchView({ games, addToast }) {
  const [allPlayers, setAllPlayers] = useState([]);
  const [form, setForm] = useState({
    player1_id: '',
    player2_id: '',
    winner_id: '',
    player1_score: '',
    player2_score: '',
    game_name: '',
  });
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(false);

  const fetchPlayers = useCallback(async (game) => {
    try {
      const url = `/api/players${game ? `?game=${encodeURIComponent(game)}` : ''}`;
      const res = await fetch(url);
      const data = await res.json();
      setAllPlayers(data);
    } catch (_) {}
  }, []);

  useEffect(() => {
    fetchPlayers(form.game_name);
  }, [form.game_name, fetchPlayers]);

  const set = (k, v) => setForm((prev) => ({ ...prev, [k]: v }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.player1_id || !form.player2_id || !form.game_name) {
      setStatus({ type: 'error', msg: 'Player 1, Player 2, and Game are required.' });
      return;
    }
    if (form.player1_id === form.player2_id) {
      setStatus({ type: 'error', msg: 'Players must be different.' });
      return;
    }
    setLoading(true);
    setStatus(null);
    try {
      const body = {
        player1_id: parseInt(form.player1_id),
        player2_id: parseInt(form.player2_id),
        winner_id: form.winner_id ? parseInt(form.winner_id) : null,
        player1_score: parseFloat(form.player1_score) || 0,
        player2_score: parseFloat(form.player2_score) || 0,
        game_name: form.game_name,
      };
      const res = await fetch('/api/match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error('Failed to submit match');
      setStatus({ type: 'success', msg: 'Match recorded! Leaderboard updated.' });
      addToast('Match recorded successfully!', 'success');
      setForm((prev) => ({ ...prev, player1_id: '', player2_id: '', winner_id: '', player1_score: '', player2_score: '' }));
    } catch (err) {
      setStatus({ type: 'error', msg: err.message });
      addToast('Failed to submit match.', 'error');
    }
    setLoading(false);
  };

  const p1 = allPlayers.find((p) => p.id === parseInt(form.player1_id));
  const p2 = allPlayers.find((p) => p.id === parseInt(form.player2_id));

  return (
    <div className="card">
      <div className="card-title">⚔️ Submit Match</div>
      <form onSubmit={handleSubmit}>
        <div className="match-form">
          <div className="form-group">
            <label className="form-label">Game</label>
            <select className="form-input select-input" value={form.game_name} onChange={(e) => set('game_name', e.target.value)}>
              <option value="">Select Game…</option>
              {games.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
          <div className="form-group" />

          <div className="form-group">
            <label className="form-label">Player 1</label>
            <select className="form-input select-input" value={form.player1_id} onChange={(e) => set('player1_id', e.target.value)} disabled={!form.game_name}>
              <option value="">Select Player 1…</option>
              {allPlayers.filter((p) => p.id !== parseInt(form.player2_id)).map((p) => (
                <option key={p.id} value={p.id}>{p.name} (ELO: {p.elo})</option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">Player 2</label>
            <select className="form-input select-input" value={form.player2_id} onChange={(e) => set('player2_id', e.target.value)} disabled={!form.game_name}>
              <option value="">Select Player 2…</option>
              {allPlayers.filter((p) => p.id !== parseInt(form.player1_id)).map((p) => (
                <option key={p.id} value={p.id}>{p.name} (ELO: {p.elo})</option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">Player 1 Score</label>
            <input
              className="form-input"
              type="number"
              min="0"
              placeholder="0"
              value={form.player1_score}
              onChange={(e) => set('player1_score', e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Player 2 Score</label>
            <input
              className="form-input"
              type="number"
              min="0"
              placeholder="0"
              value={form.player2_score}
              onChange={(e) => set('player2_score', e.target.value)}
            />
          </div>

          <div className="form-group full-width">
            <label className="form-label">Winner</label>
            <div className="winner-options">
              {p1 && (
                <button
                  type="button"
                  className={`winner-option ${form.winner_id === String(p1.id) ? 'selected' : ''}`}
                  onClick={() => set('winner_id', String(p1.id))}
                >
                  🥇 {p1.name}
                </button>
              )}
              {p2 && (
                <button
                  type="button"
                  className={`winner-option ${form.winner_id === String(p2.id) ? 'selected' : ''}`}
                  onClick={() => set('winner_id', String(p2.id))}
                >
                  🥇 {p2.name}
                </button>
              )}
              {(p1 || p2) && (
                <button
                  type="button"
                  className={`winner-option ${form.winner_id === 'draw' ? 'selected' : ''}`}
                  onClick={() => set('winner_id', 'draw')}
                >
                  🤝 Draw
                </button>
              )}
            </div>
          </div>

          <div className="form-group full-width">
            <button className="btn btn-primary" type="submit" disabled={loading} style={{ width: '100%', justifyContent: 'center', padding: '14px' }}>
              {loading ? <><span className="spinner" style={{ width: 16, height: 16 }} /> Processing…</> : '⚔️ Submit Match Result'}
            </button>
          </div>
        </div>
        {status && (
          <div className={`alert ${status.type === 'success' ? 'alert-success' : 'alert-error'}`}>
            {status.msg}
          </div>
        )}
      </form>
    </div>
  );
}

// ── Player Profile View ───────────────────────────────────────────────────────

function PlayerProfileView() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [selected, setSelected] = useState(null);
  const [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(false);

  const search = async () => {
    if (!query.trim()) return;
    try {
      const res = await fetch('/api/players');
      const all = await res.json();
      setResults(all.filter((p) => p.name.toLowerCase().includes(query.toLowerCase())));
    } catch (_) {}
  };

  const loadProfile = async (player) => {
    setSelected(player);
    setLoading(true);
    try {
      const res = await fetch(`/api/player/${player.id}/history`);
      const data = await res.json();
      setHistory(data);
    } catch (_) {}
    setLoading(false);
  };

  // Build ELO history from matches (approx, from match list)
  const buildEloHistory = (matches, playerId) => {
    if (!matches || matches.length === 0) return [];
    const sorted = [...matches].reverse();
    let elo = 1200;
    return sorted.map((m, i) => {
      const isWinner = m.winner_id === playerId;
      const isDraw = !m.winner_id;
      if (isWinner) elo += 16;
      else if (!isDraw) elo -= 16;
      return { match: i + 1, elo, date: m.played_at };
    });
  };

  const getResultForPlayer = (match, playerId) => {
    if (!match.winner_id) return 'draw';
    return match.winner_id === playerId ? 'win' : 'loss';
  };

  return (
    <div className="card">
      <div className="card-title">👤 Player Profile</div>
      <div className="search-row">
        <input
          className="form-input"
          placeholder="Search player name…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && search()}
        />
        <button className="btn btn-primary" onClick={search}>Search</button>
      </div>

      {results.length > 0 && !selected && (
        <div className="match-history-list" style={{ marginBottom: 20 }}>
          {results.map((p) => (
            <div key={p.id} className="match-item" style={{ cursor: 'pointer' }} onClick={() => loadProfile(p)}>
              <div className={`player-avatar ${avatarClass(p.name)}`}>{initials(p.name)}</div>
              <div className="match-players">{p.name}</div>
              <span className="match-game-tag">{p.game_name}</span>
              <div style={{ color: 'var(--accent-light)', fontWeight: 700 }}>ELO {p.elo}</div>
            </div>
          ))}
        </div>
      )}

      {selected && !loading && history && (
        <>
          <div className="profile-header">
            <div className={`profile-avatar-lg ${avatarClass(selected.name)}`}>{initials(selected.name)}</div>
            <div className="profile-meta">
              <h2>{selected.name}</h2>
              <span className="game-tag">{selected.game_name}</span>
            </div>
            <button className="btn btn-secondary" style={{ marginLeft: 'auto' }} onClick={() => { setSelected(null); setHistory(null); setResults([]); }}>
              ← Back
            </button>
          </div>

          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-value" style={{ color: 'var(--accent-light)' }}>{selected.elo}</div>
              <div className="stat-label">ELO Rating</div>
            </div>
            <div className="stat-card">
              <div className="stat-value" style={{ color: 'var(--green)' }}>{selected.wins}</div>
              <div className="stat-label">Wins</div>
            </div>
            <div className="stat-card">
              <div className="stat-value" style={{ color: 'var(--red)' }}>{selected.losses}</div>
              <div className="stat-label">Losses</div>
            </div>
            <div className="stat-card">
              <div className="stat-value" style={{ color: 'var(--yellow)' }}>{selected.draws}</div>
              <div className="stat-label">Draws</div>
            </div>
            <div className="stat-card">
              <div className="stat-value">
                {(selected.wins + selected.losses + selected.draws) > 0
                  ? `${((selected.wins / (selected.wins + selected.losses + selected.draws)) * 100).toFixed(1)}%`
                  : 'N/A'}
              </div>
              <div className="stat-label">Win Rate</div>
            </div>
          </div>

          {history.matches.length > 0 && (
            <div className="chart-container">
              <div className="chart-title">ELO Progression</div>
              <ResponsiveContainer width="100%" height={200}>
                <LineChart data={buildEloHistory(history.matches, selected.id)}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#30363d" />
                  <XAxis dataKey="match" stroke="#8b949e" tick={{ fontSize: 11 }} label={{ value: 'Match #', position: 'insideBottom', offset: -2, fill: '#8b949e', fontSize: 11 }} />
                  <YAxis stroke="#8b949e" tick={{ fontSize: 11 }} domain={['auto', 'auto']} />
                  <Tooltip
                    contentStyle={{ background: '#1c2128', border: '1px solid #30363d', borderRadius: 8, fontSize: 13 }}
                    labelFormatter={(v) => `Match ${v}`}
                    formatter={(v) => [`ELO ${v}`, '']}
                  />
                  <Line type="monotone" dataKey="elo" stroke="#9333ea" strokeWidth={2} dot={{ fill: '#9333ea', r: 3 }} activeDot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}

          <div style={{ marginBottom: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>Recent Matches</div>
          <div className="match-history-list">
            {history.matches.length === 0 && (
              <div className="empty-state" style={{ padding: 24 }}>
                <div className="empty-state-text">No matches yet</div>
              </div>
            )}
            {history.matches.map((m) => {
              const result = getResultForPlayer(m, selected.id);
              const opponent = m.player1_id === selected.id ? m.player2_name : m.player1_name;
              return (
                <div key={m.id} className="match-item">
                  <span className={`match-result result-${result}`}>{result.toUpperCase()}</span>
                  <div className="match-players">vs <strong>{opponent}</strong></div>
                  <span className="match-game-tag">{m.game_name}</span>
                  <div className="match-date">{formatDate(m.played_at)}</div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {loading && <div className="empty-state"><div className="spinner" /></div>}
    </div>
  );
}

// ── Register View ─────────────────────────────────────────────────────────────

function RegisterView({ onGameAdded, addToast }) {
  const [form, setForm] = useState({ name: '', game_name: '' });
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.game_name.trim()) {
      setStatus({ type: 'error', msg: 'Both fields are required.' });
      return;
    }
    setLoading(true);
    setStatus(null);
    try {
      const res = await fetch('/api/players', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: form.name.trim(), game_name: form.game_name.trim() }),
      });
      if (!res.ok) throw new Error('Failed to register player');
      const player = await res.json();
      setStatus({ type: 'success', msg: `Player "${player.name}" registered with ELO ${player.elo}!` });
      addToast(`${player.name} registered!`, 'success');
      setForm({ name: '', game_name: '' });
      onGameAdded();
    } catch (err) {
      setStatus({ type: 'error', msg: err.message });
      addToast('Registration failed.', 'error');
    }
    setLoading(false);
  };

  return (
    <div className="card">
      <div className="card-title">🎮 Register Player</div>
      <form className="register-form" onSubmit={handleSubmit}>
        <div className="form-group">
          <label className="form-label">Player Name</label>
          <input
            className="form-input"
            type="text"
            placeholder="Enter player name…"
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
          />
        </div>
        <div className="form-group">
          <label className="form-label">Game</label>
          <input
            className="form-input"
            type="text"
            placeholder="e.g. Chess, Valorant, Street Fighter…"
            value={form.game_name}
            onChange={(e) => setForm((p) => ({ ...p, game_name: e.target.value }))}
          />
        </div>
        <button className="btn btn-primary" type="submit" disabled={loading} style={{ padding: '14px', justifyContent: 'center' }}>
          {loading ? <><span className="spinner" style={{ width: 16, height: 16 }} /> Registering…</> : '🎮 Register Player'}
        </button>
        {status && (
          <div className={`alert ${status.type === 'success' ? 'alert-success' : 'alert-error'}`}>
            {status.msg}
          </div>
        )}
      </form>
    </div>
  );
}

// ── Widget Mode ───────────────────────────────────────────────────────────────

function WidgetMode() {
  const [players, setPlayers] = useState([]);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    fetch('/api/leaderboard?limit=10').then((r) => r.json()).then(setPlayers).catch(() => {});
  }, []);

  useEffect(() => {
    const s = getSocket();
    s.on('connect', () => setConnected(true));
    s.on('disconnect', () => setConnected(false));
    s.on('leaderboard:update', ({ leaderboard }) => setPlayers(leaderboard.slice(0, 10)));
    setConnected(s.connected);
    return () => { s.off('leaderboard:update'); };
  }, []);

  return (
    <div className="widget-container" style={{ maxWidth: 480, margin: '20px auto' }}>
      <div className="widget-header">
        <span className="widget-title">🏆 Top 10 Leaderboard</span>
        <span className="live-badge" style={{ fontSize: 10 }}>
          <span className="live-dot" />
          {connected ? 'LIVE' : 'OFFLINE'}
        </span>
      </div>
      <table className="widget-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Player</th>
            <th>Game</th>
            <th>ELO</th>
            <th>W/L</th>
          </tr>
        </thead>
        <tbody>
          {players.map((p, i) => (
            <tr key={p.id}>
              <td style={{ fontWeight: 700, color: i === 0 ? '#ffd700' : i === 1 ? '#c0c0c0' : i === 2 ? '#cd7f32' : 'var(--text-secondary)' }}>
                {i + 1}
              </td>
              <td style={{ fontWeight: 600 }}>{p.name}</td>
              <td><span className="match-game-tag">{p.game_name}</span></td>
              <td style={{ color: 'var(--accent-light)', fontWeight: 700 }}>{p.elo}</td>
              <td style={{ color: 'var(--text-secondary)', fontSize: 12 }}>{p.wins}/{p.losses}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── App Root ──────────────────────────────────────────────────────────────────

const VIEWS = [
  { id: 'leaderboard', label: '🏆 Leaderboard' },
  { id: 'submit', label: '⚔️ Submit Match' },
  { id: 'profile', label: '👤 Player Profile' },
  { id: 'register', label: '🎮 Register' },
];

export default function App() {
  // Widget mode
  const isWidget = new URLSearchParams(window.location.search).get('widget') === 'true';
  if (isWidget) return <WidgetMode />;

  const [view, setView] = useState('leaderboard');
  const [connected, setConnected] = useState(false);
  const [games, setGames] = useState([]);
  const { toasts, addToast, removeToast } = useToast();

  const fetchGames = useCallback(async () => {
    try {
      const res = await fetch('/api/games');
      const data = await res.json();
      setGames(data);
    } catch (_) {}
  }, []);

  useEffect(() => {
    fetchGames();
    const s = getSocket();
    s.on('connect', () => setConnected(true));
    s.on('disconnect', () => setConnected(false));
    s.on('leaderboard:update', () => fetchGames());
    setConnected(s.connected);
    return () => { s.off('leaderboard:update'); };
  }, [fetchGames]);

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="header-inner">
          <div className="app-logo">
            <span className="app-logo-icon">🏆</span>
            <span className="app-logo-text">Multiplayer Leaderboard</span>
          </div>
          <nav className="nav-tabs">
            {VIEWS.map((v) => (
              <button
                key={v.id}
                className={`nav-tab ${view === v.id ? 'active' : ''}`}
                onClick={() => setView(v.id)}
              >
                {v.label}
              </button>
            ))}
          </nav>
          <span
            className="status-dot"
            style={{ marginLeft: 8 }}
            title={connected ? 'Connected' : 'Disconnected'}
            {...{ className: `status-dot ${connected ? 'connected' : 'disconnected'}` }}
          />
        </div>
      </header>

      <main className="main-content">
        {view === 'leaderboard' && <LeaderboardView games={games} connected={connected} />}
        {view === 'submit' && <SubmitMatchView games={games} addToast={addToast} />}
        {view === 'profile' && <PlayerProfileView />}
        {view === 'register' && <RegisterView onGameAdded={fetchGames} addToast={addToast} />}
      </main>

      <Toast toasts={toasts} removeToast={removeToast} />
    </div>
  );
}
