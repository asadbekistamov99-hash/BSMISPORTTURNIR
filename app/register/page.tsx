'use client';
import { FormEvent, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, UserPlus } from 'lucide-react';
type Tournament = { id: string; name: string; sport: { nameUz: string } };
export default function RegisterPage() {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [form, setForm] = useState({
    tournamentId: '',
    firstName: '',
    lastName: '',
    faculty: '',
    course: '',
    consent: false,
  });
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/tournaments')
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => setTournaments(Array.isArray(data) ? data : []))
      .catch(() => setError('Turnirlar yuklanmadi. Keyinroq urinib ko‘ring.'));
    fetch('/api/profile')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.profile) {
          setForm((f) => ({
            ...f,
            firstName: f.firstName || data.profile.firstName || '',
            lastName: f.lastName || data.profile.lastName || '',
            faculty: f.faculty || data.profile.faculty || '',
            course: f.course || (data.profile.course ? String(data.profile.course) : ''),
          }));
        }
      })
      .catch(() => {});
  }, []);

  function update(k: string, v: string | boolean) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setStatus('');
    setError('');
    if (!form.tournamentId) return setError('Iltimos, avval turnirni tanlang.');
    if (!form.firstName.trim() || !form.lastName.trim()) return setError('Ism va familiyani kiriting.');
    if (!form.consent) return setError('Shaxsiy ma’lumotlarni qayta ishlashga rozilik bering.');
    const r = await fetch('/api/registrations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ ...form, course: form.course ? Number(form.course) : undefined }),
    });
    const data = await r.json();
    if (!r.ok) {
      setError(data.error || 'Ro‘yxatdan o‘tishda xatolik');
      return;
    }
    setStatus(`Ariza qabul qilindi: ${data.id}`);
    setForm((f) => ({ ...f, tournamentId: '', consent: false }));
  }

  return (
    <main className="login-page register-page">
      <form className="modal register-form" onSubmit={submit} noValidate>
        <a className="back-link" href="/">
          <ArrowLeft size={15} /> Bosh sahifa
        </a>
        <UserPlus size={32} className="gold-text" />
        <h1>
          Turnirga <em>ro‘yxatdan o‘tish</em>
        </h1>
        <p className="muted">Ma’lumotlaringizni kiriting. Admin tasdiqlaganidan keyin qur’aga qo‘shilasiz.</p>
        <select value={form.tournamentId} onChange={(e) => update('tournamentId', e.target.value)}>
          <option value="">{tournaments.length ? 'Turnirni tanlang' : 'Ochiq turnirlar topilmadi'}</option>
          {tournaments.map((t) => (
            <option value={t.id} key={t.id}>
              {t.name} — {t.sport.nameUz}
            </option>
          ))}
        </select>
        {!tournaments.length && <p className="form-hint">Hozircha ro‘yxatdan o‘tish uchun ochiq turnir yo‘q.</p>}
        <div className="form-row">
          <input value={form.firstName} onChange={(e) => update('firstName', e.target.value)} placeholder="Ism" />
          <input value={form.lastName} onChange={(e) => update('lastName', e.target.value)} placeholder="Familiya" />
        </div>
        <div className="form-row">
          <input value={form.faculty} onChange={(e) => update('faculty', e.target.value)} placeholder="Fakultet" />
          <input
            value={form.course}
            onChange={(e) => update('course', e.target.value)}
            type="number"
            min="1"
            max="7"
            placeholder="Kurs"
          />
        </div>
        <label className="consent">
          <input type="checkbox" checked={form.consent} onChange={(e) => update('consent', e.target.checked)} /> Shaxsiy
          ma’lumotlarimni musobaqa uchun qayta ishlashga roziman.
        </label>
        {error && <p className="login-error">{error}</p>}
        {status && (
          <p className="success-message">
            <CheckCircle2 size={15} /> {status}
          </p>
        )}
        <button className="btn gold" type="submit" disabled={!tournaments.length}>
          Ariza yuborish
        </button>
      </form>
    </main>
  );
}
