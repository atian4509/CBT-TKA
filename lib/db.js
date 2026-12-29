/* Pengganti Apps Script: database, cache, lock, utilitas */
const crypto = require('crypto');
const HDR = {
  Akun_Siswa: ['NISN', 'Nama', 'Kelas', 'Username', 'HashPassword', 'Status', 'Email', 'Sekolah'],
  Akun_Staf: ['ID', 'Nama', 'Peran', 'Mapel', 'Username', 'HashPassword'],
  Sesi_Login: ['Token', 'IDPengguna', 'Peran', 'Login', 'Kedaluwarsa'],
  Bank_Soal: ['ID_Soal', 'Mapel', 'Pertanyaan', 'A', 'B', 'C', 'D', 'E', 'Kunci', 'Bobot', 'URL_Gambar', 'Kategori', 'PoinA', 'PoinB', 'PoinC', 'PoinD', 'PoinE'],
  Sesi_Ujian: ['ID_Sesi', 'Mapel', 'Kelas', 'Token', 'Durasi', 'Mulai', 'Selesai', 'Status', 'AcakSoal', 'AcakOpsi'],
  Log_Jawaban: ['ID_Sesi', 'NISN', 'ID_Soal', 'Jawaban', 'Ragu', 'WaktuSimpan'],
  Log_Pelanggaran: ['ID_Sesi', 'NISN', 'Nama', 'Jenis', 'Waktu'],
  Rekap_Nilai: ['ID_Sesi', 'NISN', 'Nama', 'JumlahBenar', 'Nilai', 'WaktuMulai', 'WaktuSelesai', 'Status', 'NilaiTWK', 'NilaiTIU', 'NilaiTKP']
};
// Tipe kolom non-teks: n = desimal, i = bulat, l = bigint (milidetik), b = boolean. Kolom lain = teks.
var SB_TYPES = {
  Bank_Soal: { Bobot: 'n', PoinA: 'n', PoinB: 'n', PoinC: 'n', PoinD: 'n', PoinE: 'n' },
  Sesi_Ujian: { Durasi: 'i', AcakSoal: 'b', AcakOpsi: 'b' },
  Log_Jawaban: { Ragu: 'i', WaktuSimpan: 'l' },
  Log_Pelanggaran: { Waktu: 'l' },
  Rekap_Nilai: { JumlahBenar: 'i', Nilai: 'n', WaktuMulai: 'l', WaktuSelesai: 'l', NilaiTWK: 'n', NilaiTIU: 'n', NilaiTKP: 'n' }
};
// Kolom angka yang wajib terisi di database: bila kosong/tak terbaca di Sheets lama, pakai nilai bawaan ini.
var SB_DEFAULT = { Bank_Soal: { Bobot: 5 }, Sesi_Ujian: { Durasi: 90 }, Rekap_Nilai: { JumlahBenar: 0 }, Log_Jawaban: { Ragu: 0 } };
var SB_PK = {
  Akun_Siswa: ['NISN'], Akun_Staf: ['ID'], Sesi_Login: ['Token'], Bank_Soal: ['ID_Soal'], Sesi_Ujian: ['ID_Sesi'],
  Log_Jawaban: ['ID_Sesi', 'NISN', 'ID_Soal'], Log_Pelanggaran: ['_urut'], Rekap_Nilai: ['ID_Sesi', 'NISN']
};
var SB_URUTAN_MIGRASI = ['Akun_Siswa', 'Akun_Staf', 'Bank_Soal', 'Sesi_Ujian', 'Rekap_Nilai', 'Log_Jawaban', 'Log_Pelanggaran', 'Sesi_Login'];

