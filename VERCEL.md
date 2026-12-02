# Vercel deployment

1. Vercel’da **Add New → Project → Import Git Repository** orqali `asadbekistamov99-hash/BSMISPORTTURNIR` repository’sini tanlang.
2. Framework preset: **Next.js**. Build command: `npm run build`. The build applies the Prisma schema before compiling. Output directory: default.
3. Environment Variables qo‘shing:

```text
DATABASE_URL=PostgreSQL connection string
AUTH_SECRET=uzun-random-secret
NEXTAUTH_URL=https://your-project.vercel.app
```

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
