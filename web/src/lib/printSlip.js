// Prints one or more referral slips (from GET /referrals/:id/slip) as a clean A5-ish page.
// Opens a new window with self-contained HTML, so it prints the same from any page.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const when = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true }) : '');

function slipHtml(s, patient, fromShop) {
  // "Azithral 500" + "500 mg" would read "Azithral 500 500 mg": add the strength only when the name lacks its number.
  const brand = (s.medicine && s.medicine.brandName) || '';
  const strength = (s.medicine && s.medicine.strength) || '';
  const num = (strength.match(/\d+(\.\d+)?/) || [''])[0];
  const med = num && brand.includes(num) ? brand : [brand, strength].filter(Boolean).join(' ');
  return `<section class="slip">
    <header><span class="rx">Rx</span><span>Dosely referral slip</span></header>
    <p class="label">Request number</p>
    <p class="reqno">${esc(s.requestNo)}</p>
    ${patient ? `<p class="label">Patient</p><p class="big">${esc(patient)}</p>` : ''}
    <p class="label">Collect</p>
    <p class="big">${esc(s.quantity)} × ${esc(med)}</p>
    <p class="label">At</p>
    <p class="big">${esc(s.shopName)}</p>
    <p>${esc(s.address)}</p>
    ${s.holdUntil ? `<p class="hold">Held for you until <b>${esc(when(s.holdUntil))}</b></p>` : ''}
    <footer>Show this slip at the shop. They may ask for the last 5 digits of your phone.${fromShop ? `<br>Referred by ${esc(fromShop)}.` : ''}</footer>
  </section>`;
}

/** slips: [{ slip, patient, fromShop }]. Returns false if the browser blocked the window. */
export function printSlips(slips) {
  const w = window.open('', '_blank', 'width=560,height=760');
  if (!w) return false;
  w.document.open();
  w.document.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Dosely referral slip</title>
<style>
  @page { size: A5; margin: 12mm; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 16px; font: 15px/1.45 'Atkinson Hyperlegible', system-ui, -apple-system, 'Segoe UI', sans-serif; color: #13203B; }
  .slip { border: 1.5px dashed #9AA3B2; border-radius: 10px; padding: 20px 22px; margin: 0 0 18px; page-break-inside: avoid; }
  .slip + .slip { page-break-before: always; }
  header { display: flex; align-items: baseline; gap: 12px; padding-bottom: 10px; margin-bottom: 12px; border-bottom: 1.5px dashed #D6DBE3; font-size: 13px; color: #5A6478; }
  .rx { font-size: 24px; font-weight: 700; font-style: italic; color: #2340B5; }
  .label { margin: 12px 0 0; font-size: 12px; color: #5A6478; }
  .reqno { margin: 2px 0 0; font-size: 30px; font-weight: 700; letter-spacing: 0.02em; font-variant-numeric: tabular-nums; }
  .big { margin: 2px 0 0; font-size: 19px; font-weight: 700; }
  p { margin: 2px 0 0; }
  .hold { margin-top: 14px; padding: 8px 12px; border-left: 3px solid #157347; background: #E6F4EC; }
  footer { margin-top: 16px; font-size: 13px; color: #5A6478; }
  @media print { body { padding: 0; } }
</style></head><body>
${slips.map((x) => slipHtml(x.slip, x.patient, x.fromShop)).join('\n')}
<script>window.addEventListener('load', () => { window.focus(); window.print(); });</script>
</body></html>`);
  w.document.close();
  return true;
}