function sbPk_(name) { return SB_PK[name]; }
/** dari DB → bentuk seperti Sheets dulu: null → '' ; _urut dibuang kecuali diminta */
function sbIn_(r, keepUrut) { var o = {}; Object.keys(r).forEach(function (k) { if (k === '_urut' && !keepUrut) return; o[k] = r[k] == null ? '' : r[k]; }); return o; }
function sbNum_(v) { if (v === '' || v === null || v === undefined) return null; var n = typeof v === 'number' ? v : Number(String(v).replace(',', '.').replace(/[^\d.eE+-]/g, '')); return isFinite(n) ? n : null; } // "1,5" → 1.5
function sbMs_(v) { if (v === '' || v === null || v === undefined) return null; if (v instanceof Date) return v.getTime(); var n = sbNum_(v); return n === null ? null : Math.round(n); }
/** ke DB: hanya kolom skema; konversi tipe; '' → null untuk angka */
function sbOut_(name, o) {
  var typ = SB_TYPES[name] || {}, r = {};
  HDR[name].forEach(function (c) {
    if (!(c in o) || o[c] === undefined) return; var v = o[c], t = typ[c];
    if (t === 'n') r[c] = sbNum_(v);
    else if (t === 'i') { var n = sbNum_(v); r[c] = n === null ? null : Math.round(n); }
    else if (t === 'l') r[c] = sbMs_(v);
    else if (t === 'b') r[c] = v === true || /^(true|ya|1)$/i.test(String(v).trim());
    else r[c] = v === null ? '' : v instanceof Date ? v.toISOString() : String(v);
    if (r[c] === null && SB_DEFAULT[name] && c in SB_DEFAULT[name]) r[c] = SB_DEFAULT[name][c];
  });
  return r;
}
function sbCols_(rows) { var u = {}; rows.forEach(function (r) { Object.keys(r).forEach(function (k) { u[k] = 1; }); }); return Object.keys(u); }
function sbInList_(a) { return '(' + a.map(function (v) { return '"' + String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'; }).join(',') + ')'; }
/** pola LIKE aman: _ dan % dianggap huruf biasa */
function sbLike_(s) { return String(s).replace(/[\\%_]/g, '\\$&'); }
/** {kol: nilai} eq · {kol: [a,b]} in · {kol: {gte:x, ilike:y, not:'is.null'}} */
function sbFilter_(f) {
  var q = []; Object.keys(f || {}).forEach(function (c) { var v = f[c];
    if (v instanceof Array) q.push(c + '=in.' + encodeURIComponent(sbInList_(v)));
    else if (v && typeof v === 'object') Object.keys(v).forEach(function (op) { q.push(c + '=' + op + '.' + encodeURIComponent(String(v[op]))); });
    else q.push(c + '=eq.' + encodeURIComponent(String(v == null ? '' : v)));
  });
  return q.join('&');
}

const env = k => { const v = process.env[k]; if (!v) throw new Error('Environment Variable ' + k + ' belum diisi di Vercel.'); return v.trim(); };
function cekKunci(key) { // hanya kunci rahasia yang boleh; kunci anon/publishable ditolak database
  let peran = '';
  try { peran = JSON.parse(Buffer.from(key.split('.')[1], 'base64url')).role; } catch (e) {}
  if (key.startsWith('sb_publishable_') || (peran && peran !== 'service_role'))
    throw new Error('SUPABASE_SERVICE_KEY salah: yang terisi kunci publik (anon). Ganti dengan kunci service_role di Vercel, lalu Redeploy.');
}
async function req(method, path, body, prefer) {
  const key = env('SUPABASE_SERVICE_KEY'), h = { apikey: key, 'Content-Type': 'application/json' };
  cekKunci(key);
  if (!key.startsWith('sb_')) h.Authorization = 'Bearer ' + key;
  if (prefer) h.Prefer = prefer;
  const r = await fetch(env('SUPABASE_URL').replace(/\/+$/, '') + '/rest/v1/' + path, { method, headers: h, body: body && JSON.stringify(body) });
  const text = await r.text();
  if (!r.ok) throw Object.assign(new Error('Database (' + r.status + '): ' + text.slice(0, 200)), { status: r.status });
  return { text, range: r.headers.get('content-range') || '' };
}
const where = f => f && Object.keys(f).length ? sbFilter_(f) : '';
const MEM = new Map(), TTL = 30000;
function ingat(k, buat) {
  const h = MEM.get(k); if (h && h.sampai > Date.now()) return h.p;
  const p = buat(); MEM.set(k, { p, sampai: Date.now() + TTL });
  p.then(v => { if (v === null) MEM.delete(k); }, () => MEM.delete(k));
  if (MEM.size > 2000) MEM.delete(MEM.keys().next().value);
  return p;
}
const lupa = name => { for (const k of MEM.keys()) if (k.startsWith('t:' + name + ':')) MEM.delete(k); };
const DB = {
  query(name, filt, opts) {
    if (!opts && (name === 'Bank_Soal' || name === 'Sesi_Ujian')) return ingat('t:' + name + ':' + JSON.stringify(filt || {}), () => DB.ambil(name, filt));
    return DB.ambil(name, filt, opts);
  },
  async ambil(name, filt, opts = {}) {
    const cols = (opts.cols || HDR[name]).slice(); if (opts.urut) cols.unshift('_urut');
    const base = name + '?select=' + cols.join(',') + (where(filt) && '&' + where(filt)) + '&order=_urut.asc';
    let rows = [], page;
    do {
      page = JSON.parse((await req('GET', base + '&limit=' + (opts.limit || 1000) + '&offset=' + rows.length)).text);
      rows = rows.concat(page);
    } while (!opts.limit && page.length === 1000);
    return rows.map(r => sbIn_(r, opts.urut));
  },
  async find(name, col, val) { return val ? (await DB.query(name, { [col]: String(val) }, { limit: 1 }))[0] || null : null; },
  async count(name) { return Number((await req('GET', name + '?select=_urut&limit=1', null, 'count=exact')).range.split('/')[1]) || 0; },
  async insert(name, objs, mode) {
    const rows = (objs || []).map(o => sbOut_(name, o));
    for (let i = 0; i < rows.length; i += 500) {
      const part = rows.slice(i, i + 500); let q = '?columns=' + sbCols_(part).join(','), pref = 'return=minimal,missing=default';
      if (mode) { q += '&on_conflict=' + sbPk_(name).join(','); pref += ',resolution=' + (mode === 'merge' ? 'merge-duplicates' : 'ignore-duplicates'); }
      await req('POST', name + q, part, pref);
    }
    lupa(name);
  },
  async update(name, filt, patch) { if (!where(filt)) throw new Error('Update tanpa filter ditolak.'); await req('PATCH', name + '?' + where(filt), sbOut_(name, patch)); lupa(name); },
  async del(name, filt) { if (!where(filt)) throw new Error('Hapus tanpa filter ditolak.'); await req('DELETE', name + '?' + where(filt)); lupa(name); }
};
const eq = k => 'k=eq.' + encodeURIComponent(k);
const diingat = k => k === 'CFG' || k.startsWith('s_');
const cache = {
  get(k) { return diingat(k) ? ingat('c:' + k, () => cache.baca(k)) : cache.baca(k); },
  async baca(k) { const r = JSON.parse((await req('GET', 'Cache?select=v&' + eq(k) + '&or=(exp.eq.0,exp.gt.' + Date.now() + ')')).text); return r[0] ? r[0].v : null; },
  async put(k, v, ttl) { MEM.delete('c:' + k); if (Math.random() < 0.01) await req('DELETE', 'Cache?exp=gt.0&exp=lt.' + Date.now()); await req('POST', 'Cache?on_conflict=k', { k, v, exp: ttl ? Date.now() + ttl * 1000 : 0 }, 'resolution=merge-duplicates'); },
  async remove(k) { MEM.delete('c:' + k); await req('DELETE', 'Cache?' + eq(k)); },
  async removeAll(list) { for (const k of list) await cache.remove(k); }
};
async function locked(fn, nama = 'global') {
  const k = 'lock_' + nama;
  for (let i = 0; i < 40; i++) {
    try { await req('POST', 'Cache', { k, v: '1', exp: Date.now() + 15000 }); }
    catch (e) {
      if (e.status !== 409) throw e;
      await req('DELETE', 'Cache?' + eq(k) + '&exp=lt.' + Date.now());
      await new Promise(r => setTimeout(r, 100 + Math.random() * 200)); continue;
    }
    try { return await fn(); } finally { await cache.remove(k); }
  }
  throw new Error('Server sibuk, coba lagi.');
}
const Utilities = {
  DigestAlgorithm: { SHA_256: 'sha256', MD5: 'md5' }, Charset: { UTF_8: 'utf8' },
  computeDigest: (alg, x) => [...crypto.createHash(alg).update(String(x), 'utf8').digest()],
  getUuid: () => crypto.randomUUID(),
  formatDate(d, tz, f) { const [y, M, D, h, m] = new Date(d.getTime() + 25200000).toISOString().split(/[-T:]/); return f.replace('yyyy', y).replace('MM', M).replace('dd', D).replace('HH', h).replace('mm', m); }
};
module.exports = { DB, C: () => cache, Utilities, locked, sbLike_ };
