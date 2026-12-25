import type { Metadata } from 'next';
import { FirebaseAuthProvider } from '@/components/FirebaseAuthProvider';
import './globals.css';

export const metadata: Metadata = {
  title: 'BSMI Sport Turnir',
  description: 'Buxoro davlat tibbiyot instituti sport musobaqalari platformasi',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="uz">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=Manrope:wght@400;500;600;700;800&display=swap"
        />
      </head>
      <body>
        <FirebaseAuthProvider>{children}</FirebaseAuthProvider>
      </body>
    </html>
  );
}
