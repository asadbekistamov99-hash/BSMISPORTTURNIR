import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = { title: 'BSMI Sport Turnir', description: 'Buxoro davlat tibbiyot instituti sport musobaqalari platformasi' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="uz"><body>{children}</body></html>; }
