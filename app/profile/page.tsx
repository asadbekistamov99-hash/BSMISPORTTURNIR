import type { Metadata } from 'next';
import { Suspense } from 'react';
import ProfileClient from './ProfileClient';

export const metadata: Metadata = {
  title: 'Sportchi kabineti — BSMI Sport Turnir',
  description:
    'BSMI sportchining shaxsiy kabineti: QR pasport, statistika, medallar vitrinasi, jamoalar, uchrashuvlar va bildirishnoma sozlamalari.',
};

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <main className="profile-page-shell">
          <div className="profile-loading-box">Sportchi kabineti yuklanmoqda...</div>
        </main>
      }
    >
      <ProfileClient />
    </Suspense>
  );
}
