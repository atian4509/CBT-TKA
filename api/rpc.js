const { jalankan } = require('../lib/core');
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method !== 'POST') return res.status(200).json(await jalankan());
    const p = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    res.status(200).json(await jalankan(p.fn || '?', p.args));
  } catch (e) { res.status(200).json({ success: false, data: null, message: e.message }); }
};
