const axios = require('axios');
const cheerio = require('cheerio');

// core sama, kita tambahin fungsi readMessage
const gen = {
  cookies: new Map(),
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
  timeout: 15000,

  _getHeaders(extra = {}) {
    const headers = { 'User-Agent': this.userAgent, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9,id;q=0.8', ...extra };
    if (this.cookies.size) {
      headers['Cookie'] = Array.from(this.cookies.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
    }
    return headers;
  },
  _updateCookies(headers) {
    if (!headers || !headers['set-cookie']) return;
    const cookies = Array.isArray(headers['set-cookie']) ? headers['set-cookie'] : [headers['set-cookie']];
    for (const c of cookies) {
      const parts = c.split(';')[0].split('=');
      if (parts.length >= 2) this.cookies.set(parts[0].trim(), parts.slice(1).join('=').trim());
    }
  },

  async readMessage(email, linkOrMsgId) {
    const [user, domain] = email.split('@');
    const link = linkOrMsgId.replace(/^\//, '');
    const url = link.startsWith(domain) ? `https://generator.email/${link}` : `https://generator.email/${domain}/${user}/${link}`;
    this.cookies.set('inbox_ctx', encodeURIComponent(`${domain}/${user}/${link}`));
    this.cookies.set('surl', `${domain}/${user}`);
    this.cookies.set('embx', encodeURIComponent(JSON.stringify([email])));
    const res = await axios.get(url, {
      headers: this._getHeaders({ 'Referer': 'https://generator.email/inbox1/' }),
      timeout: this.timeout,
      validateStatus: () => true
    });
    this._updateCookies(res.headers);
    if (res.status !== 200) return { error: 'Failed to load message' };
    const $ = cheerio.load(res.data);
    let sender = '', subject = '', date = '';
    const head = $('#mail-summary-head').text() || '';
    for (const line of head.split('\n')) {
      const l = line.toLowerCase();
      if (l.includes('from:') || l.includes('dari:')) sender = line.replace(/^(from|dari):\s*/i, '').trim();
      else if (l.includes('subject:') || l.includes('subjek:')) subject = line.replace(/^(subject|subjek):\s*/i, '').trim();
      else if (l.includes('date:') || l.includes('tanggal:') || l.includes('received:')) date = line.replace(/^(date|tanggal|received):\s*/i, '').trim();
    }
    const bodyContainer = $('div.mess_bodiyy, div[class*="mess_bod"], div.user_mess_content, #email_content, #mail-summary-body').first();
    bodyContainer.find('script, style, ins, button, iframe, .adsbygoogle, .mesg-row, .mailsrc-panel, .tooltip-container').remove();
    const rawHtml = bodyContainer.html() || '';
    const bodyText = bodyContainer.text().replace(/\n\s*\n/g, '\n').trim();
    // extract OTP
    let otp = extractOtp(bodyText, rawHtml);
    // extract verification link
    const links = extractLinks(rawHtml);
    return { email, from: sender, subject, date, otp, verification_link: links.primary, body: rawHtml };
  }
};

function extractOtp(text, html) {
  const combined = text || '';
  let m = combined.match(/\b([0-9]{3})[- ]([0-9]{3})\b/);
  if (m) return m[1] + m[2];
  m = combined.match(/(?:kode\s*verifikasi|verification\s*code|security\s*code|confirmation\s*code|kode\s*keamanan|auth\s*code|passcode|kode\s*otp|otp|pin|code|kode)(?:(?:\s+[a-zA-Z]+){0,4})?\s*(?:adalah|is|:|:=|-|\s)\s*\b([0-9]{4,8})\b/i);
  if (m) return m[1];
  m = combined.match(/(?:use\s*code|masukkan\s*kode|gunakan\s*kode|enter\s*(?:verification\s*)?code)\s*(?:adalah|is|:|:=|-|\s)?\s*\b([0-9]{4,8})\b/i);
  if (m) return m[1];
  if (html) {
    const $ = cheerio.load(html);
    let found = null;
    $('b, strong, h1, h2, h3, td, span, font').each((_, el) => {
      const t = $(el).text().trim();
      if (/^[0-9]{4,8}$/.test(t) && !/^(19\d\d|20[2-3]\d)$/.test(t)) { found = t; return false; }
      if (/^[0-9]{3}[- ][0-9]{3}$/.test(t)) { found = t.replace(/[- ]/, ''); return false; }
    });
    if (found) return found;
  }
  m = combined.match(/\b([0-9]{6})\b/);
  if (m) return m[1];
  return null;
}

function extractLinks(html) {
  if (!html) return { primary: null, all: [] };
  const $ = cheerio.load(html);
  const links = [];
  const actionKw = ['verify', 'verifikasi', 'confirm', 'konfirmasi', 'activate', 'aktifkan', 'click here', 'klik di sini', 'log in', 'masuk', 'login', 'reset password', 'complete registration', 'get started', 'join', 'accept', 'approve'];
  const ignoreKw = ['unsubscribe', 'privacy policy', 'terms', 'facebook', 'twitter', 'instagram', 'linkedin', 'youtube', 'help center', 'contact us', 'support', 'preferences', 'settings', 'android', 'ios'];
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href') || '';
    if (!href.startsWith('http://') && !href.startsWith('https://')) return;
    const text = $(el).text().trim().toLowerCase();
    const hrefLower = href.toLowerCase();
    if (ignoreKw.some(k => text.includes(k) || hrefLower.includes(k))) return;
    let score = 0;
    for (const kw of actionKw) {
      if (text.includes(kw)) score += 15;
      if (hrefLower.includes(kw)) score += 5;
    }
    if (/token=|code=|key=|verify|activate|confirmation|auth\/links|auth_action/i.test(hrefLower)) score += 10;
    if (!links.some(l => l.url === href)) links.push({ text: $(el).text().trim(), url: href, score });
  });
  links.sort((a, b) => b.score - a.score);
  return { primary: links.length > 0 ? links[0].url : null, all: links };
}

module.exports = async (req, res) => {
  const { email, link } = req.body;
  if (!email || !link) return res.status(400).json({ success: false, error: 'Email and link required' });
  try {
    const result = await gen.readMessage(email, link);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};
