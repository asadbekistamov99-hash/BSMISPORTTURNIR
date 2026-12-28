'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  Unlock,
  UserCog,
  Users,
} from 'lucide-react';
import {
  ADMIN_ROLE_OPTIONS,
  DEFAULT_ROLE_PERMISSIONS,
  MIN_PASSWORD_LENGTH,
  PERMISSION_LABELS,
  canAccessSport,
  canManageAccess,
  countEnabledPermissions,
  getRoleLabelUz,
  hasPermission,
  type AdminActor,
  type AdminPermissionKey,
  type AdminPermissions,
  type AdminRole,
  type AdminStaffMember,
} from '@/lib/admin-roles';

type SportOption = {
  slug: string;
  nameUz: string;
  isTeam: boolean;
};

type Props = {
  actor: AdminActor;
  sports: SportOption[];
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
};

type IssuedCredentials = {
  fullName: string;
  login: string;
  password: string;
  roleLabel: string;
  isReset: boolean;
};

function generateStrongPassword(): string {
  const all = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint32Array(16)), (n) => all[n % all.length]).join('');
}

function formatUzDateTime(iso?: string | null): string {
  if (!iso) return 'Hali kirmagan';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const uz = new Date(d.getTime() + 5 * 3600 * 1000);
  return `${String(uz.getUTCDate()).padStart(2, '0')}.${String(uz.getUTCMonth() + 1).padStart(2, '0')}.${uz.getUTCFullYear()} ${String(uz.getUTCHours()).padStart(2, '0')}:${String(uz.getUTCMinutes()).padStart(2, '0')}`;
}

