# BSMI Sport Turnir

BSMI sport musobaqalarini boshqarish platformasi: ochiq turnir sahifalari, ro‘yxatdan o‘tish, qur’a, natijalar, sportchi kabineti va rollarga bo‘lingan admin panel (Next.js, Prisma, PostgreSQL).

## Ishga tushirish

Node.js 22 o‘rnating, `npm ci`, keyin `npm run dev` bajaring va `http://localhost:3000` manzilini oching. `DATABASE_URL` berilmasa, development rejimida ma’lumotlar faqat xotirada turadi.

PostgreSQL bilan: `DATABASE_URL` ni belgilang, `npm run db:push` va `npm run db:seed` bajaring.

Tekshirish: `npx prisma generate`, `npm run lint`, `npm test`, `npm run build`.

Deploy va muhit o‘zgaruvchilari: [VERCEL.md](VERCEL.md). Rejalar: [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md).
