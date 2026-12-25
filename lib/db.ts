import { PrismaClient } from '@prisma/client';
import { generateGuestEntriesForSport } from './guest-seeds';
import { sportRules } from './sports';

type RecordItem = Record<string, any>;

function createMockPrisma(): PrismaClient {
  console.warn('[AI Studio] Database not connected — using in-memory mock');
  const now = new Date();
  const sports: RecordItem[] = sportRules.map((s) => ({
    id: s.slug,
    slug: s.slug,
    nameUz: s.nameUz,
    isTeam: s.isTeam,
  }));

  const tournaments: RecordItem[] = [];
  const participants: RecordItem[] = [];
  const registrations: RecordItem[] = [];

  sportRules.forEach((sport, sIdx) => {
    const tournamentId = `bsmi-${sport.slug}-2025`;
    tournaments.push({
      id: tournamentId,
      name: `BSMI ${sport.nameUz.toUpperCase()} KUBOGI`,
      sportId: sport.slug,
      status: 'DRAW_READY',
      rules: {},
      createdAt: new Date(now.getTime() - (sportRules.length - sIdx) * 60_000),
      updatedAt: now,
    });

    const entries = generateGuestEntriesForSport(sport.slug, sport.isTeam, 36);
    entries.forEach((entry, pIdx) => {
      const participantId = `guest-${sport.slug}-${pIdx + 1}`;
      participants.push({
        id: participantId,
        userId: null,
        firstName: entry.firstName,
        lastName: entry.lastName,
        faculty: entry.faculty,
        course: entry.course,
        consentAt: now,
        createdAt: new Date(now.getTime() - (36 - pIdx) * 1_000),
      });
      registrations.push({
        id: `reg-${sport.slug}-${pIdx + 1}`,
        tournamentId,
        participantId,
        status: 'APPROVED',
        createdAt: new Date(now.getTime() - (36 - pIdx) * 1_000),
        updatedAt: now,
      });
    });
  });

  const users: RecordItem[] = [];
  const drawSessions: RecordItem[] = [];
  const drawEvents: RecordItem[] = [];
  const auditLogs: RecordItem[] = [];

  const findSport = (sportId: string) =>
    sports.find((s) => s.id === sportId || s.slug === sportId) ?? {
      id: sportId,
      slug: sportId,
      nameUz: sportId,
      isTeam: false,
    };

  const makeModel = (store: RecordItem[], relations?: (item: RecordItem, include?: RecordItem) => RecordItem) => ({
    findMany: async (args?: RecordItem) => {
      let items = [...store];
      if (args?.where) {
        items = items.filter((item) =>
          Object.entries(args.where).every(([k, v]) => item[k] === v),
        );
      }
      if (args?.orderBy?.createdAt === 'desc') {
        items.sort((a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime());
      } else if (args?.orderBy?.createdAt === 'asc') {
        items.sort((a, b) => new Date(a.createdAt ?? 0).getTime() - new Date(b.createdAt ?? 0).getTime());
      } else if (args?.orderBy?.sequence === 'asc') {
        items.sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));
      }
      if (typeof args?.take === 'number') {
        items = items.slice(0, args.take);
      }
      if (relations && args?.include) {
        items = items.map((item) => relations(item, args.include));
      }
      return items;
    },
    findFirst: async (args?: RecordItem) => {
      const found = store.find((item) =>
        !args?.where || Object.entries(args.where).every(([k, v]) => item[k] === v),
      );
      if (!found) return null;
      return relations && args?.include ? relations(found, args.include) : found;
    },
    findUnique: async (args?: RecordItem) => {
      const found = store.find((item) =>
        !args?.where || Object.entries(args.where).every(([k, v]) => item[k] === v),
      );
      if (!found) return null;
      return relations && args?.include ? relations(found, args.include) : found;
    },
    create: async (args: RecordItem) => {
      const item: RecordItem = {
        id: crypto.randomUUID(),
        createdAt: new Date(),
        updatedAt: new Date(),
        ...(args?.data ?? {}),
      };
      store.push(item);
      return relations && args?.include ? relations(item, args.include) : item;
    },
    createMany: async (args: RecordItem) => {
      const rows = Array.isArray(args?.data) ? args.data : [];
      for (const row of rows) {
        store.push({ id: crypto.randomUUID(), createdAt: new Date(), ...row });
      }
      return { count: rows.length };
    },
    update: async (args: RecordItem) => {
      const idx = store.findIndex((item) =>
        Object.entries(args?.where ?? {}).every(([k, v]) => item[k] === v),
      );
      if (idx === -1) throw new Error('Record not found');
      store[idx] = { ...store[idx], ...(args?.data ?? {}), updatedAt: new Date() };
      return relations && args?.include ? relations(store[idx], args.include) : store[idx];
    },
    upsert: async (args: RecordItem) => {
      const idx = store.findIndex((item) =>
        Object.entries(args?.where ?? {}).every(([k, v]) => item[k] === v),
      );
      if (idx === -1) {
        const item = { id: crypto.randomUUID(), createdAt: new Date(), updatedAt: new Date(), ...(args?.create ?? {}) };
        store.push(item);
        return item;
      }
      store[idx] = { ...store[idx], ...(args?.update ?? {}), updatedAt: new Date() };
      return store[idx];
    },
    delete: async (args: RecordItem) => {
      const idx = store.findIndex((item) =>
        Object.entries(args?.where ?? {}).every(([k, v]) => item[k] === v),
      );
      if (idx === -1) return {};
      const [removed] = store.splice(idx, 1);
      return removed;
    },
  });

  const noOp = {
    findMany: async () => [],
    findFirst: async () => null,
    findUnique: async () => null,
    create: async (d?: RecordItem) => d?.data ?? {},
    createMany: async () => ({ count: 0 }),
    update: async (d?: RecordItem) => d?.data ?? {},
    upsert: async (d?: RecordItem) => d?.create ?? {},
    delete: async () => ({}),
  };

  const models: Record<string, any> = {
    user: makeModel(users),
    sport: makeModel(sports),
    tournament: makeModel(tournaments, (t, inc) => ({
      ...t,
      ...(inc?.sport ? { sport: findSport(t.sportId) } : {}),
    })),
    participant: makeModel(participants),
    registration: makeModel(registrations, (r, inc) => ({
      ...r,
      ...(inc?.participant
        ? { participant: participants.find((p) => p.id === r.participantId) ?? { firstName: '', lastName: '' } }
        : {}),
      ...(inc?.tournament
        ? {
            tournament: (() => {
              const t = tournaments.find((x) => x.id === r.tournamentId);
              return t ? { ...t, sport: findSport(t.sportId) } : { name: '' };
            })(),
          }
        : {}),
    })),
    drawSession: makeModel(drawSessions, (s, inc) => ({
      ...s,
      ...(inc?.tournament
        ? { tournament: tournaments.find((t) => t.id === s.tournamentId) ?? { name: '' } }
        : {}),
      ...(inc?.events
        ? {
            events: drawEvents
              .filter((e) => e.sessionId === s.id)
              .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0)),
          }
        : {}),
    })),
    drawEvent: makeModel(drawEvents),
    auditLog: makeModel(auditLogs),
  };

  const proxy: any = new Proxy(models, {
    get(target, prop: string) {
      if (prop === '$transaction') {
        return async (fn: (tx: any) => Promise<any>) => fn(proxy);
      }
      if (prop === '$disconnect' || prop === '$connect') {
        return async () => {};
      }
      return target[prop] ?? noOp;
    },
  });

  return proxy as PrismaClient;
}

