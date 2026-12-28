# Vercel deployment

1. Vercel’da **Add New → Project → Import Git Repository** orqali `asadbekistamov99-hash/BSMISPORTTURNIR` repository’sini tanlang.
2. Framework preset: **Next.js**. Build command: `npm run build`. Build faqat Prisma client yaratadi, baza sxemasini o‘zgartirmaydi. Output directory: default.
3. Environment Variables qo‘shing:

```text
DATABASE_URL=PostgreSQL connection string
AUTH_SECRET=uzun-random-secret
ADMIN_LOGIN=bosh admin logini
ADMIN_PASSWORD=kuchli parol
```

`AUTH_SECRET` bo‘lmasa sessiyalar har server nusxasida bekor bo‘ladi. `ADMIN_LOGIN`/`ADMIN_PASSWORD` bo‘lmasa, saytga birinchi kirgan odam bosh admin hisobini yaratib olishi mumkin.

4. Deploy bosing.

Deploydan keyin tekshiring:

- `/` — public bosh sahifa
- `/admin` — admin UI
- `/api/health` — `{ "ok": true }`
- `/api/sports` — sport ro‘yxati

`DATABASE_URL` bo‘lmasa frontend build qilinadi, ammo `/api/tournaments`, `/api/registrations` va `/api/draw` database ulanishisiz ishlamaydi. Production database uchun Prisma migration/seed alohida ishga tushiriladi:

```bash
npx prisma generate
npx prisma db push
npm run db:seed
```
