const axios = require('axios');
const cheerio = require('cheerio');

// ===== GeneratorEmail Core (minimal untuk serverless) =====
const gen = {
  cookies: new Map(),
  _cachedDomains: [],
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

  async getActiveDomains() {
    if (this._cachedDomains.length > 0) return this._cachedDomains;
    try {
      const res = await axios.get('https://generator.email/api/domains.php', {
        headers: this._getHeaders({ 'X-Requested-With': 'XMLHttpRequest', 'Referer': 'https://generator.email/' }),
        timeout: this.timeout,
        validateStatus: () => true
      });
      if (res.status === 200 && Array.isArray(res.data) && res.data.length > 0) {
        const domains = res.data.map(d => (typeof d === 'object' ? (d.ascii || d.display) : d)).filter(Boolean).map(d => d.trim().toLowerCase());
        this._cachedDomains = domains;
        return domains;
      }
    } catch (_) {}
    const fallback = ['fboxmail.com', 'cunan.store', 'sds-awe.top', 'mengundang.live', 'kintil.buzz', 'ketua.id'];
    this._cachedDomains = fallback;
    return fallback;
  },

  async generateEmail(username = null) {
    const domains = await this.getActiveDomains();
    const domain = domains[Math.floor(Math.random() * domains.length)] || 'fboxmail.com';
    const user = username ? username.replace(/[^a-zA-Z0-9_.-]/g, '').toLowerCase() : `user_${Math.random().toString(36).substring(2, 10)}`;
    return `${user}@${domain}`.toLowerCase();
  }
};

module.exports = async (req, res) => {
  const { username } = req.query;
  try {
    const email = await gen.generateEmail(username);
    res.status(200).json({ success: true, email });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};