function isDbConnectionError(err: unknown): boolean {
  const name = (err as any)?.name ?? '';
  const code = (err as any)?.code ?? '';
  const msg = String((err as any)?.message ?? err ?? '');
  return (
    name === 'PrismaClientInitializationError' ||
    name === 'PrismaClientRustPanicError' ||
    String(code).startsWith('P10') ||
    /Can't reach database|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|Connection refused|does not exist/i.test(msg)
  );
}

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  useMockOnly?: boolean;
  dbVerified?: boolean;
};

async function withFastDbTimeout<T>(promise: Promise<T>, skipTimeout: boolean): Promise<T> {
  if (skipTimeout) return promise;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error('Database connection timeout');
          (err as any).code = 'P1001';
          reject(err);
        }, 900);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function createResilientDb(): PrismaClient {
  const databaseUrl = process.env.PRISMA_DATABASE_URL || process.env.POSTGRES_URL || process.env.DATABASE_URL;
  const mock = createMockPrisma();
  if (!databaseUrl || globalForPrisma.useMockOnly) return mock;

  let real: PrismaClient | null = null;
  try {
    real = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  } catch {
    globalForPrisma.useMockOnly = true;
    return mock;
  }

  return new Proxy(real as any, {
    get(target, prop: string) {
      if (globalForPrisma.useMockOnly) return (mock as any)[prop];
      if (prop === '$transaction') {
        return async (fn: (tx: any) => Promise<any>) => {
          if (globalForPrisma.useMockOnly) return (mock as any).$transaction(fn);
          try {
            const out = await withFastDbTimeout(target.$transaction(fn), Boolean(globalForPrisma.dbVerified));
            globalForPrisma.dbVerified = true;
            return out;
          } catch (err) {
            if (isDbConnectionError(err)) {
              globalForPrisma.useMockOnly = true;
              return (mock as any).$transaction(fn);
            }
            throw err;
          }
        };
      }
      const val = target[prop];
      if (typeof val === 'function') {
        return async (...args: any[]) => {
          if (globalForPrisma.useMockOnly) return (mock as any)[prop](...args);
          try {
            const out = await withFastDbTimeout(val.apply(target, args), Boolean(globalForPrisma.dbVerified));
            globalForPrisma.dbVerified = true;
            return out;
          } catch (err) {
            if (isDbConnectionError(err)) {
              globalForPrisma.useMockOnly = true;
              return (mock as any)[prop](...args);
            }
            throw err;
          }
        };
      }
      if (val && typeof val === 'object') {
        return new Proxy(val, {
          get(modelTarget, methodName: string) {
            const fn = modelTarget[methodName];
            if (typeof fn !== 'function') return fn;
            return async (...args: any[]) => {
              if (globalForPrisma.useMockOnly) return (mock as any)[prop][methodName](...args);
              try {
                const out = await withFastDbTimeout(fn.apply(modelTarget, args), Boolean(globalForPrisma.dbVerified));
                globalForPrisma.dbVerified = true;
                return out;
              } catch (err) {
                if (isDbConnectionError(err)) {
                  globalForPrisma.useMockOnly = true;
                  return (mock as any)[prop][methodName](...args);
                }
                throw err;
              }
            };
          },
        });
      }
      return val;
    },
  }) as PrismaClient;
}

export const db = globalForPrisma.prisma ?? createResilientDb();
if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db;

