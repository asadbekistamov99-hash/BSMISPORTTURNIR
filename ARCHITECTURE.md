# Arxitektura

Next.js App Router (sahifalar va Route Handlers) + Prisma/PostgreSQL. Admin va ishtirokchi sessiyalari — HMAC bilan imzolangan cookie (`lib/session.ts`); admin ruxsatlari rol, alohida ruxsatlar va sport doirasi bo‘yicha serverda tekshiriladi. Sportchi kabineti, jamoalar va takliflar Firebase Auth/Firestore’da saqlanadi (`firestore.rules`).

Turnir setkasi `Tournament.rules.bracket` JSON maydonida turadi. Xabarnomalar server xotirasida turadi va qayta ishga tushganda yo‘qoladi. Realtime yo‘q: sahifa xabarnomalarni har 20 soniyada so‘raydi.
