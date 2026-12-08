const SUPABASE_URL = 'https://xawpxbhglzhaibmcpwho.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhhd3B4YmhnbHpoYWlibWNwd2hvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzcxMTA4MTMsImV4cCI6MjA5MjY4NjgxM30.rin8K6vTWF_L-gCJKw1dyf0Vm2RoDvxcMSKSnClWy9E';

// Transactions are locked to their owner by RLS (auth.uid() = user_id), so an
// anonymous read returns nothing and every shared bill link 404s. This runs
// server-side on Vercel, so the service key can do the one lookup the customer
// asked for. It is read from the environment and never reaches the browser —
// do NOT move this into any client-side file.
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || '';
// Falls back to anon so a missing env var degrades to today's behaviour
// (a 404) rather than crashing the page.
const READ_KEY = SUPABASE_SERVICE_KEY || SUPABASE_ANON_KEY;

async function supabaseGet(path) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: {
      'apikey': READ_KEY,
      'Authorization': `Bearer ${READ_KEY}`,
    },
  });
  if (!res.ok) return null;
  return res.json();
}

async function supabasePost(path, body) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method: 'POST',
    headers: {
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) return null;
  return res.json();
}

// Money as the shop writes it: Indian grouping, two decimals (₹74,500.00).
function fmt(n, sym = '₹') {
  const v = Number(n) || 0;
  const s = Math.abs(v).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${v < 0 ? '−' : ''}${sym}${s}`;
}

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Code 128 (set B) bar widths for values 0-106: bar, space, bar, space…
const CODE128 = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

// A scannable Code 128 barcode of [text] as inline SVG, or '' when the text
// has a character set B can't carry.
function barcodeSvg(text) {
  const codes = [];
  for (const ch of String(text)) {
    const c = ch.charCodeAt(0);
    if (c < 32 || c > 126) return '';
    codes.push(c - 32);
  }
  if (!codes.length) return '';
  let check = 104;
  codes.forEach((v, i) => { check += v * (i + 1); });
  const seq = [104, ...codes, check % 103, 106];
  const quiet = 10;
  let x = quiet;
  const bars = [];
  for (const v of seq) {
    const widths = CODE128[v];
    for (let i = 0; i < widths.length; i++) {
      const w = Number(widths[i]);
      if (i % 2 === 0) bars.push(`<rect x="${x}" y="0" width="${w}" height="50"/>`);
      x += w;
    }
  }
  const total = x + quiet;
  return `<svg class="barcode" viewBox="0 0 ${total} 50" preserveAspectRatio="none" shape-rendering="crispEdges" style="width:${Math.min(total * 1.3, 300)}px" xmlns="http://www.w3.org/2000/svg" fill="currentColor">${bars.join('')}</svg>`;
}

const ICONS = {
  call: 'M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z',
  mail: 'M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z',
  share: 'M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92-1.31-2.92-2.92-2.92z',
  download: 'M5 20h14v-2H5v2zM19 9h-4V3H9v6H5l7 7 7-7z',
  rupee: 'M13.66 7c-.56-1.18-1.76-2-3.16-2H6V3h12v2h-3.26c.48.58.84 1.26 1.04 2H18v2h-2.02c-.25 2.8-2.61 5-5.48 5h-.73l6.73 7h-2.77L7 14v-2h3.5c1.76 0 3.22-1.3 3.46-3H6V7h7.66z',
};

function icon(name, cls) {
  return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="${ICONS[name]}"/></svg>`;
}

