import { PrismaClient } from '@prisma/client';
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

  const tournaments: RecordItem[] = [
    {
      id: 'bsmi-futbol-ligasi-2025',
      name: 'BSMI FUTBOL LIGASI',
      sportId: 'futbol',
      status: 'REGISTRATION_OPEN',
      rules: {},
      createdAt: now,
      updatedAt: now,
    },
  ];
  const users: RecordItem[] = [];
  const participants: RecordItem[] = [];
  const registrations: RecordItem[] = [];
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
      return store[idx];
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

function createResilientDb(): PrismaClient {
  const databaseUrl = process.env.PRISMA_DATABASE_URL || process.env.POSTGRES_URL || process.env.DATABASE_URL;
  const mock = createMockPrisma();
  if (!databaseUrl) return mock;

  let real: PrismaClient | null = null;
  let useMockOnly = false;
  try {
    real = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  } catch {
    return mock;
  }

  return new Proxy(real as any, {
    get(target, prop: string) {
      if (useMockOnly) return (mock as any)[prop];
      if (prop === '$transaction') {
        return async (fn: (tx: any) => Promise<any>) => {
          if (useMockOnly) return (mock as any).$transaction(fn);
          try {
            return await target.$transaction(fn);
          } catch (err) {
            if (isDbConnectionError(err)) {
              useMockOnly = true;
              return (mock as any).$transaction(fn);
            }
            throw err;
          }
        };
      }
      const val = target[prop];
      if (typeof val === 'function') {
        return async (...args: any[]) => {
          try {
            return await val.apply(target, args);
          } catch (err) {
            if (isDbConnectionError(err)) {
              useMockOnly = true;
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
              if (useMockOnly) return (mock as any)[prop][methodName](...args);
              try {
                return await fn.apply(modelTarget, args);
              } catch (err) {
                if (isDbConnectionError(err)) {
                  useMockOnly = true;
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

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };
export const db = globalForPrisma.prisma ?? createResilientDb();
if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db;