export default function AdminTeamTab({ actor, sports, onNotify, onError }: Props) {
  const [members, setMembers] = useState<AdminStaffMember[]>([]);
  const [primaryAdminLogin, setPrimaryAdminLogin] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<AdminStaffMember | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminStaffMember | null>(null);

  const [fullName, setFullName] = useState('');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<AdminRole>('ASSISTANT_ADMIN');
  const [permissions, setPermissions] = useState<AdminPermissions>({ ...DEFAULT_ROLE_PERMISSIONS.ASSISTANT_ADMIN });
  const [allSportsAccess, setAllSportsAccess] = useState(true);
  const [assignedSports, setAssignedSports] = useState<string[]>([]);
  const [notes, setNotes] = useState('');

  const [issuedCreds, setIssuedCreds] = useState<IssuedCredentials | null>(null);
  const [copied, setCopied] = useState(false);

  const sportNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sports) map.set(s.slug, s.nameUz);
    return map;
  }, [sports]);

  const loadTeam = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/admin/team');
      const data = await r.json();
      if (!r.ok) {
        onError(data?.error || 'Admin jamoasini yuklab bo‘lmadi');
        return;
      }
      setMembers(Array.isArray(data.members) ? data.members : []);
      setPrimaryAdminLogin(typeof data.primaryAdminLogin === 'string' ? data.primaryAdminLogin : null);
    } catch {
      onError('Server bilan aloqa xatosi');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    loadTeam();
  }, [loadTeam]);

  // The server enforces the same limits; here they only keep the form from offering what it would refuse.
  const isSuperAdmin = actor.role === 'SUPER_ADMIN';
  const canGrant = (key: AdminPermissionKey) => isSuperAdmin || hasPermission(actor, key);
  const canGrantAllSports = isSuperAdmin || actor.assignedSports.length === 0;
  const applyRoleTemplate = (nextRole: AdminRole) => {
    const next = { ...DEFAULT_ROLE_PERMISSIONS[nextRole] };
    for (const { key } of PERMISSION_LABELS) next[key] = next[key] && canGrant(key);
    setPermissions(next);
  };

  const openCreateModal = () => {
    setEditingMember(null);
    setFullName('');
    setLogin('');
    setPassword(generateStrongPassword());
    setRole('ASSISTANT_ADMIN');
    applyRoleTemplate('ASSISTANT_ADMIN');
    setAllSportsAccess(canGrantAllSports);
    setAssignedSports([]);
    setNotes('');
    setModalOpen(true);
  };

  const openEditModal = (member: AdminStaffMember) => {
    setEditingMember(member);
    setFullName(member.fullName);
    setLogin(member.login);
    setPassword('');
    setRole(member.role);
    setPermissions({ ...member.permissions });
    const hasAll = member.assignedSports.length === 0;
    setAllSportsAccess(hasAll);
    setAssignedSports([...member.assignedSports]);
    setNotes(member.notes || '');
    setModalOpen(true);
  };

  const handleRoleChange = (nextRole: AdminRole) => {
    setRole(nextRole);
    applyRoleTemplate(nextRole);
  };

  const togglePermission = (key: AdminPermissionKey) => {
    setPermissions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleSport = (slug: string) => {
    setAssignedSports((prev) => (prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    onError('');
    if (!fullName.trim() || fullName.trim().length < 2) {
      onError('Xodim ism-familiyasini kiriting');
      return;
    }
    if (!editingMember && login.trim().length < 3) {
      onError('Login kamida 3 ta belgidan iborat bo‘lishi kerak');
      return;
    }
    if (!editingMember && password.length < MIN_PASSWORD_LENGTH) {
      onError('Parol kamida 10 ta belgidan iborat bo‘lishi kerak');
      return;
    }
    if (!allSportsAccess && assignedSports.length === 0) {
      onError('Kamida bitta sport turini tanlang yoki "Barcha sportlar"ni belgilang');
      return;
    }

    setBusy(true);
    try {
      const targetSports = allSportsAccess ? [] : assignedSports;
      if (editingMember) {
        const res = await fetch(`/api/admin/team/${editingMember.id}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({
            fullName: fullName.trim(),
            role,
            permissions,
            assignedSports: targetSports,
            notes,
            ...(password.trim() ? { newPassword: password } : {}),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          onError(data?.error || 'Xodimni yangilab bo‘lmadi');
          return;
        }
        if (password.trim()) {
          setIssuedCreds({
            fullName: data.member.fullName,
            login: data.member.login,
            password,
            roleLabel: getRoleLabelUz(data.member.role),
            isReset: true,
          });
          setCopied(false);
        }
        setModalOpen(false);
        onNotify(`${data.member.fullName} ma’lumotlari yangilandi`);
        await loadTeam();
      } else {
        const res = await fetch('/api/admin/team', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({
            fullName: fullName.trim(),
            login: login.trim(),
            password,
            role,
            permissions,
            assignedSports: targetSports,
            notes,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          onError(data?.error || 'Xodim yaratilmadi');
          return;
        }
        setIssuedCreds({
          fullName: data.member.fullName,
          login: data.member.login,
          password,
          roleLabel: getRoleLabelUz(data.member.role),
          isReset: false,
        });
        setCopied(false);
        setModalOpen(false);
        onNotify(`${data.member.fullName} (${getRoleLabelUz(data.member.role)}) jamoaga qo‘shildi`);
        await loadTeam();
      }
    } catch {
      onError('Saqlashda tarmoq xatosi yuz berdi');
    } finally {
      setBusy(false);
    }
  };

  const toggleMemberStatus = async (member: AdminStaffMember) => {
    const nextStatus = member.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/team/${member.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        onError(data?.error || 'Holat o‘zgartirilmadi');
        return;
      }
      onNotify(
        nextStatus === 'SUSPENDED'
          ? `${member.fullName} kirishi vaqtincha bloklandi`
          : `${member.fullName} kirishi qayta faollashtirildi`,
      );
      await loadTeam();
    } catch {
      onError('Saqlashda tarmoq xatosi yuz berdi');
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/team/${deleteTarget.id}`, {
        method: 'DELETE',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      const data = await res.json();
      if (!res.ok) {
        onError(data?.error || 'Xodim o‘chirilmadi');
        return;
      }
      onNotify(`${deleteTarget.fullName} jamoadan o‘chirildi`);
      setDeleteTarget(null);
      await loadTeam();
    } catch {
      onError('Saqlashda tarmoq xatosi yuz berdi');
    } finally {
      setBusy(false);
    }
  };

  const copyIssuedCredentials = async () => {
    if (!issuedCreds) return;
    const text = `BSMI Sport Turnir — Admin kirish ma’lumotlari\nXodim: ${issuedCreds.fullName}\nLavozim: ${issuedCreds.roleLabel}\nLogin: ${issuedCreds.login}\nParol: ${issuedCreds.password}\nKirish manzili: ${window.location.origin}/admin/login`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      onError('Buferga nusxalashda xatolik — login va parolni qo‘lda ko‘chirib oling');
    }
  };

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (roleFilter !== 'ALL' && m.role !== roleFilter) return false;
      if (statusFilter !== 'ALL' && m.status !== statusFilter) return false;
      if (q) {
        const hay = `${m.fullName} ${m.login} ${getRoleLabelUz(m.role)} ${m.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [members, search, roleFilter, statusFilter]);

  const activeCount = members.filter((m) => m.status === 'ACTIVE').length;
  const suspendedCount = members.filter((m) => m.status === 'SUSPENDED').length;
  const fieldStaffCount = members.filter(
    (m) => m.role === 'REFEREE' || m.role === 'SPORT_COORDINATOR' || m.role === 'REGISTRAR',
  ).length;

  return (
    <div className="team-console">
      <div className="admin-stats team-kpis">
        <div className="admin-stat">
          <span>
            <Users />
          </span>
          <strong className="tabular-nums">{members.length + (primaryAdminLogin ? 1 : 0)}</strong>
          <small>Jami jamoa tarkibi</small>
        </div>
        <div className="admin-stat">
          <span>
            <Shield />
          </span>
          <strong className="tabular-nums">{activeCount + (primaryAdminLogin ? 1 : 0)}</strong>
          <small>Faol kirish huquqi</small>
        </div>
        <div className="admin-stat">
          <span>
            <UserCog />
          </span>
          <strong className="tabular-nums">{fieldStaffCount}</strong>
          <small>Hakam / Koordinator / Operator</small>
        </div>
        <div className="admin-stat">
          <span>
            <Lock />
          </span>
          <strong className="tabular-nums">{suspendedCount}</strong>
          <small>Vaqtincha bloklangan</small>
        </div>
      </div>

      {issuedCreds && (
        <div className="cred-banner" role="status">
          <div className="cred-banner-head">
            <div>
              <strong>
                {issuedCreds.isReset ? 'Yangi parol o‘rnatildi' : 'Yangi xodim hisobi yaratildi'} —{' '}
                {issuedCreds.fullName}
              </strong>
              <p className="muted">
                Xavfsizlik uchun parol faqat bir marta ko‘rsatilmoqda. Quyidagi ma’lumotlarni xodimga yuboring:
              </p>
            </div>
            <div className="row-actions">
              <button type="button" className="btn gold compact-btn" onClick={copyIssuedCredentials}>
                {copied ? <Check size={15} /> : <Copy size={15} />}
                {copied ? 'Nusxa olindi' : 'Nusxa olish'}
              </button>
              <button type="button" className="btn outline compact-btn" onClick={() => setIssuedCreds(null)}>
                Yopish
              </button>
            </div>
          </div>
          <div className="cred-grid tabular-nums">
            <div>
              <small>Lavozimi</small>
              <b>{issuedCreds.roleLabel}</b>
            </div>
            <div>
              <small>Login</small>
              <b>{issuedCreds.login}</b>
            </div>
            <div>
              <small>Parol</small>
              <b>{issuedCreds.password}</b>
            </div>
            <div>
              <small>Kirish sahifasi</small>
              <b>/admin/login</b>
            </div>
          </div>
        </div>
      )}

      <div className="admin-panel">
        <div className="panel-title team-panel-head">
          <div>
            <h2>Admin jamoasi va ruxsatlar</h2>
            <p className="muted">
              Yordamchi admin, hakam, hisobotchi, sport koordinatori va ro‘yxat operatorlari uchun alohida kirish va
              huquqlar.
            </p>
          </div>
          <div className="row-actions">
            <button type="button" className="btn outline compact-btn" onClick={loadTeam} disabled={loading}>
              <RefreshCw size={15} /> Yangilash
            </button>
            <button type="button" className="btn gold compact-btn" onClick={openCreateModal}>
              <Plus size={16} /> Yangi xodim qo‘shish
            </button>
          </div>
        </div>

        <div className="admin-filter-bar">
          <div className="roster-search">
            <Search size={14} />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Ism, login yoki izoh bo‘yicha qidirish..."
            />
          </div>
          <select
            className="admin-select"
            aria-label="Lavozim bo‘yicha saralash"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
          >
            <option value="ALL">Barcha lavozimlar</option>
            {ADMIN_ROLE_OPTIONS.map((opt) => (
              <option value={opt.value} key={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <select
            className="admin-select"
            aria-label="Holat bo‘yicha saralash"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">Barcha holatlar</option>
            <option value="ACTIVE">Faol</option>
            <option value="SUSPENDED">Bloklangan</option>
          </select>
        </div>

        {primaryAdminLogin && (
          <div className="table-row staff-row root-admin-row">
            <div>
              <b>
                Bosh admin (Tizim egasi) · <span className="muted-inline">@{primaryAdminLogin}</span>
              </b>
              <small className="tabular-nums">
                Lavozim: Bosh admin · Ruxsatlar: 8/8 to‘liq · Sport: Barcha sport turlari
              </small>
            </div>
            <span className="status approved">ASOSIY ADMIN</span>
          </div>
        )}

        {loading ? (
          <div className="empty">
            <p>Jamoa ro‘yxati yuklanmoqda...</p>
          </div>
        ) : filteredMembers.length === 0 ? (
          <div className="empty">
            <Users size={28} />
            <p>{members.length === 0 ? 'Hali jamoa a’zolari qo‘shilmagan' : 'Qidiruv bo‘yicha xodim topilmadi'}</p>
            <small>
              “+ Yangi xodim qo‘shish” tugmasi orqali hakam, yordamchi admin yoki hisobotchi uchun login yarating.
            </small>
          </div>
        ) : (
          <div className="staff-list">
            {filteredMembers.map((m) => {
              const permCount = countEnabledPermissions(m.permissions);
              const sportScopeLabel =
                m.assignedSports.length === 0
                  ? 'Barcha sportlar'
                  : m.assignedSports.map((slug) => sportNameMap.get(slug) || slug).join(', ');
              const isSelf = actor.login.toLowerCase() === m.login.toLowerCase();

              return (
                <div className="table-row staff-row" key={m.id}>
                  <div>
                    <b>
                      {m.fullName} · <span className="muted-inline">@{m.login}</span>
                    </b>
                    <small className="tabular-nums">
                      {getRoleLabelUz(m.role)} · {permCount}/{PERMISSION_LABELS.length} ruxsat · {sportScopeLabel} · Oxirgi
                      kirish: {formatUzDateTime(m.lastLoginAt)}
                    </small>
                    {m.notes && <small className="staff-note">Izoh: {m.notes}</small>}
                  </div>
                  <span className={`status ${m.status === 'ACTIVE' ? 'approved' : 'rejected'}`}>
                    {m.status === 'ACTIVE' ? 'FAOL' : 'BLOKLANGAN'}
                  </span>
                  <div className="row-actions">
                    <button
                      type="button"
                      className="btn outline compact-btn"
                      onClick={() => openEditModal(m)}
                      disabled={busy || !canManageAccess(actor, m)}
                    >
                      <UserCog size={14} /> Tahrirlash
                    </button>
                    {!isSelf && canManageAccess(actor, m) && (
                      <>
                        <button
                          type="button"
                          className={m.status === 'ACTIVE' ? 'reject' : 'approve'}
                          onClick={() => toggleMemberStatus(m)}
                          disabled={busy}
                          title={m.status === 'ACTIVE' ? 'Kirishni bloklash' : 'Kirishni faollashtirish'}
                        >
                          {m.status === 'ACTIVE' ? <Lock size={13} /> : <Unlock size={13} />}
                        </button>
                        <button
                          type="button"
                          className="reject"
                          onClick={() => setDeleteTarget(m)}
                          disabled={busy}
                          title="Xodimni o‘chirish"
                        >
                          <Trash2 size={13} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="overlay">
          <form className="modal staff-modal" onSubmit={handleSubmit}>
            <button type="button" className="close" onClick={() => setModalOpen(false)} aria-label="Yopish">
              ×
            </button>
            <h2>
              {editingMember ? (
                <>
                  Xodimni <em>tahrirlash</em>
                </>
              ) : (
                <>
                  Yangi <em>xodim qo‘shish</em>
                </>
              )}
            </h2>
            <p className="muted">
              Rolni tanlang, alohida ruxsatlarni belgilang va xodim qaysi sport turlarini boshqarishini ko‘rsating.
            </p>

            <div className="staff-form-grid">
              <label className="staff-field">
                <span>F.I.Sh (To‘liq ism)</span>
                <input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Masalan: Jasurbek Alimov"
                  required
                />
              </label>
              <label className="staff-field">
                <span>Kirish logini</span>
                <input
                  value={login}
                  onChange={(e) => setLogin(e.target.value)}
                  placeholder="Masalan: hakam.futbol"
                  disabled={Boolean(editingMember)}
                  required={!editingMember}
                />
              </label>
              <label className="staff-field">
                <span>{editingMember ? 'Yangi parol (ixtiyoriy)' : 'Parol (kamida 10 belgi)'}</span>
                <div className="password-input-row">
                  <input
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={editingMember ? 'O‘zgartirmaslik uchun bo‘sh qoldiring' : 'Parol'}
                    required={!editingMember}
                  />
                  <button
                    type="button"
                    className="btn outline compact-btn"
                    onClick={() => setPassword(generateStrongPassword())}
                    title="Tasodifiy parol yaratish"
                  >
                    <KeyRound size={14} /> Yaratish
                  </button>
                </div>
              </label>
              <label className="staff-field">
                <span>Lavozimi (Rol)</span>
                <select value={role} onChange={(e) => handleRoleChange(e.target.value as AdminRole)}>
                  {ADMIN_ROLE_OPTIONS.filter((opt) => isSuperAdmin || opt.value !== 'SUPER_ADMIN').map((opt) => (
                    <option value={opt.value} key={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <small className="role-desc">
                  {ADMIN_ROLE_OPTIONS.find((r) => r.value === role)?.description}
                </small>
              </label>
            </div>

            <div className="staff-section-box">
              <div className="staff-section-head">
                <strong>Alohida ruxsatlar ({countEnabledPermissions(permissions)}/8)</strong>
                <button
                  type="button"
                  className="text-link"
                  onClick={() => applyRoleTemplate(role)}
                >
                  Rol andozasini tiklash
                </button>
              </div>
              <div className="perm-grid">
                {PERMISSION_LABELS.map((perm) => (
                  <label className={`perm-item ${permissions[perm.key] ? 'checked' : ''}`} key={perm.key}>
                    <input
                      type="checkbox"
                      checked={Boolean(permissions[perm.key])}
                      onChange={() => togglePermission(perm.key)}
                      disabled={!canGrant(perm.key)}
                    />
                    <div>
                      <b>{perm.label}</b>
                      <small>{perm.hint}</small>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            <div className="staff-section-box">
              <div className="staff-section-head">
                <strong>Biriktirilgan sport turlari</strong>
                <label className="all-sports-toggle">
                  <input
                    type="checkbox"
                    checked={allSportsAccess}
                    onChange={(e) => setAllSportsAccess(e.target.checked)}
                    disabled={!canGrantAllSports}
                  />
                  <span>Barcha 9 ta sport turi</span>
                </label>
              </div>
              {!allSportsAccess && (
                <div className="sport-scope-grid">
                  {sports.filter((s) => isSuperAdmin || canAccessSport(actor, s.slug)).map((s) => {
                    const active = assignedSports.includes(s.slug);
                    return (
                      <label className={`sport-scope-item ${active ? 'checked' : ''}`} key={s.slug}>
                        <input
                          type="checkbox"
                          checked={active}
                          onChange={() => toggleSport(s.slug)}
                        />
                        <span>{s.nameUz}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <label className="staff-field">
              <span>Izoh (ixtiyoriy)</span>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Masalan: Futbol maydoni bosh hakami"
              />
            </label>

            <div className="staff-modal-actions">
              <button type="button" className="btn outline" onClick={() => setModalOpen(false)} disabled={busy}>
                Bekor qilish
              </button>
              <button type="submit" className="btn gold" disabled={busy}>
                {busy ? 'Saqlanmoqda...' : editingMember ? 'O‘zgarishlarni saqlash' : 'Xodimni yaratish'}
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <div className="overlay">
          <div className="modal login">
            <button type="button" className="close" onClick={() => setDeleteTarget(null)} aria-label="Yopish">
              ×
            </button>
            <Trash2 size={28} className="gold-text" />
            <h2>
              Xodimni <em>o‘chirish</em>
            </h2>
            <p className="muted">
              <strong>{deleteTarget.fullName}</strong> (@{deleteTarget.login}) admin jamoasidan o‘chiriladi va tizimga
              kira olmaydi. Davom etasizmi?
            </p>
            <div className="staff-modal-actions">
              <button type="button" className="btn outline" onClick={() => setDeleteTarget(null)} disabled={busy}>
                Bekor qilish
              </button>
              <button type="button" className="reject" onClick={confirmDelete} disabled={busy}>
                {busy ? 'O‘chirilmoqda...' : 'Ha, o‘chirish'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
