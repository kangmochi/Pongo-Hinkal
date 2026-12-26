export default function Home() {
  return (
    <main>
      <h1>Pongo API</h1>
      <p>Tahap 2: backend &amp; logic web. UI menyusul di Tahap 3.</p>
      <ul>
        <li>GET /api/health</li>
        <li>GET | POST /api/programs</li>
        <li>GET /api/programs/&lt;id&gt;</li>
        <li>GET | POST /api/programs/&lt;id&gt;/reports</li>
        <li>GET /api/reports, GET /api/reports/&lt;id&gt;</li>
        <li>PATCH /api/reports/&lt;id&gt;/triage (header x-actor-role)</li>
        <li>GET | POST /api/payouts, GET /api/payouts/&lt;id&gt;, POST /api/payouts/&lt;id&gt;/poll</li>
        <li>GET /api/audit?viewingKey=0x…</li>
      </ul>
    </main>
  );
}
