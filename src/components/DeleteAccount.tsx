'use client';

import { useState } from 'react';

/** "Delete my account": asks for the password, then deletes the account and everything in it */
export default function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go = async () => {
    setError('');
    if (!password) return setError('Enter your password to confirm.');
    if (!window.confirm('Delete your account, your trips and everything in them for good? This can’t be undone.')) return;
    setBusy(true);
    try {
      const r = await fetch('/api/account/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Couldn’t delete the account.');
      try { localStorage.removeItem('user'); } catch {}
      window.location.href = '/?deleted=1';
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t delete the account.');
      setBusy(false);
    }
  };
  return (
    <section className="border-t border-[#E2DDD5] pt-4">
      <h2 className="font-mono font-normal text-[11px] tracking-[0.14em] text-[#5B6A73] mb-1">YOUR ACCOUNT</h2>
      {!open ? (
        <button onClick={() => setOpen(true)} className="font-mono text-[11px] tracking-[0.1em] text-[#9B2C2C] underline">DELETE MY ACCOUNT</button>
      ) : (
        <div className="flex flex-col gap-2 mt-2">
          <p className="text-sm text-[#4A5A66]">This deletes your account and every trip, plan and comment in it, here and in the app. It can’t be undone.</p>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" autoComplete="current-password" className="border border-[#E2DDD5] bg-white px-3 py-2" />
          {error && <p className="text-sm text-[#9B2C2C]">{error}</p>}
          <div className="flex gap-3 items-center">
            <button onClick={go} disabled={busy} className="px-4 py-2 bg-[#9B2C2C] text-white font-mono text-[11px] tracking-[0.1em] disabled:opacity-50">{busy ? 'DELETING…' : 'DELETE FOR GOOD'}</button>
            <button onClick={() => { setOpen(false); setPassword(''); setError(''); }} className="font-mono text-[11px] tracking-[0.1em] text-[#5B6A73] underline">CANCEL</button>
          </div>
        </div>
      )}
    </section>
  );
}