function renderHtml({ tx, settings, shortUid, branch }) {
  const sym = settings.currency_symbol || '₹';
  const storeName = escHtml(settings.store_name || 'BillCat Store');
  const storeAddress = escHtml(settings.store_address || '');
  const storePhone = escHtml(settings.store_phone || '');
  const storeEmail = escHtml(settings.store_email || '');
  const gstin = escHtml(settings.store_gstin || '');
  const upiId = escHtml(settings.store_upi_id || '');
  const taxLabel = escHtml(settings.tax_label || 'Tax');
  const logoUrl = settings.logo_url || '';

  const customerName = escHtml(tx.customer_name || '');
  const customerPhone = escHtml(tx.customer_phone || '');
  // The number the bill was issued under, as the app shows it; very old
  // bills without one fall back to the short id.
  const rawInvoiceNo = tx.invoice_number || tx.id.replace(/-/g, '').substring(0, 6).toUpperCase();
  const invoiceNo = escHtml(rawInvoiceNo);
  // Read in UTC, as before: the app stores the shop's own clock time, and the
  // server runs in UTC, so this gives back the time printed on the bill.
  const date = new Date(tx.created_at);
  const pad = (n) => String(n).padStart(2, '0');
  const h24 = date.getUTCHours();
  const dateStr = `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}/${date.getUTCFullYear()}`;
  const timeStr = `${pad(h24 % 12 || 12)}:${pad(date.getUTCMinutes())} ${h24 < 12 ? 'AM' : 'PM'}`;

  const items = Array.isArray(tx.items) ? tx.items : JSON.parse(tx.items || '[]');

  const itemRows = items.map(item => {
    const name = item.productName || item.name || '';
    const label = item.variantLabel ? `${name} (${item.variantLabel})` : name;
    const note = item.description || '';
    return `
      <li class="item">
        <div class="grid">
          <span class="item-name">${escHtml(label)}</span>
          <span class="num right">${fmt(item.price, sym)}</span>
          <span class="num center">${escHtml(item.quantity)}</span>
          <span class="item-amt right">${fmt(item.price * item.quantity, sym)}</span>
        </div>
        ${note ? `<div class="item-note">${escHtml(note)}</div>` : ''}
      </li>`;
  }).join('');

  const discount = Number(tx.discount_amount) || 0;
  const tax = Number(tx.tax_amount) || 0;
  const subtotal = Number(tx.subtotal) || 0;
  const total = Number(tx.total) || 0;
  const balanceDue = Number(tx.balance_due) || 0;
  const hybridCash = Number(tx.hybrid_cash) || 0;
  const hybridUpi = Number(tx.hybrid_upi) || 0;

  // Same test as the app's priceIncludesTax: whichever reading lands closer
  // to the recorded total is the one the bill was written under. Prices now
  // include the tax, so it sits inside the total; very old bills added it.
  const net = subtotal - discount;
  const taxIncluded = Math.abs(net - total) <= Math.abs(net + tax - total);
  const roundOff = total - (taxIncluded ? net : net + tax);

  const row = (label, value, cls = '') =>
    `<li class="row ${cls}"><span>${label}</span><span class="num">${value}</span></li>`;

  let payment = escHtml((tx.payment_method || 'Cash').toUpperCase());
  if (hybridCash > 0.005 || hybridUpi > 0.005) {
    payment += ` <span class="muted">(Cash ${fmt(hybridCash, sym)} + UPI ${fmt(hybridUpi, sym)})</span>`;
  }

  const barcode = barcodeSvg(rawInvoiceNo);

  // Pay Now opens Google Pay to the shop's UPI ID: for what is still owed on
  // a credit bill, else the bill total. Not shown without a UPI ID, or on a
  // bill with nothing to pay (a return).
  const payAmount = balanceDue > 0.005 ? balanceDue : total;
  const showPay = !!upiId && payAmount > 0.005;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="format-detection" content="telephone=no,email=no,address=no,date=no">
<title>Invoice ${invoiceNo} — ${storeName}</title>
<link href="https://fonts.googleapis.com/css2?family=Lato:wght@400;700&family=Spline+Sans+Mono:wght@400;500&family=Ubuntu:wght@700&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Lato',sans-serif;background:#fff;color:#171D14;-webkit-font-smoothing:antialiased}
main{max-width:390px;min-height:100vh;margin:0 auto;background:#fff;display:flex;flex-direction:column;justify-content:space-between}
@media (min-width:420px){body{background:#F0F6E7;padding:16px 0}main{min-height:0;box-shadow:0 4px 20px -4px rgba(23,29,20,.12);border-radius:8px;overflow:hidden}}
ul{list-style:none}
.px{padding-left:16px;padding-right:16px}
.num,.mono{font-variant-numeric:tabular-nums}
.mono{font-family:'Spline Sans Mono',monospace}
.right{text-align:right}.center{text-align:center}
.muted{color:#404A39}
.lbl{font-size:10px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:#404A39}
header{padding-top:16px;padding-bottom:12px;display:flex;flex-direction:column;align-items:center;text-align:center;gap:2px}
.logo{height:64px;max-width:176px;object-fit:contain;margin-bottom:4px}
.store-name{font-size:18px;font-weight:700;line-height:24px}
a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important;pointer-events:none}
.store-sub{font-size:11px;color:#404A39;line-height:1.35}
.contacts{display:flex;flex-wrap:wrap;justify-content:center;gap:2px 12px;padding-top:2px;font-size:11px;color:#404A39}
.contacts span{display:inline-flex;align-items:center;gap:4px}
.ic{width:12px;height:12px;color:#1D6D00;flex-shrink:0}
.gst{display:inline-flex;align-items:center;gap:4px;padding-top:2px;font-size:11px}
.card{background:#F0F6E7;border:1px solid rgba(191,202,181,.4);border-radius:8px;padding:12px;display:flex;flex-direction:column;gap:8px}
.to{padding-bottom:8px;border-bottom:1px solid rgba(191,202,181,.4);display:flex;flex-direction:column;gap:2px}
.kv{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:11px}
.cust{font-size:12px;font-weight:700}
.grid{display:grid;grid-template-columns:1.75fr 1fr .55fr 1fr;gap:8px;align-items:baseline}
.thead{padding-top:6px;padding-bottom:6px;background:#F0F6E7;border-top:1px solid rgba(191,202,181,.4);border-bottom:1px solid rgba(191,202,181,.4)}
.items .item{padding:10px 0;display:flex;flex-direction:column;gap:2px}
.items .item+.item{border-top:1px solid rgba(191,202,181,.4)}
.item-name{font-size:12px;font-weight:700;line-height:1.35;word-break:break-word}
.item-amt{font-size:12px;font-weight:700;font-variant-numeric:tabular-nums}
.grid .num{font-size:11px}
.item-note{font-family:'Spline Sans Mono',monospace;font-size:10px;color:#404A39;word-break:break-all}
.dash{border-top:1px dashed #BFCAB5}
.totals{padding-top:4px;padding-bottom:12px;display:flex;flex-direction:column;gap:8px}
.rows{display:flex;flex-direction:column;gap:4px;padding-top:2px}
.row{display:flex;align-items:center;justify-content:space-between;font-size:11px}
.row span:first-child{color:#404A39}
.row.disc .num{color:#1D6D00;font-weight:700}
.row.due .num,.row.due span:first-child{color:#BA1A1A;font-weight:700}
.row.grand{align-items:baseline;padding-top:8px;margin-top:4px;border-top:1px solid rgba(191,202,181,.5)}
.row.grand span:first-child{font-size:14px;font-weight:700;color:#171D14}
.row.grand .num{font-family:'Ubuntu',sans-serif;font-size:18px;font-weight:700}
.row.pay span:last-child{font-weight:700;color:#171D14;text-align:right}
.bc{padding-bottom:12px;display:flex;flex-direction:column;align-items:center;gap:6px}
.bc-in{display:flex;flex-direction:column;align-items:center;gap:4px;padding-top:4px}
.barcode{height:44px;max-width:100%;color:#171D14}
.bc-no{font-size:10px;color:#404A39}
footer{display:flex;flex-direction:column}
.accent{height:4px;background:#74D652}
.powered{padding:12px 16px 8px;display:flex;flex-direction:column;align-items:center;gap:2px;text-decoration:none}
.powered span{font-size:9px;font-weight:700;letter-spacing:.3px;color:#404A39}
.powered img{height:16px;width:auto}
.actions{position:sticky;bottom:0;background:rgba(255,255,255,.95);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px);border-top:1px solid rgba(191,202,181,.4);padding:8px 16px;display:flex;gap:8px;z-index:20}
.btn{flex:1;height:36px;border-radius:4px;font-family:'Lato',sans-serif;font-size:12px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;gap:6px;cursor:pointer}
.btn .ic{width:15px;height:15px}
.btn-share{background:#fff;color:#171D14;border:1px solid rgba(191,202,181,.6)}
.btn-dl{background:#1D6D00;color:#fff;border:0}
.btn-dl .ic{color:#fff}
.btn-dl.alt{background:#fff;color:#1D6D00;border:1px solid #1D6D00}
.btn-dl.alt .ic{color:#1D6D00}
.btn-pay{background:#1D6D00;color:#fff;border:0;text-decoration:none}
.btn-pay .ic{color:#fff}
@media print{body{background:#fff;padding:0}main{box-shadow:none;max-width:none}.actions{display:none}}
</style>
</head>
<body>
<main>
  <div>
    <header class="px">
      ${logoUrl ? `<img class="logo" src="${escHtml(logoUrl)}" alt="${storeName}">` : ''}
      <h1 class="store-name">${storeName}</h1>
      ${storeAddress ? `<p class="store-sub">${storeAddress}</p>` : ''}
      ${(storePhone || storeEmail) ? `
      <div class="contacts">
        ${storePhone ? `<span>${icon('call', 'ic')}<span class="num">${storePhone}</span></span>` : ''}
        ${storeEmail ? `<span>${icon('mail', 'ic')}<span>${storeEmail}</span></span>` : ''}
      </div>` : ''}
      ${gstin ? `<div class="gst"><span class="lbl">GST:</span><span class="mono">${gstin}</span></div>` : ''}
    </header>

    <section class="px" style="padding-bottom:12px">
      <article class="card">
        ${(customerName || customerPhone) ? `
        <div class="to">
          <h2 class="lbl">Invoice To:</h2>
          <div class="kv">
            <span class="cust">${customerName}</span>
            ${customerPhone ? `<span class="mono muted">${customerPhone}</span>` : ''}
          </div>
        </div>` : ''}
        <div style="display:flex;flex-direction:column;gap:2px">
          <div class="kv"><span class="lbl">Invoice No:</span><span class="mono" style="font-weight:500">${invoiceNo}</span></div>
          <div class="kv"><span class="lbl">Date &amp; Time:</span><span class="num">${dateStr} - ${timeStr}</span></div>
        </div>
      </article>
    </section>

    <section>
      <div class="px grid thead">
        <span class="lbl">Item</span>
        <span class="lbl right">Price</span>
        <span class="lbl center">Qty</span>
        <span class="lbl right">Net.Amt</span>
      </div>
      <ul class="px items">${itemRows}</ul>
    </section>

    <section class="px totals">
      <div class="dash"></div>
      <ul class="rows">
        ${row('Sub Total', fmt(subtotal, sym))}
        ${discount > 0.005 ? row('Discount', `−${fmt(discount, sym)}`, 'disc') : ''}
        ${tax > 0.005 ? row(taxIncluded ? `${taxLabel} (included)` : taxLabel, taxIncluded ? fmt(tax, sym) : `+${fmt(tax, sym)}`) : ''}
        ${Math.abs(roundOff) >= 0.005 ? row('Round Off', `${roundOff > 0 ? '+' : ''}${fmt(roundOff, sym)}`) : ''}
        ${row('Total Amount', fmt(total, sym), 'grand')}
        ${balanceDue > 0.005 ? row('Paid', fmt(total - balanceDue, sym)) + row('Balance Due', fmt(balanceDue, sym), 'due') : ''}
        <li class="row pay"><span>Payment Method</span><span>${payment}</span></li>
      </ul>
    </section>

    ${barcode ? `
    <section class="px bc">
      <div class="dash" style="width:100%"></div>
      <div class="bc-in" aria-label="Invoice barcode ${invoiceNo}">
        ${barcode}
        <span class="mono bc-no">${invoiceNo}</span>
      </div>
    </section>` : ''}
  </div>

  <footer>
    <div class="accent" aria-hidden="true"></div>
    <a class="powered" href="https://billcat.in">
      <span>Powered By</span>
      <img src="https://billcat.in/images/billcat-wordmark.png" alt="BillCat">
    </a>
  </footer>

  <div class="actions">
    <button type="button" class="btn btn-share" id="share">${icon('share', 'ic')}<span>Share</span></button>
    <button type="button" class="btn btn-dl${showPay ? ' alt' : ''}" onclick="window.print()">${icon('download', 'ic')}<span>${showPay ? 'Download' : 'Download Bill'}</span></button>
    ${showPay ? `<a class="btn btn-pay" id="pay" href="#" data-pa="${upiId}" data-pn="${storeName}" data-am="${payAmount.toFixed(2)}" data-tn="Invoice ${invoiceNo}">${icon('rupee', 'ic')}<span>Pay Now</span></a>` : ''}
  </div>
</main>
<script>
var pay = document.getElementById('pay');
if (pay) pay.addEventListener('click', function (e) {
  e.preventDefault();
  var d = pay.dataset;
  var q = 'pa=' + encodeURIComponent(d.pa) + '&pn=' + encodeURIComponent(d.pn) +
    '&am=' + d.am + '&cu=INR&tn=' + encodeURIComponent(d.tn);
  var ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) {
    location.href = 'gpay://upi/pay?' + q;
  } else if (/Android/i.test(ua)) {
    location.href = 'intent://pay?' + q +
      '#Intent;scheme=upi;package=com.google.android.apps.nbu.paisa.user;end';
  } else {
    alert('Open this bill on your phone to pay with Google Pay.');
  }
});
document.getElementById('share').addEventListener('click', async function () {
  var data = { title: document.title, url: location.href };
  if (navigator.share) {
    try { await navigator.share(data); } catch (e) {}
    return;
  }
  try {
    await navigator.clipboard.writeText(location.href);
    alert('Bill link copied');
  } catch (e) {
    prompt('Copy this bill link', location.href);
  }
});
</script>
</body>
</html>`;
}

export default async function handler(req, res) {
  const slug = req.query.slug || req.query.uid;
  if (!slug) return res.status(400).send('Missing parameters');
  // This handler now reads with the service key, which bypasses RLS. Pin the
  // slug to the shape BillCat generates (uid + branch + bill, hex-ish) so it
  // can only ever be used to fetch one invoice by its link token.
  if (!/^[a-z0-9]{6,32}$/i.test(slug)) {
    return res.status(404).send(notFoundHtml());
  }

  try {
    // Direct lookup by site_link column — single exact match
    const rows = await supabaseGet(
      `transactions?site_link=eq.${encodeURIComponent(slug.toLowerCase())}&select=*&limit=1`
    );

    const tx = (rows && rows[0]) || null;
    if (!tx) return res.status(404).send(notFoundHtml());

    // Fetch store settings
    const settingsRows = await supabaseGet(
      `user_settings?user_id=eq.${encodeURIComponent(tx.user_id)}&select=*&limit=1`
    );
    const settings = (settingsRows && settingsRows[0]) || {};

    const html = renderHtml({ tx, settings });

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.send(html);
  } catch (e) {
    res.status(500).send(`Error: ${e.message}`);
  }
}

function notFoundHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Invoice Not Found — BillCat</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Inter',sans-serif;background:#f6faff;color:#141d23;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;text-align:center}
.logo{font-size:32px;font-weight:800;color:#006e25;margin-bottom:32px}
h1{font-size:72px;font-weight:800;color:#006e25;line-height:1;margin-bottom:8px}
h2{font-size:20px;font-weight:600;color:#141d23;margin-bottom:12px}
p{font-size:15px;color:#6e7b6b;margin-bottom:32px}
a{background:#006e25;color:#fff;padding:12px 28px;border-radius:8px;font-size:14px;font-weight:700;text-decoration:none}
</style>
</head>
<body>
  <div class="logo">BillCat</div>
  <h1>404</h1>
  <h2>Invoice not found</h2>
  <p>This invoice doesn't exist or hasn't been synced yet.</p>
  <a href="/">Go Home</a>
</body>
</html>`;
}
