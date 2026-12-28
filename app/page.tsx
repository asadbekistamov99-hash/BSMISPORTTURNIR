import HomeClient from './HomeClient';
import { loadNotifications } from '@/lib/notification-store';
import { buildReminderFeed } from '@/lib/notifications';
import { getEnrichedTournaments, getTournamentMatchesData } from '@/lib/tournament-data';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const loaded = await getEnrichedTournaments().catch(() => null);
  const tournaments = loaded ?? [];
  const initialSportSlug = 'futbol';
  const defaultTournament =
    tournaments.find((t) => t.sport?.slug === initialSportSlug) || tournaments[0] || null;

  const [detail, stored] = await Promise.all([
    defaultTournament ? getTournamentMatchesData(defaultTournament.id).catch(() => null) : Promise.resolve(null),
    loadNotifications().catch(() => []),
  ]);

  const feed = buildReminderFeed({}, stored);
  const publicNotifications = feed.notifications.map(({ participantId: _pid, ...pub }) => pub);

  return (
    <>
      {!loaded && (
        <p className="load-notice" role="alert">
          Turnir ma’lumotlari hozir yuklanmadi. Birozdan keyin sahifani yangilang.
        </p>
      )}
      <HomeClient
        initialTournaments={tournaments}
        initialRoster={detail?.participants ?? []}
        initialBracket={detail?.bracket ?? null}
        initialSportSchedules={detail?.schedules ?? []}
        initialNotifications={publicNotifications}
        initialSchedules={feed.schedules}
        initialSportSlug={defaultTournament?.sport?.slug || initialSportSlug}
        initialNowMs={Date.now()}
      />
    </>
  );
}
