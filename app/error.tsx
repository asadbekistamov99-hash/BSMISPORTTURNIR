'use client';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="load-error" role="alert">
      <h1>Sahifa yuklanmadi</h1>
      <p>Hozir ma’lumotlar bazasi javob bermayapti. Birozdan keyin urinib ko‘ring.</p>
      <button type="button" onClick={reset}>
        Qayta urinish
      </button>
    </main>
  );
}
