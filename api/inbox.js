const axios = require('axios');
const cheerio = require('cheerio');

// ===== Core (sama kayak generate, tapi ditambah fungsi inbox) =====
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

  async checkInbox(email) {
    const [user, domain] = email.split('@');
    this.cookies.set('inbox_ctx', encodeURIComponent(`${domain}/${user}/`));
    this.cookies.set('surl', `${domain}/${user}`);
    this.cookies.set('embx', encodeURIComponent(JSON.stringify([email])));
    const res = await axios.get('https://generator.email/inbox1/', {
      headers: this._getHeaders({ 'Referer': 'https://generator.email/' }),
      timeout: this.timeout,
      validateStatus: () => true
    });
    this._updateCookies(res.headers);
    if (res.status !== 200) return { error: 'Failed to load inbox' };
    const $ = cheerio.load(res.data);
    const messages = [];
    $('#email-table .list-group-item').each((_, el) => {
      const item = $(el);
      const from = item.find('[class*="from_div"]').text().trim();
      const subject = item.find('[class*="subj_div"]').text().trim();
      const date = item.find('[class*="time_div"]').text().trim();
      const onclick = item.attr('onclick') || '';
      const linkMatch = onclick.match(/loadInboxClientSide\(['"](.*?)['"]\)/);
      const link = linkMatch ? linkMatch[1] : '';
      messages.push({ from, subject, date, link });
    });
    return { email, total: messages.length, messages };
  },

  async readMessage(email, linkOrMsgId) {
    // nanti dipakai di /read
  }
};

module.exports = async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ success: false, error: 'Email required' });
  try {
    const result = await gen.checkInbox(email);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};
