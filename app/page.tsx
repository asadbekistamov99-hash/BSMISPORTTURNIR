import HomeClient from './HomeClient';
import { buildReminderFeed } from '@/lib/notifications';
import { getEnrichedTournaments, getTournamentMatchesData } from '@/lib/tournament-data';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const tournaments = await getEnrichedTournaments();
  const initialSportSlug = 'futbol';
  const defaultTournament =
    tournaments.find((t) => t.sport?.slug === initialSportSlug) || tournaments[0] || null;

  const [detail, feed] = await Promise.all([
    defaultTournament ? getTournamentMatchesData(defaultTournament.id) : Promise.resolve(null),
    Promise.resolve(buildReminderFeed()),
  ]);

  const publicNotifications = feed.notifications.map(({ participantId: _pid, ...pub }) => pub);

  return (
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
  );
}
