import { GameEmbed } from '@game/component';

export default function HomePage() {
  return (
    <main
      style={{
        minHeight: '100vh',
        padding: 28,
        display: 'grid',
        gap: 20,
        background:
          'radial-gradient(circle at top, rgba(255,255,255,0.05) 0, rgba(255,255,255,0.00) 28%), #000'
      }}
    >
      <section style={{ display: 'grid', gap: 10 }}>
        <p
          style={{
            opacity: 0.72,
            marginBottom: 0,
            fontSize: 11,
            textTransform: 'uppercase',
            letterSpacing: '0.18em',
            fontFamily: 'SFMono-Regular, Menlo, Monaco, Consolas, monospace'
          }}
        >
          Grid-based discrete aggregation / masterplanning interface
        </p>
        <h1 style={{ margin: 0, fontSize: 42, fontWeight: 500, lineHeight: 1.05 }}>
          Scaffold / vertical / habitation grammar
        </h1>
        <p style={{ maxWidth: 920, lineHeight: 1.7, opacity: 0.82, fontSize: 16 }}>
          A spatial aggregation sandbox inspired by dark masterplanning drawings: infrastructural branches, vertical transitions,
          and habitation grafts assembling across a controlled grid. The interface should feel halfway between an atlas,
          a systems diagram, and a coded design instrument.
        </p>
      </section>

      <section>
        <GameEmbed />
      </section>
    </main>
  );
}
