'use client';

import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, Printer, QrCode, ShieldCheck } from 'lucide-react';
import { getSport } from '@/lib/sports';

type AthleteQrPassportProps = {
  athleteCode: string;
  displayName: string;
  faculty?: string;
  course?: number | null;
  primarySport?: string;
  playerRole?: string;
  jerseyNumber?: number | null;
  photoURL?: string;
  verifiedGoogle?: boolean;
  uid?: string;
  isPublicProfile?: boolean;
  compact?: boolean;
};

export default function AthleteQrPassport({
  athleteCode,
  displayName,
  faculty,
  course,
  primarySport,
  playerRole,
  jerseyNumber,
  photoURL,
  verifiedGoogle = false,
  uid,
  isPublicProfile = false,
  compact = false,
}: AthleteQrPassportProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const sportObj = primarySport ? getSport(primarySport) : undefined;
  const initials = useMemo(() => {
    const parts = displayName.trim().split(/\s+/);
    return `${parts[0]?.charAt(0) || 'B'}${parts[1]?.charAt(0) || 'S'}`.toUpperCase();
  }, [displayName]);

  const verificationUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://bsmi-sport-turnir.uz';
    if (uid && isPublicProfile) {
      return `${origin}/profile?athlete=${encodeURIComponent(uid)}`;
    }
    return `${origin}/profile?code=${encodeURIComponent(athleteCode)}`;
  }, [athleteCode, uid, isPublicProfile]);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(verificationUrl, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: compact ? 180 : 240,
      color: {
        dark: '#071321',
        light: '#f8fafc',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [verificationUrl, compact]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(verificationUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className={`athlete-passport ${compact ? 'compact' : ''}`}>
      <div className="passport-card">
        <div className="passport-top">
          <div className="passport-brand">
            <img src="/images.jpg" alt="BSMI Sport Turnir" />
            <div>
              <strong>BSMI SPORT TURNIR</strong>
              <span>Raqamli sportchi pasporti · 2024/2025</span>
            </div>
          </div>
          <div className="passport-code-wrap">
            <small>ID KOD</small>
            <strong className="tabular-nums">{athleteCode}</strong>
          </div>
        </div>

        <div className="passport-body">
          <div className="passport-identity">
            <div className="passport-avatar-row">
              {photoURL ? (
                <img
                  src={photoURL}
                  alt={displayName}
                  className="passport-photo"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="passport-photo-fallback">{initials}</div>
              )}
              <div className="passport-name-col">
                <h3>{displayName || 'BSMI Sportchisi'}</h3>
                <p>
                  {faculty || 'Fakultet kiritilmagan'}
                  {course ? ` · ${course}-kurs` : ''}
                </p>
                {verifiedGoogle && (
                  <div className="passport-verified">
                    <ShieldCheck size={14} />
                    <span>Google hisobi tasdiqlangan</span>
                  </div>
                )}
              </div>
            </div>

            <dl className="passport-meta-grid">
              <div>
                <dt>Asosiy sport</dt>
                <dd>{sportObj?.nameUz || 'Tanlanmagan'}</dd>
              </div>
              <div>
                <dt>O‘yin ampluasi</dt>
                <dd>{playerRole || 'Belgilanmagan'}</dd>
              </div>
              <div>
                <dt>Forma raqami</dt>
                <dd className="tabular-nums">{jerseyNumber ? `#${jerseyNumber}` : '—'}</dd>
              </div>
              <div>
                <dt>Ko‘rinish</dt>
                <dd>{isPublicProfile ? 'Ochiq (BSMI)' : 'Faqat shaxsiy'}</dd>
              </div>
            </dl>
          </div>

          <div className="passport-qr-col">
            <div className="passport-qr-frame">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`${displayName} QR pasporti`}
                  className="passport-qr-img"
                />
              ) : (
                <div className="passport-qr-loading">
                  <QrCode size={42} />
                </div>
              )}
            </div>
            <small>Hakam tekshiruvi uchun skanerlang</small>
          </div>
        </div>
      </div>

      {!compact && (
        <div className="passport-actions">
          {qrDataUrl && (
            <a
              href={qrDataUrl}
              download={`${athleteCode.toLowerCase()}-qr.png`}
              className="btn gold"
            >
              <Download size={15} /> QR-kodni yuklab olish
            </a>
          )}
          <button type="button" className="btn outline" onClick={() => window.print()}>
            <Printer size={15} /> Pasportni chop etish
          </button>
          <button type="button" className="btn outline" onClick={handleCopyCode}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? 'Havola nusxalandi' : 'Tekshiruv havolasini nusxalash'}
          </button>
        </div>
      )}
    </div>
  );
}
