// Counts a download from billcat.in, then hands over the file.
//
// vercel.json sends /downloads/BillCat-Setup.exe and /downloads/BillCat.dmg
// here first (only when the URL has no ?dl). This saves one row in Supabase's
// website_downloads table, which BillCat Miles reads, then redirects to the
// same file with ?dl=1 so Vercel serves the file in public/downloads as
// before. Counting is best-effort: the download never waits on Supabase for
// more than two seconds and never fails because of it.

const SUPABASE_URL = 'https://xawpxbhglzhaibmcpwho.supabase.co';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || '';

const FILES = {
  windows: '/downloads/BillCat-Setup.exe',
  mac: '/downloads/BillCat.dmg',
};

// Crawlers, link previews in chat apps and scripts are not people
// downloading the app.
const NOT_A_PERSON =
  /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|slack|discord|skype|curl|wget|python|java\/|go-http|okhttp|axios|node-fetch|headless|lighthouse/i;

async function record(platform, country) {
  if (!SUPABASE_SERVICE_KEY) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/website_downloads`, {
      method: 'POST',
      headers: {
        'apikey': SUPABASE_SERVICE_KEY,
        'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': 'return=minimal',
      },
      body: JSON.stringify({ platform, country }),
      signal: controller.signal,
    });
  } catch (e) {
    // Not counted, but the download goes ahead.
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req, res) {
  const platform = Object.hasOwn(FILES, req.query.p) ? req.query.p : null;
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (!platform) {
    res.redirect(302, '/download');
    return;
  }

  const userAgent = String(req.headers['user-agent'] || '');
  // A download manager resuming or splitting a file asks for later byte
  // ranges: only a request from the start counts as a new download.
  const range = String(req.headers['range'] || '');
  const isNewDownload =
    req.method === 'GET' &&
    userAgent !== '' &&
    !NOT_A_PERSON.test(userAgent) &&
    (range === '' || /^bytes=0-/.test(range));

  if (isNewDownload) {
    const country = String(req.headers['x-vercel-ip-country'] || '')
      .slice(0, 2)
      .toUpperCase();
    await record(platform, /^[A-Z]{2}$/.test(country) ? country : null);
  }

  // 302, never cached: every visit must pass through here to be counted.
  res.redirect(302, `${FILES[platform]}?dl=1`);
}
