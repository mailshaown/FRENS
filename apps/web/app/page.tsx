import { FRENS_BRAND } from '@frens/ui';

export default function FrensHomePage() {
  return (
    <main style={{ maxWidth: 960, margin: '0 auto', padding: '2rem' }}>
      <h1 className="font-display" style={{ fontSize: '3rem' }}>
        {FRENS_BRAND.wordmark}
      </h1>
      <p
        className="font-display"
        style={{ fontSize: '1.35rem', color: FRENS_BRAND.colors.digitalViolet }}
      >
        {FRENS_BRAND.taglinePrimary} — {FRENS_BRAND.taglineSecondary}
      </p>
      <p style={{ color: 'var(--text-secondary)', marginTop: '0.75rem' }}>
        {FRENS_BRAND.philosophy}
      </p>
    </main>
  );
}
