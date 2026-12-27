import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Trophy } from 'lucide-react';
import { notFound } from 'next/navigation';
import { getSport } from '@/lib/sports';
import { getEnrichedTournaments, getTournamentMatchesData } from '@/lib/tournament-data';
import SportRosterAndBracket from './SportRosterAndBracket';

export const dynamic = 'force-dynamic';

export default async function SportPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const sport = getSport(slug);
  if (!sport) notFound();

  const list = await getEnrichedTournaments(sport.slug).catch(() => null);
  const first = list?.[0] ?? null;
  const detail = first ? await getTournamentMatchesData(first.id).catch(() => null) : null;

  return (
    <main className="sport-page">
      <header className="sport-detail-head">
        <Link href="/">
          <ArrowLeft size={16} /> Bosh sahifa
        </Link>
        <div className={'sport-icon ' + sport.icon} />
      </header>
      <section className={'sport-detail ' + sport.accent}>
        <div className="sport-detail-hero">
          <div className="eyebrow">SPORT TURI</div>
          <h1>{sport.nameUz}</h1>
          <p className="sport-format">{sport.format}</p>
        </div>

        <div className="sport-detail-grid">
          <div className="detail-panel">
            <h2>Musobaqa qanday ishlaydi?</h2>
            <ul>
              {sport.rules.map((rule) => (
                <li key={rule}>
                  <CheckCircle2 size={16} />
                  {rule}
                </li>
              ))}
            </ul>
          </div>
          <div className="detail-panel winner-panel">
            <Trophy size={27} />
            <h2>G‘olib aniqlash</h2>
            <p>{sport.winner}</p>
            <span>{sport.resultLabel} bo‘yicha hakam tasdig‘i majburiy.</span>
          </div>
        </div>
        <div className="sport-cta-row">
          <Link className="btn gold" href="/register">
            Shu sportga ro‘yxatdan o‘tish
          </Link>
        </div>
        {!list && (
          <p className="load-notice" role="alert">
            Turnir ma’lumotlari hozir yuklanmadi. Birozdan keyin sahifani yangilang.
          </p>
        )}
        <SportRosterAndBracket
          slug={sport.slug}
          sportName={sport.nameUz}
          resultLabel={sport.resultLabel}
          isTeam={sport.isTeam}
          initialTournament={detail?.tournament ?? first}
          initialBracket={detail?.bracket ?? null}
          initialParticipants={detail?.participants ?? []}
          initialSchedules={detail?.schedules ?? []}
          initialNowMs={Date.now()}
        />
      </section>
    </main>
  );
}
