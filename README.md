# BSMI Sport Turnir

BSMI sport musobaqalarini boshqarish platformasi uchun Next.js foundation.

## Ishga tushirish

Node.js 20+ o‘rnating, `npm install`, keyin `npm run dev` bajaring va `http://localhost:3000` manzilini oching.

Bu birinchi vertical slice: public UX, 9 sport katalogi, bracket ko‘rinishi, draw presentation prototipi va admin login UI mavjud. `DATABASE_URL`, Auth.js, Prisma migrations, server-side RBAC, referee actions va file storage production integratsiyasi keyingi bosqichdir; demo UI haqiqiy auth yoki database o‘rnini bosmaydi.

## Keyingi production ishlari

Prisma schema va migrations qo‘shish; server transaction bilan cryptographically secure draw; Auth.js + MFA; object storage; Vitest/Playwright; Docker va backup/restore. Batafsil [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) da.
