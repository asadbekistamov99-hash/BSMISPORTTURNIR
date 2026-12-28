# Deployment

Node 22 va PostgreSQL 15+. Avval `npm run db:push` va `npm run db:seed`, keyin `npm run build` va `npm start`. Majburiy o‘zgaruvchilar [VERCEL.md](VERCEL.md) da.

Docker: `AUTH_SECRET` ni belgilab `docker compose up --build` bajaring. Baza sxemasi avtomatik qo‘llanmaydi: `npm run db:push` ni alohida ishga tushiring.

`firestore.rules` alohida deploy qilinadi; `main` ga merge uni yangilamaydi.
