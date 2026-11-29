// Static markup of the sign-in (landing) page and the home screen; main.ts wires up the behaviour.

export const landingHtml = `
  <section class="card hero">
    <p class="eyebrow">For accountants and bookkeepers in Bulgaria</p>
    <h2 class="hero-title">Turn your clients' receipt photos into VAT-ready numbers</h2>
    <p class="lead">Import a month of fiscal receipt photos. Each one is read, checked and filed by client and month:
      store, EIK, date, total, VAT and line items.</p>
    <button class="big" id="signin">Sign in with Google</button>
    <p class="muted fine">Any Google account works. Your receipts are visible only to you.</p>
  </section>
  <h2 class="section-title">How it works</h2>
  <ol class="steps">
    <li class="card"><span class="step-icon" aria-hidden="true">🔒</span><b>Read on your computer</b>
      <p>In desktop Chrome, Gemini Nano reads the photo on your laptop. No cloud AI sees it.</p></li>
    <li class="card"><span class="step-icon" aria-hidden="true">✅</span><b>Checked, not trusted</b>
      <p>EIK checksum, date, VAT and item sums are verified. A result that fails is re-read in the cloud, unless Private
        mode keeps it on the laptop.</p></li>
    <li class="card"><span class="step-icon" aria-hidden="true">📊</span><b>Ready for the VAT return</b>
      <p>Total, VAT and net per client and month, with CSV export for Excel.</p></li>
  </ol>
  <p class="card note"><b>Works in any browser.</b> Where there is no on-device AI (phones, Safari, Firefox), receipts are
    read in the cloud. Every receipt shows where it was read, and why.</p>`;

export const homeHtml = `
  <div class="card" id="clients"><p class="muted">Loading clients…</p></div>
  <div id="main" hidden>
    <div class="card">
      <div class="actions">
        <button class="big" id="scan">📷 Scan receipt</button>
        <button class="big secondary" id="import">🗂 Import photos</button>
      </div>
      <p class="muted sample-hint">No receipt at hand? <button class="link" id="sample">Try a fictional sample receipt</button></p>
      <input id="file" type="file" accept="image/*" capture="environment" hidden />
      <input id="files" type="file" accept="image/*" multiple hidden />
      <div id="import-progress"></div>
    </div>
    <div class="card" id="device"></div>
    <div class="card" id="summary" hidden></div>
    <div id="list"><p class="muted">Loading…</p></div>
  </div>`;
