import { useEffect, useState } from 'react';
import { api } from '../api.js';

export default function Leaderboard({ nickname, setNickname, refreshKey }) {
  const [users, setUsers] = useState([]);
  const [draft, setDraft] = useState(nickname);
  useEffect(() => { api.leaderboard().then((d) => setUsers(d.users)).catch(() => {}); }, [refreshKey]);
  const medal = ['🥇', '🥈', '🥉'];

  return (
    <div className="page narrow">
      <h1>Top Mitras</h1>
      <p className="lede">Every report helps someone save time and money. Earn <b>5 points</b> per price, <b>3</b> per CNG queue or pump-status update, and <b>2</b> per quality report.</p>
      <form className="nick-form" onSubmit={(e) => { e.preventDefault(); setNickname(draft.trim()); }}>
        <input placeholder="Your nickname" value={draft} maxLength={32} onChange={(e) => setDraft(e.target.value)} />
        <button className="btn primary" disabled={!draft.trim() || draft.trim() === nickname}>{nickname ? 'Change' : 'Save'}</button>
      </form>
      <ol className="leaders">
        {users.map((u, i) => (
          <li key={u.name} className={u.name === nickname ? 'me' : ''}>
            <span className="rank">{medal[i] || i + 1}</span>
            <span className="who">{u.name}{u.name === nickname && ' (you)'}</span>
            <span className="pts">{u.points} pts</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
