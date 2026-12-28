'use client';

import { FormEvent, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, LogOut, UserPlus } from 'lucide-react';
import { useFirebaseAuth } from '@/components/FirebaseAuthProvider';
import GoogleSignInButton from '@/components/GoogleSignInButton';

type Tournament = { id: string; name: string; status: string; sport: { nameUz: string } };

export default function RegisterPage() {
  const {
    firebaseUser,
    firestoreProfile,
    authBusy,
    authError,
    signInWithGoogleAccount,
    signOutGoogleAccount,
    syncProfileToFirestore,
  } = useFirebaseAuth();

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
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch('/api/tournaments')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('load failed'))))
      .then((data) =>
        setTournaments(
          Array.isArray(data) ? data.filter((t: Tournament) => t.status === 'REGISTRATION_OPEN') : [],
        ),
      )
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

  useEffect(() => {
    if (!firestoreProfile && !firebaseUser) return;
    const displayParts = (firebaseUser?.displayName || '').trim().split(/\s+/);
    setForm((f) => ({
      ...f,
      firstName: f.firstName || firestoreProfile?.firstName || displayParts[0] || '',
      lastName: f.lastName || firestoreProfile?.lastName || displayParts.slice(1).join(' ') || '',
      faculty: f.faculty || firestoreProfile?.faculty || '',
      course: f.course || (firestoreProfile?.course ? String(firestoreProfile.course) : ''),
    }));
  }, [firebaseUser, firestoreProfile]);

  function update(k: string, v: string | boolean) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function handleGoogleFill() {
    setError('');
    const result = await signInWithGoogleAccount();
    if (result?.profile) {
      setForm((f) => ({
        ...f,
        firstName: result.profile?.firstName || f.firstName,
        lastName: result.profile?.lastName || f.lastName,
        faculty: result.profile?.faculty || f.faculty,
        course: result.profile?.course ? String(result.profile.course) : f.course,
      }));
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setStatus('');
    setError('');
    if (!form.tournamentId) return setError('Iltimos, avval turnirni tanlang.');
    if (!form.firstName.trim() || !form.lastName.trim()) return setError('Ism va familiyani kiriting.');
    if (!form.consent) return setError('Shaxsiy ma’lumotlarni qayta ishlashga rozilik bering.');
    const courseNum = form.course ? Number(form.course) : undefined;
    setBusy(true);
    try {
      const r = await fetch('/api/registrations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ ...form, course: courseNum }),
      });
      const data = await r.json();
      if (!r.ok) {
        setError(data.error || 'Ro‘yxatdan o‘tishda xatolik');
        return;
      }
      setStatus(`Ariza qabul qilindi: ${data.id}`);
      setForm((f) => ({ ...f, tournamentId: '', consent: false }));
      if (firebaseUser) {
        await syncProfileToFirestore({
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          faculty: form.faculty.trim(),
          course: courseNum ?? null,
        }).catch(() => {}); // The registration is already saved.
      }
    } catch {
      setError('Server bilan aloqa o‘rnatilmadi. Internetni tekshirib, qayta urinib ko‘ring.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-page register-page">
      <form className="modal register-form" onSubmit={submit} noValidate>
        <div className="register-top-links">
          <a className="back-link" href="/">
            <ArrowLeft size={15} /> Bosh sahifa
          </a>
          <a className="back-link" href="/profile">
            Sportchi kabineti
          </a>
        </div>
        <UserPlus size={32} className="gold-text" />
        <h1>
          Turnirga <em>ro‘yxatdan o‘tish</em>
        </h1>
        <p className="muted">Ma’lumotlaringizni kiriting. Admin tasdiqlaganidan keyin qur’aga qo‘shilasiz.</p>

        {firebaseUser ? (
          <div className="google-user-banner">
            {firebaseUser.photoURL && (
              <img
                src={firebaseUser.photoURL}
                alt={firebaseUser.displayName || 'Google'}
                className="profile-avatar-img"
                referrerPolicy="no-referrer"
              />
            )}
            <span>Google hisob: {firebaseUser.email}</span>
            <button type="button" className="icon-btn" onClick={signOutGoogleAccount} title="Chiqish" aria-label="Google hisobidan chiqish">
              <LogOut size={15} />
            </button>
          </div>
        ) : (
          <div className="google-auth-box">
            <GoogleSignInButton
              onClick={handleGoogleFill}
              busy={authBusy}
              variant="outline"
              label="Google bilan tezkor kirish"
            />
            {authError && <p className="login-error" role="alert">{authError}</p>}
          </div>
        )}

        <select aria-label="Turnir" value={form.tournamentId} onChange={(e) => update('tournamentId', e.target.value)}>
          <option value="">{tournaments.length ? 'Turnirni tanlang' : 'Ochiq turnirlar topilmadi'}</option>
          {tournaments.map((t) => (
            <option value={t.id} key={t.id}>
              {t.name} — {t.sport.nameUz}
            </option>
          ))}
        </select>
        {!tournaments.length && <p className="form-hint">Hozircha ro‘yxatdan o‘tish uchun ochiq turnir yo‘q.</p>}
        <div className="form-row">
          <input aria-label="Ism" value={form.firstName} onChange={(e) => update('firstName', e.target.value)} placeholder="Ism" />
          <input aria-label="Familiya" value={form.lastName} onChange={(e) => update('lastName', e.target.value)} placeholder="Familiya" />
        </div>
        <div className="form-row">
          <input aria-label="Fakultet" value={form.faculty} onChange={(e) => update('faculty', e.target.value)} placeholder="Fakultet" />
          <input
            aria-label="Kurs"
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
        {error && <p className="login-error" role="alert">{error}</p>}
        {status && (
          <p className="success-message" role="status">
            <CheckCircle2 size={15} /> {status}
          </p>
        )}
        <button className="btn gold" type="submit" disabled={busy || !tournaments.length}>
          {busy ? 'Yuborilmoqda...' : 'Ariza yuborish'}
        </button>
      </form>
    </main>
  );
}
