'use client';

import { useCallback, useEffect, useState } from 'react';
import { Activity, CheckCircle2, Download, FileSpreadsheet, RefreshCw, Trophy, Users } from 'lucide-react';
import type { AdminActor } from '@/lib/admin-roles';

type TournamentReportRow = {
  id: string;
  name: string;
  sportSlug: string;
  sportName: string;
  status: string;
  approved: number;
  pending: number;
  rejected: number;
  totalMatches: number;
  completedMatches: number;
  stageLabel: string;
  champion: string | null;
};

type StaffActivityRow = {
  actorLogin: string;
  actorRole: string;
  actionsCount: number;
  lastActionAt: string;
  lastAction: string;
};

type ReportPayload = {
  generatedAt: string;
  totals: {
    tournaments: number;
    approved: number;
    pending: number;
    rejected: number;
    completedMatches: number;
    totalMatches: number;
    champions: number;
  };
  tournamentRows: TournamentReportRow[];
  staffActivity: StaffActivityRow[];
};

type Props = {
  actor: AdminActor;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
};

function formatUzTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const uz = new Date(d.getTime() + 5 * 3600 * 1000);
  return `${String(uz.getUTCDate()).padStart(2, '0')}.${String(uz.getUTCMonth() + 1).padStart(2, '0')}.${uz.getUTCFullYear()} ${String(uz.getUTCHours()).padStart(2, '0')}:${String(uz.getUTCMinutes()).padStart(2, '0')}`;
}

function escapeCsv(val: string | number | null | undefined): string {
  const str = String(val ?? '');
  if (/[",\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function AdminReportsTab({ actor, onNotify, onError }: Props) {
  const [report, setReport] = useState<ReportPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/reports');
      const data = await res.json();
      if (!res.ok) {
        onError(data?.error || 'Hisobot yuklanmadi');
        return;
      }
      setReport(data);
    } catch {
      onError('Hisobotni yuklashda tarmoq xatosi');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const exportCsv = () => {
    if (!report) return;
    const headers = [
      'Turnir',
      'Sport',
      'Holat',
      'Tasdiqlangan',
      'Kutilmoqda',
      'Rad etilgan',
      'Yakunlangan uchrashuv',
      'Jami uchrashuv',
      'Joriy bosqich',
      'Chempion',
    ];
    const rows = report.tournamentRows.map((row) =>
      [
        row.name,
        row.sportName,
        row.status,
        row.approved,
        row.pending,
        row.rejected,
        row.completedMatches,
        row.totalMatches,
        row.stageLabel,
        row.champion || 'Aniqlanmagan',
      ]
        .map(escapeCsv)
        .join(','),
    );
    const csv = `\uFEFF${headers.join(',')}\n${rows.join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `bsmi-hisobot-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify('Turnir hisoboti CSV formatda yuklab olindi');
  };

  const exportJson = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `bsmi-hisobot-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify('Turnir hisoboti JSON formatda yuklab olindi');
  };

  const totals = report?.totals ?? {
    tournaments: 0,
    approved: 0,
    pending: 0,
    rejected: 0,
    completedMatches: 0,
    totalMatches: 0,
    champions: 0,
  };

  return (
    <div className="reports-console">
      <div className="admin-stats team-kpis">
        <div className="admin-stat">
          <span>
            <Trophy />
          </span>
          <strong className="tabular-nums">{totals.tournaments}</strong>
          <small>Nazoratdagi turnirlar</small>
        </div>
        <div className="admin-stat">
          <span>
            <Users />
          </span>
          <strong className="tabular-nums">{totals.approved}</strong>
          <small>Tasdiqlangan ({totals.pending} kutilmoqda)</small>
        </div>
        <div className="admin-stat">
          <span>
            <Activity />
          </span>
          <strong className="tabular-nums">
            {totals.completedMatches}/{totals.totalMatches}
          </strong>
          <small>Yakunlangan uchrashuvlar</small>
        </div>
        <div className="admin-stat">
          <span>
            <CheckCircle2 />
          </span>
          <strong className="tabular-nums">{totals.champions}</strong>
          <small>Chempioni aniqlangan</small>
        </div>
      </div>

      <div className="admin-panel">
        <div className="panel-title team-panel-head">
          <div>
            <h2>Turnir va sport statistikasi</h2>
            <p className="muted">
              {actor.assignedSports.length > 0
                ? 'Faqat sizga biriktirilgan sport turlari bo‘yicha natijalar ko‘rsatilmoqda.'
                : 'Barcha 9 ta sport turi bo‘yicha jonli hisobot va eksport.'}
            </p>
          </div>
          <div className="row-actions">
            <button type="button" className="btn outline compact-btn" onClick={loadReport} disabled={loading}>
              <RefreshCw size={15} /> Yangilash
            </button>
            <button type="button" className="btn outline compact-btn" onClick={exportJson} disabled={!report}>
              <Download size={15} /> JSON
            </button>
            <button type="button" className="btn gold compact-btn" onClick={exportCsv} disabled={!report}>
              <FileSpreadsheet size={15} /> CSV eksport
            </button>
          </div>
        </div>

        {loading ? (
          <div className="empty">
            <p>Hisobot tayyorlanmoqda...</p>
          </div>
        ) : !report || report.tournamentRows.length === 0 ? (
          <div className="empty">
            <Trophy size={26} />
            <p>Hisobot uchun turnir ma’lumotlari topilmadi</p>
          </div>
        ) : (
          <div className="report-table-wrap">
            <table className="report-table tabular-nums">
              <thead>
                <tr>
                  <th>Turnir</th>
                  <th>Sport</th>
                  <th>Ishtirokchilar</th>
                  <th>Uchrashuvlar</th>
                  <th>Bosqich</th>
                  <th>Chempion</th>
                </tr>
              </thead>
              <tbody>
                {report.tournamentRows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <b>{row.name}</b>
                      <small>{row.status}</small>
                    </td>
                    <td>{row.sportName}</td>
                    <td>
                      {row.approved} ta · {row.pending} kut. · {row.rejected} rad
                    </td>
                    <td>
                      {row.completedMatches}/{row.totalMatches}
                    </td>
                    <td>{row.stageLabel}</td>
                    <td>{row.champion || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="admin-panel">
        <div className="panel-title">
          <h2>Jamoa xodimlari faolligi</h2>
          <span className="muted tabular-nums">
            {report?.generatedAt ? `Yangilandi: ${formatUzTime(report.generatedAt)}` : ''}
          </span>
        </div>
        {!report || report.staffActivity.length === 0 ? (
          <div className="empty">
            <Activity size={24} />
            <p>Hali xodim harakatlari qayd etilmagan</p>
          </div>
        ) : (
          <div className="staff-activity-list">
            {report.staffActivity.map((item) => (
              <div className="table-row" key={item.actorLogin}>
                <div>
                  <b>
                    @{item.actorLogin} · <span className="muted-inline">{item.actorRole}</span>
                  </b>
                  <small className="tabular-nums">
                    Oxirgi amal: {item.lastAction} · {formatUzTime(item.lastActionAt)}
                  </small>
                </div>
                <span className="status approved tabular-nums">{item.actionsCount} ta amal</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
