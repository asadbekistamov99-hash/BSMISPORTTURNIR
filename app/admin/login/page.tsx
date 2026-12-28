'use client';

import { FormEvent, useEffect, useState } from 'react';
import { ArrowLeft, KeyRound, Shield } from 'lucide-react';

export default function AdminLoginPage() {
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [setupRequired, setSetupRequired] = useState(false);
  const [checking, setChecking] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/auth/login')
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw new Error(data?.error);
        return data;
      })
      .then((data) => {
        if (data?.authenticated) {
          window.location.assign('/admin');
          return;
        }
        setSetupRequired(Boolean(data?.setupRequired));
      })
      .catch((err) => setError(err?.message || 'Server bilan aloqa o‘rnatilmadi'))
      .finally(() => setChecking(false));
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!login.trim() || !password) {
      setError('Login va parolni kiriting');
      return;
    }
    if (setupRequired && password !== confirmPassword) {
      setError('Parollar bir xil emas');
      return;
    }
    setSubmitting(true);
    try {
      const endpoint = setupRequired ? '/api/auth/setup' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ login, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data?.setupRequired) {
          setSetupRequired(true);
        }
        setError(data?.error || 'Kirishda xatolik yuz berdi');
        setSubmitting(false);
        return;
      }
      window.location.assign(data?.redirect || '/admin');
    } catch {
      setError('Server bilan aloqa o‘rnatilmadi');
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <form className="modal login" onSubmit={onSubmit} noValidate>
        <a className="back-link" href="/">
          <ArrowLeft size={15} /> Bosh sahifa
        </a>
        {setupRequired ? (
          <KeyRound size={30} className="gold-text" />
        ) : (
          <Shield size={30} className="gold-text" />
        )}
        <h1>
          {setupRequired ? (
            <>
              Admin <em>sozlash</em>
            </>
          ) : (
            <>
              Admin <em>kirishi</em>
            </>
          )}
        </h1>
        <p className="muted">
          {checking
            ? 'Tekshirilmoqda...'
            : setupRequired
              ? 'Birinchi marta kirish: Bosh admin uchun login va parol yarating.'
              : 'Bosh admin, yordamchi admin, hakam, hisobotchi va koordinatorlar uchun himoyalangan kirish.'}
        </p>

        <input
          aria-label="Login"
          value={login}
          onChange={(e) => setLogin(e.target.value)}
          placeholder="Admin yoki xodim logini"
          autoComplete="username"
          disabled={checking || submitting}
        />
        <input
          type="password"
          aria-label="Parol"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={setupRequired ? 'Parol (kamida 10 belgi)' : 'Parol'}
          autoComplete={setupRequired ? 'new-password' : 'current-password'}
          disabled={checking || submitting}
        />
        {setupRequired && (
          <input
            type="password"
            aria-label="Parolni tasdiqlang"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Parolni tasdiqlang"
            autoComplete="new-password"
            disabled={checking || submitting}
          />
        )}

        {error && <p className="login-error" role="alert">{error}</p>}

        <button className="btn gold" type="submit" disabled={checking || submitting}>
          {submitting
            ? 'Yuklanmoqda...'
            : setupRequired
              ? 'Admin yaratish va kirish'
              : 'Boshqaruv paneliga kirish'}
        </button>
      </form>
    </main>
  );
}
