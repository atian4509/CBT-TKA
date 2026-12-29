/* Logika ujian TKA (dipakai oleh api/rpc.js) */
const { DB, C, Utilities, locked, sbLike_ } = require('./db');
/** CBT CORE — Backend v4.0 · format TKA (PG, PG Kompleks, Benar/Salah · nilai 0-100 · Supabase).
 * Jalankan SQL dulu, lalu ganti Kode.gs dan Deploy > New version. Contoh: siswa 0000000001/891024 · admin STF-ADM-01/admin123 · guru STF-TCH-02/guru123 */
const APP_NAME = 'CBT Core', FOLDER_NAME = 'Folder_CBT_Core', SS_NAME = 'DB_CBT_Core';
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
// Catatan istilah: tabel Akun_Siswa = PESERTA (kolom NISN = Nomor Peserta, Kelas = Instansi); Bank_Soal.Mapel = PAKET soal.
const KAT = ['PG', 'PGK', 'BS']; // pilihan ganda, PG kompleks, benar/salah
const TAMPIL = { // urutan & pilihan kolom yang ditampilkan ke admin/operator
  Akun_Siswa: ['NISN', 'Nama', 'Sekolah', 'Kelas', 'Status'],
  Bank_Soal: ['ID_Soal', 'Mapel', 'Kategori', 'Pertanyaan', 'A', 'B', 'C', 'D', 'E', 'Kunci', 'Bobot'],
  Rekap_Nilai: ['ID_Sesi', 'NISN', 'Nama', 'Nilai', 'Hasil', 'JumlahBenar', 'Status', 'WaktuMulai', 'WaktuSelesai']
};

// ── Helper dasar ──
function resp(ok, data, msg) { return { success: ok, data: data, message: msg }; }
// ── REST API: semua aksi lewat POST {fn, args}; hanya fungsi di whitelist yang bisa dipanggil ──
const API = { doLogin, doLogout, cekToken, mulaiUjian, simpan, selesai, dashboard, tabel, bukaUlang, acakToken, importSiswa, importSoal, tambahGuru, lapor, bukaKunci, tambahSiswa, editGuru, simpanSesi, statusSesi, hapus, hapusSemuaSoal, getPengaturan, simpanPengaturan, gantiSandi, bersihkanCache, tambahSoal, infoDaftar, daftarPeserta, resetPeserta, hapusHasil };
function hash(pw) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, process.env.SALT + pw)
    .map(b => ('0' + (b < 0 ? b + 256 : b).toString(16)).slice(-2)).join('');
}
const cached = async n => await DB.query(n);
const soalMapel = async mapel => await DB.query('Bank_Soal', { Mapel: mapel });
const md5hex = x => String(x);
const inval = () => {};
function shuf(a, seed) { a = a.slice(); let x = seed || 1; for (let i = a.length - 1; i > 0; i--) { x = (x * 1103515245 + 12345) & 0x7fffffff; const j = x % (i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function seedOf(s) { let h = 0; String(s).split('').forEach(c => h = (h * 31 + c.charCodeAt(0)) & 0x7fffffff); return h; }
const isOn = v => v === true || String(v).toUpperCase() === 'TRUE';
const katOf = q => { const x = String(q.Kategori || '').toUpperCase(); return KAT.indexOf(x) > -1 ? x : 'PG'; };
function pg() { const c = cfg(); return { memadai: Number(c.memadai), baik: Number(c.baik), istimewa: Number(c.istimewa) }; }
function predikat(n) { const g = pg(); n = Number(n) || 0; return n >= g.istimewa ? 'Istimewa' : n >= g.baik ? 'Baik' : n >= g.memadai ? 'Memadai' : 'Kurang'; }
/**
 * Jadwal sesi: kolom Mulai/Selesai berisi 'yyyy-MM-dd HH:mm' dalam WIB. Kosong = tanpa batas.
 * Peserta baru hanya boleh memulai di dalam jadwal; peserta yang sudah mulai tetap boleh melanjutkan sampai durasinya habis.
 */
const JADWAL_RE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})$/;
function jadwalMs_(s) {
  const m = JADWAL_RE.exec(String(s == null ? '' : s).trim()); if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3], h = +m[4], mi = +m[5], u = new Date(Date.UTC(y, mo - 1, d, h, mi));
  if (u.getUTCFullYear() !== y || u.getUTCMonth() !== mo - 1 || u.getUTCDate() !== d || h > 23 || mi > 59) return null; // tolak tanggal tak nyata (mis. 31 Feb)
  return u.getTime() - 7 * 3600000; // WIB = UTC+7
}
const jadwalTxt_ = ms => Utilities.formatDate(new Date(ms), 'Asia/Jakarta', 'dd/MM/yyyy HH:mm') + ' WIB';
function cekJadwal_(s) { // '' bila boleh mulai, selain itu pesan penolakan
  const a = jadwalMs_(s.Mulai), b = jadwalMs_(s.Selesai), now = Date.now();
  if (a !== null && now < a) return 'Sesi belum dimulai. Jadwal mulai: ' + jadwalTxt_(a) + '.';
  if (b !== null && now > b) return 'Sesi sudah berakhir pada ' + jadwalTxt_(b) + '.';
  return '';
}
async function getRekap(id, nisn) { const r = await DB.query('Rekap_Nilai', { ID_Sesi: id, NISN: String(nisn) }, { limit: 1 }); return r[0] || null; }

// ── Autentikasi (sesi di CacheService, tidak berubah) ──
async function auth(t, roles) {
  const c = await C().get('s_' + t);
  if (!c) throw new Error('Sesi berakhir, silakan login ulang.');
  const u = JSON.parse(c);
  if (roles && roles.indexOf(u.peran) < 0) throw new Error('Akses ditolak.');
  return u;
}
async function doLogin(un, pw, tipe) {
  try {
    un = String(un || '').trim().toLowerCase(); pw = String(pw || '');
    if (!un || !pw) return resp(false, null, 'Isi semua kolom.');
    const sis = tipe === 'siswa';
    const gagal = Number(await C().get('try_' + un) || 0);
    if (gagal >= 10) return resp(false, null, 'Terlalu banyak percobaan. Coba lagi 10 menit lagi.');
    const awal = String(process.env.ADMIN_PASSWORD || '');
    if (!sis && awal.length >= 8 && await DB.count('Akun_Staf') === 0) await DB.insert('Akun_Staf', [{ ID: 'STF-ADM-01', Nama: 'Admin', Peran: 'Admin', Mapel: '-', Username: 'STF-ADM-01', HashPassword: hash(awal) }], 'ignore');
    // cari langsung di database (tanpa memuat seluruh tabel); huruf besar/kecil diabaikan seperti dulu
    // siswa boleh masuk dengan NISN/username ATAU email yang didaftarkan
    const kolom = 'Username'; // siswa: Username = NISN
    const u = (await DB.query(sis ? 'Akun_Siswa' : 'Akun_Staf', { [kolom]: { ilike: sbLike_(un) } })).find(r => String(r[kolom]).toLowerCase() === un);
    if (!u || u.HashPassword !== hash(pw) || (sis && u.Status !== 'Aktif')) await C().put('try_' + un, String(gagal + 1), 600);
    if (!u || u.HashPassword !== hash(pw) || (sis && u.Status !== 'Aktif')) return resp(false, null, (sis ? 'NISN' : 'Username') + ' atau kata sandi salah, atau akun nonaktif.');
    const user = sis ? { id: String(u.NISN), nama: u.Nama, peran: 'Siswa', kelas: u.Kelas, sekolah: u.Sekolah } : { id: u.ID, nama: u.Nama, peran: u.Peran, mapel: u.Mapel };
    const tok = Utilities.getUuid();
    await C().put('s_' + tok, JSON.stringify(user), 21600);
    try { await DB.insert('Sesi_Login', [{ Token: tok, IDPengguna: user.id, Peran: user.peran, Login: new Date().toISOString(), Kedaluwarsa: new Date(Date.now() + 21600000).toISOString() }]); } catch (e) { Logger.log('Catatan login gagal: ' + e.message); }
    return resp(true, { token: tok, user: user }, 'Login berhasil.');
  } catch (e) { return resp(false, null, e.message); }
}
async function doLogout(t) { try { await C().remove('s_' + t); return resp(true, null, 'OK'); } catch (e) { return resp(false, null, e.message); } }

// ── Siswa: token → mulai → simpan → selesai ──
async function cekToken(t, kode) {
  try {
    const u = await auth(t, ['Siswa']); kode = String(kode || '').trim().toUpperCase();
    const s = (await cached('Sesi_Ujian', 60)).find(r => String(r.Token).toUpperCase() === kode && r.Status === 'Aktif');
    if (!s) return resp(false, null, 'Token tidak valid atau sesi tidak aktif.');
    // Kolom Kelas pada sesi = instansi yang diizinkan (kosong atau * = semua peserta)
    const izin = String(s.Kelas).split(',').map(x => x.trim()).filter(Boolean);
    if (izin.length && izin.indexOf('*') < 0 && izin.indexOf(u.kelas) < 0) return resp(false, null, 'Token ini bukan untuk kelas Anda.');
    const rk = await getRekap(s.ID_Sesi, u.id);
    if (rk && rk.Status === 'Selesai') return resp(false, null, 'Anda sudah menyelesaikan ujian ini.');
    if (!(rk && rk.Status === 'Mengerjakan')) { const j = cekJadwal_(s); if (j) return resp(false, null, j); } // peserta yang sudah mulai boleh melanjutkan
    const soal = await soalMapel(s.Mapel), kom = { PG: 0, PGK: 0, BS: 0 }; soal.forEach(q => kom[katOf(q)]++);
    return resp(true, { idSesi: s.ID_Sesi, mapel: s.Mapel, durasi: s.Durasi, jumlah: soal.length, komposisi: kom, mulai: s.Mulai, selesai: s.Selesai }, 'Token valid.');
  } catch (e) { return resp(false, null, e.message); }
}
// ── Jawaban disangga di CacheService (cepat, tanpa lock); ditulis ke database sekali saat selesai ──
const aKey = (id, n) => 'a_' + id + '_' + n, rKey = (id, n) => 'r_' + id + '_' + n;
async function getMulai(id, u) {
  const c = await C().get(rKey(id, u.id)); if (c) return Number(c);
  const rk = await getRekap(id, u.id);
  if (rk && rk.Status === 'Mengerjakan') { await C().put(rKey(id, u.id), String(rk.WaktuMulai), 21600); return Number(rk.WaktuMulai); }
  return 0;
}
async function getJw(id, u) {
  const c = await C().get(aKey(id, u.id)); if (c) return JSON.parse(c);
  const jw = {}; (await DB.query('Log_Jawaban', { ID_Sesi: id, NISN: u.id })).forEach(r => jw[r.ID_Soal] = { j: r.Jawaban, r: r.Ragu == 1 });
  return jw;
}
async function mulaiUjian(t, id) {
  try {
    const u = await auth(t, ['Siswa']), s = (await cached('Sesi_Ujian', 60)).find(r => r.ID_Sesi === id && r.Status === 'Aktif');
    if (!s) return resp(false, null, 'Sesi tidak aktif.');
    if (await C().get(lKey(id, u.id))) return resp(true, { terkunci: true }, 'Ujian terkunci.');
    let m = await getMulai(id, u);
    if (!m) {
      const rk = await getRekap(id, u.id);
      if (rk && rk.Status === 'Selesai') return resp(false, null, 'Ujian sudah diselesaikan.');
      if (!rk) { const j = cekJadwal_(s); if (j) return resp(false, null, j); } // mulai baru hanya di dalam jadwal sesi
      m = rk ? Number(rk.WaktuMulai) : Date.now(); await C().put(rKey(id, u.id), String(m), 21600);
      // 'ignore': bila dua permintaan masuk bersamaan, baris pertama yang dipakai (tidak ada baris ganda)
      if (!rk) { await DB.insert('Rekap_Nilai', [{ ID_Sesi: id, NISN: u.id, Nama: u.nama, JumlahBenar: 0, Nilai: '', WaktuMulai: m, WaktuSelesai: '', Status: 'Mengerjakan' }], 'ignore'); await C().remove('dash'); }
    }
    const sisa = Math.floor(Number(s.Durasi) * 60 - (Date.now() - m) / 1000);
    if (sisa <= 0) return resp(true, { selesai: true, hasil: await finish(u, s) }, 'Waktu habis.');
    let soal = await soalMapel(s.Mapel);
    if (isOn(s.AcakSoal)) soal = shuf(soal, seedOf(u.id + id));
    const out = soal.map(q => { // kunci jawaban TIDAK dikirim ke browser
      let ks = ['A', 'B', 'C', 'D', 'E'].filter(k => String(q[k]).length);
      if (isOn(s.AcakOpsi)) ks = shuf(ks, seedOf(u.id + q.ID_Soal));
      return { id: q.ID_Soal, teks: q.Pertanyaan, img: q.URL_Gambar || '', kat: katOf(q), opsi: ks.map(k => ({ k: k, t: String(q[k]) })) };
    });
    return resp(true, { soal: out, jawaban: await getJw(id, u), sisa: sisa }, 'OK');
  } catch (e) { return resp(false, null, e.message); }
}
async function simpan(t, id, batch) {
  try {
    const u = await auth(t, ['Siswa']);
    if (!Array.isArray(batch) || batch.length > 200) return resp(false, null, 'Data tidak valid.');
    const s = (await cached('Sesi_Ujian', 60)).find(r => r.ID_Sesi === id);
    if (!s) return resp(false, null, 'Ujian tidak aktif.');
    const [m, kunci, jw] = await Promise.all([getMulai(id, u), C().get(lKey(id, u.id)), getJw(id, u)]);
    if (!m) return resp(false, null, 'Ujian tidak aktif.');
    if (kunci) return resp(false, null, 'Ujian terkunci. Hubungi pengawas.');
    if (Date.now() - m > Number(s.Durasi) * 60000 + 30000) return resp(false, null, 'Waktu ujian habis.');
    batch.forEach(b => { jw[String(b.id)] = { j: /^[A-E](:[BS])?(,[A-E](:[BS])?){0,4}$/.test(b.j) ? String(b.j) : '', r: !!b.r }; });
    await C().put(aKey(id, u.id), JSON.stringify(jw), 21600);
    return resp(true, null, 'Tersimpan.');
  } catch (e) { return resp(false, null, e.message); }
}
function benarkah(q, j) { // dinilai benar hanya bila seluruh jawaban tepat
  if (!j) return false;
  const kunci = String(q.Kunci).toUpperCase().replace(/\s/g, '').split(',');
  const urut = x => x.split(',').sort().join(',');
  if (katOf(q) !== 'BS') return urut(j) === urut(kunci.join(','));
  return urut(j) === urut(['A', 'B', 'C', 'D', 'E'].filter(k => String(q[k]).length).map((k, i) => k + ':' + kunci[i]).join(','));
}
async function nilai(id, nisn, mapel, jw) { // hanya di server
  const soal = await soalMapel(mapel); let benar = 0, skor = 0, maks = 0;
  soal.forEach(q => { const b = Number(q.Bobot) || 1; maks += b; if (benarkah(q, jw[q.ID_Soal] && jw[q.ID_Soal].j)) { benar++; skor += b; } });
  return { nilai: maks ? Math.round(skor / maks * 10000) / 100 : 0, benar: benar, total: soal.length, mapel: mapel };
}
async function finish(u, s) { // penilaian di luar lock; lock hanya untuk penulisan ke database
  const jw = await getJw(s.ID_Sesi, u), h = await nilai(s.ID_Sesi, u.id, s.Mapel, jw);
  await locked(async () => {
    const rk = await getRekap(s.ID_Sesi, u.id);
    if (!rk || rk.Status === 'Selesai') return;
    const now = Date.now();
    const log = Object.keys(jw).map(q => ({ ID_Sesi: s.ID_Sesi, NISN: u.id, ID_Soal: q, Jawaban: jw[q].j, Ragu: jw[q].r ? 1 : 0, WaktuSimpan: now }));
    await DB.insert('Log_Jawaban', log, 'merge'); // 'merge': aman bila penyerahan diulang
    await DB.update('Rekap_Nilai', { ID_Sesi: s.ID_Sesi, NISN: u.id }, { JumlahBenar: h.benar, Nilai: h.nilai, WaktuMulai: rk.WaktuMulai, WaktuSelesai: now, Status: 'Selesai' });
    await C().remove(rKey(s.ID_Sesi, u.id)); await C().remove('dash');
  }, 'f_' + s.ID_Sesi + '_' + u.id);
  return Object.assign(h, { pg: pg(), predikat: predikat(h.nilai) });
}
async function selesai(t, id) {
  try {
    const u = await auth(t, ['Siswa']), s = (await cached('Sesi_Ujian', 60)).find(r => r.ID_Sesi === id);
    return s ? resp(true, await finish(u, s), 'Ujian diserahkan.') : resp(false, null, 'Sesi tidak ditemukan.');
  } catch (e) { return resp(false, null, e.message); }
}

// ── Guru/Admin ──
async function dashboard(t) { // cache 10 detik: aman untuk polling banyak guru
  try {
    await auth(t, ['Admin', 'Guru']); const h = await C().get('dash'); if (h) return resp(true, JSON.parse(h), 'OK');
    const r = await dashboardRaw(t); if (r.success) await C().put('dash', JSON.stringify(r.data), 10); return r;
  } catch (e) { return resp(false, null, e.message); }
}
async function dashboardRaw(t) {
  try {
    await auth(t, ['Admin', 'Guru']);
    const sis = await DB.query('Akun_Siswa', { Status: 'Aktif' }, { cols: ['NISN', 'Sekolah', 'Kelas'] }), rk = await DB.query('Rekap_Nilai');
    const sel = rk.filter(r => r.Status === 'Selesai'), started = {}, info = {}, kat = { Kurang: 0, Memadai: 0, Baik: 0, Istimewa: 0 };
    rk.forEach(r => started[String(r.NISN)] = 1); sis.forEach(s => info[String(s.NISN)] = s); sel.forEach(r => kat[predikat(r.Nilai)]++);
    const hari = [0, 0, 0, 0, 0, 0, 0]; rk.forEach(r => { if (r.WaktuMulai) hari[(new Date(Number(r.WaktuMulai) + 25200000).getUTCDay() + 6) % 7]++; });
    return resp(true, {
      total: sis.length, selesai: sel.length, rata: sel.length ? Math.round(sel.reduce((a, r) => a + (Number(r.Nilai) || 0), 0) / sel.length * 10) / 10 : 0,
      kat: kat, mengerjakan: rk.filter(r => r.Status === 'Mengerjakan').length, belum: sis.filter(s => !started[String(s.NISN)]).length, pg: pg(), hari: hari,
      recent: rk.slice(-8).reverse().map(r => { const i = info[String(r.NISN)] || {}; return { nisn: r.NISN, nama: r.Nama, sekolah: i.Sekolah || '-', kelas: i.Kelas || '-', status: r.Status === 'Selesai' ? predikat(r.Nilai) : r.Status, nilai: r.Nilai }; })
    }, 'OK');
  } catch (e) { return resp(false, null, e.message); }
}
const fmtWaktu = (c, x) => /^Waktu/.test(c) && typeof x === 'number' ? Utilities.formatDate(new Date(x), 'Asia/Jakarta', 'dd/MM HH:mm') : x;
async function tabel(t, n) {
  try {
    const u = await auth(t, ['Admin', 'Guru']), map = { pelanggaran: 'Log_Pelanggaran', guru: 'Akun_Staf', siswa: 'Akun_Siswa', sesi: 'Sesi_Ujian', soal: 'Bank_Soal', rekap: 'Rekap_Nilai' };
    if (!map[n]) return resp(false, null, 'Tabel tidak dikenal.');
    if ((n === 'siswa' || n === 'guru') && u.peran !== 'Admin') return resp(false, null, 'Akses ditolak.');
    const nm = map[n], cols = (TAMPIL[nm] || HDR[nm]).filter(c => c !== 'HashPassword'), dbCols = cols.filter(c => c !== 'Hasil');
    const info = {}; if (nm === 'Rekap_Nilai') (await DB.query('Akun_Siswa', null, { cols: ['NISN', 'Sekolah', 'Kelas'] })).forEach(r => info[String(r.NISN)] = r);
    let filt = null, kosong = false;
    if (u.peran === 'Guru' && n !== 'siswa') { // operator hanya paket miliknya
      if (n === 'rekap' || n === 'pelanggaran') {
        const ids = (await cached('Sesi_Ujian')).filter(s => s.Mapel === u.mapel).map(s => s.ID_Sesi);
        if (ids.length) filt = { ID_Sesi: ids }; else kosong = true;
      } else filt = { Mapel: u.mapel };
    }
    const data = kosong ? [] : await DB.query(nm, filt, { cols: dbCols });
    const extra = nm === 'Rekap_Nilai' ? ['Sekolah', 'Kelas'] : [];
    return resp(true, { cols: cols.concat(extra), rows: data.map(r => {
      if (nm === 'Rekap_Nilai') r.Hasil = r.Status === 'Selesai' ? predikat(r.Nilai) : '';
      return cols.map(c => fmtWaktu(c, r[c])).concat(extra.map(c => (info[String(r.NISN)] || {})[c] || ''));
    }) }, 'OK');
  } catch (e) { return resp(false, null, e.message); }
}
/**
 * Membersihkan hasil ujian satu peserta pada satu sesi agar ia bisa mengerjakan dari awal.
 * Dipakai oleh Reset (catatan pelanggaran dipertahankan sebagai arsip) dan Hapus (catatan pelanggaran ikut dihapus).
 * Operator hanya boleh pada sesi yang paketnya miliknya. Penulisan dilindungi lock.
 */
async function bersihPeserta_(u, id, nisn, hapusLog) {
  id = sv(id); nisn = sv(nisn);
  if (!id || !nisn) return resp(false, null, 'Sesi dan peserta wajib diisi.');
  const s = await DB.find('Sesi_Ujian', 'ID_Sesi', id);
  if (u.peran === 'Guru' && (!s || s.Mapel !== u.mapel)) return resp(false, null, 'Akses ditolak: sesi ini bukan paket Anda.');
  return await locked(async () => {
    const rk = await getRekap(id, nisn);
    if (!rk) return resp(false, null, 'Data peserta pada sesi ini tidak ditemukan (mungkin sudah direset).');
    await DB.del('Rekap_Nilai', { ID_Sesi: id, NISN: nisn });
    await DB.del('Log_Jawaban', { ID_Sesi: id, NISN: nisn });
    if (hapusLog) await DB.del('Log_Pelanggaran', { ID_Sesi: id, NISN: nisn });
    // bersihkan sangga: jawaban sementara, waktu mulai, hitungan pelanggaran, dan status kunci
    for (const f of [aKey, rKey, vKey, lKey]) await C().remove(f(id, nisn)); await C().remove('dash');
    const info = s && s.Status !== 'Aktif' ? ' Catatan: sesi sedang ' + s.Status + ', aktifkan dulu agar peserta dapat masuk.' : '';
    return resp(true, null, (hapusLog ? 'Hasil dan catatan pelanggaran peserta ' : 'Hasil peserta ') + nisn + (hapusLog ? ' dihapus.' : ' direset.') + ' Peserta dapat mengerjakan ulang dengan token sesi.' + info);
  });
}
async function resetPeserta(t, id, nisn) { try { return await bersihPeserta_(await auth(t, ['Admin', 'Guru']), id, nisn, false); } catch (e) { return resp(false, null, e.message); } }
async function hapusHasil(t, id, nisn) { try { return await bersihPeserta_(await auth(t, ['Admin', 'Guru']), id, nisn, true); } catch (e) { return resp(false, null, e.message); } }
async function bukaUlang(t, id, nisn) { return await resetPeserta(t, id, nisn); } // nama lama dipertahankan agar frontend lama tetap jalan
const genToken = () => { const cs = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let k = ''; for (let i = 0; i < 6; i++) k += cs[Math.floor(Math.random() * cs.length)]; return k; };
async function acakToken(t, id) {
  try {
    await auth(t, ['Admin', 'Guru']);
    return await locked(async () => {
      if (!await DB.find('Sesi_Ujian', 'ID_Sesi', id)) return resp(false, null, 'Sesi tidak ditemukan.');
      const k = genToken(); await DB.update('Sesi_Ujian', { ID_Sesi: id }, { Token: k }); inval('Sesi_Ujian');
      return resp(true, { token: k }, 'Token baru: ' + k);
    });
  } catch (e) { return resp(false, null, e.message); }
}

// ── Impor massal & akun guru ──
const nk = o => { const r = {}; Object.keys(o).forEach(x => r[String(x).toLowerCase().replace(/[\s_()]/g, '')] = o[x]); return r; };
const sv = v => v == null ? '' : String(v).trim();
async function importSiswa(t, list) {
  try {
    await auth(t, ['Admin']);
    if (!Array.isArray(list) || !list.length || list.length > 1000) return resp(false, null, 'Data kosong atau lebih dari 1000 baris.');
    return await locked(async () => {
      const ada = {}; (await DB.query('Akun_Siswa', null, { cols: ['NISN'] })).forEach(r => ada[String(r.NISN)] = 1);
      const add = [], cred = [], galat = []; let skip = 0;
      list.forEach((o, i) => {
        const r = nk(o), n = sv(r.nisn), nama = sv(r.nama), sek = sv(r.asalsekolah || r.sekolah), kls = sv(r.kelas);
        if (!NISN_RE.test(n) || !nama || !sek || !kls) { galat.push('Baris ' + (i + 2) + ': NISN 10 digit, Nama, Asal Sekolah, Kelas wajib'); return; }
        if (ada[n]) { skip++; return; } ada[n] = 1;
        let pw = sv(r.password); if (!pw) { pw = String(Math.floor(100000 + Math.random() * 900000)); cred.push({ NISN: n, Nama: nama, Sekolah: sek, Kelas: kls, PIN: pw }); }
        add.push(barisSiswa(n, nama, sek, kls, hash(pw)));
      });
      await DB.insert('Akun_Siswa', add, 'ignore'); await C().remove('dash');
      return resp(true, { ditambah: add.length, dilewati: skip, galat: galat.slice(0, 5), kredensial: cred }, add.length + ' peserta ditambahkan.');
    });
  } catch (e) { return resp(false, null, e.message); }
}
function rakitSoal(r, u) {
  const kat = sv(r.kategori).toUpperCase() || 'PG', kunci = sv(r.kunci).toUpperCase().replace(/\s/g, ''), k = kunci.split(','), isi = r.op.filter(x => x).length;
  if (KAT.indexOf(kat) < 0) return { err: 'Bentuk soal harus PG, PGK, atau BS.' };
  if (!r.mapel || !r.teks) return { err: 'Mata uji dan Pertanyaan wajib diisi.' };
  if (u.peran === 'Guru' && r.mapel !== u.mapel) return { err: 'bukan mata uji Anda (' + u.mapel + ')' };
  if (isi < 2 || r.op.slice(0, isi).some(x => !x)) return { err: 'minimal 2 pilihan/pernyataan, diisi berurutan dari A' };
  if (r.url && !/^https?:\/\//i.test(r.url)) return { err: 'URL gambar harus diawali http:// atau https://' };
  const sah = x => x.length === 1 && 'ABCDE'.indexOf(x) > -1 && r.op['ABCDE'.indexOf(x)];
  if (kat === 'BS') { if (k.length !== isi || k.some(x => x !== 'B' && x !== 'S')) return { err: 'kunci BS harus B/S sebanyak pernyataan, mis. B,S,B' }; }
  else if (!k.every(sah) || new Set(k).size !== k.length || (kat === 'PG' ? k.length !== 1 : k.length < 2)) return { err: 'kunci tidak valid (PG: satu huruf; PGK: minimal dua, mis. A,C)' };
  const b = r.bobot === '' ? 1 : Number(r.bobot); if (!(b > 0 && b <= 100)) return { err: 'bobot harus lebih dari 0 dan maksimal 100' };
  return { row: { ID_Soal: r.id, Mapel: r.mapel, Kategori: kat, Pertanyaan: r.teks, A: r.op[0], B: r.op[1], C: r.op[2], D: r.op[3], E: r.op[4], Kunci: kunci, Bobot: b, URL_Gambar: r.url } };
}
async function importSoal(t, list) {
  try {
    const u = await auth(t, ['Admin', 'Guru']);
    if (!Array.isArray(list) || !list.length || list.length > 1000) return resp(false, null, 'Data kosong atau lebih dari 1000 baris.');
    return await locked(async () => {
      const ada = {}; (await DB.query('Bank_Soal', null, { cols: ['ID_Soal'] })).forEach(r => ada[r.ID_Soal] = 1);
      const add = [], galat = []; let skip = 0;
      list.forEach((o, i) => {
        const r = nk(o), b = 'Baris ' + (i + 2) + ': ';
        const x = rakitSoal({ id: sv(r.idsoal) || 'Q-' + Utilities.getUuid().slice(0, 8).toUpperCase(), mapel: sv(r.mapel || r.paket), kategori: r.kategori, teks: sv(r.pertanyaan), op: ['a', 'b', 'c', 'd', 'e'].map(c => sv(r[c])),
          kunci: sv(r.kunci).toUpperCase(), bobot: sv(r.bobot), url: sv(r.urlgambar) }, u);
        if (x.err) { galat.push(b + x.err); return; }
        if (ada[x.row.ID_Soal]) { skip++; return; } ada[x.row.ID_Soal] = 1; add.push(x.row);
      });
      await DB.insert('Bank_Soal', add, 'ignore'); inval('Bank_Soal');
      return resp(true, { ditambah: add.length, dilewati: skip, galat: galat.slice(0, 5) }, add.length + ' soal ditambahkan.');
    });
  } catch (e) { return resp(false, null, e.message); }
}
async function tambahGuru(t, d) {
  try {
    await auth(t, ['Admin']); d = d || {};
    const id = sv(d.id), nama = sv(d.nama), mapel = sv(d.mapel), un = sv(d.username) || id, pw = sv(d.password);
    if (!id || !nama || !mapel) return resp(false, null, 'ID, Nama, dan Mapel wajib diisi.');
    if (pw.length < 6) return resp(false, null, 'Kata sandi minimal 6 karakter.');
    return await locked(async () => {
      if ((await DB.query('Akun_Staf')).some(r => r.ID === id || String(r.Username).toLowerCase() === un.toLowerCase())) return resp(false, null, 'ID/Username sudah dipakai.');
      await DB.insert('Akun_Staf', [{ ID: id, Nama: nama, Peran: 'Guru', Mapel: mapel, Username: un, HashPassword: hash(pw) }]);
      return resp(true, null, 'Akun guru ' + nama + ' ditambahkan.');
    });
  } catch (e) { return resp(false, null, e.message); }
}

// ── Anti-nyontek: catat pelanggaran, kunci otomatis, buka kunci oleh pengawas (status kunci tetap di CacheService) ──
const JENIS_OK = ['Pindah tab', 'Keluar layar penuh', 'Jendela tidak fokus'];
const vKey = (id, n) => 'v_' + id + '_' + n, lKey = (id, n) => 'l_' + id + '_' + n;
async function lapor(t, id, jenis) {
  try {
    const u = await auth(t, ['Siswa']);
    if (JENIS_OK.indexOf(jenis) < 0) return resp(false, null, 'Jenis tidak dikenal.'); // whitelist: cegah isian liar ke database
    if (!await getMulai(id, u)) return resp(false, null, 'Ujian tidak aktif.');
    if (await C().get(lKey(id, u.id))) return resp(true, { n: cfg().maxLanggar, max: cfg().maxLanggar, terkunci: true }, 'Ujian terkunci.');
    const n = Number(await C().get(vKey(id, u.id)) || 0) + 1, kunci = n >= cfg().maxLanggar;
    await C().put(vKey(id, u.id), String(n), 21600);
    if (kunci) await C().put(lKey(id, u.id), '1', 21600);
    await DB.insert('Log_Pelanggaran', [{ ID_Sesi: id, NISN: u.id, Nama: u.nama, Jenis: jenis + ' (' + n + '/' + cfg().maxLanggar + ')' + (kunci ? ' — DIKUNCI' : ''), Waktu: Date.now() }]);
    return resp(true, { n: n, max: cfg().maxLanggar, terkunci: kunci }, kunci ? 'Ujian dikunci.' : 'Pelanggaran dicatat.');
  } catch (e) { return resp(false, null, e.message); }
}
async function bukaKunci(t, id, nisn) {
  try {
    await auth(t, ['Admin', 'Guru']); nisn = String(nisn);
    await C().remove(lKey(id, nisn)); await C().remove(vKey(id, nisn));
    return resp(true, null, 'Kunci dibuka. Siswa ' + nisn + ' dapat melanjutkan ujian.');
  } catch (e) { return resp(false, null, e.message); }
}

// ── Pengaturan (Script Properties, tidak berubah) ──
let _cfg = {}; const cfg = () => Object.assign({ memadai: 50, baik: 76.67, istimewa: 95, maxLanggar: 3, namaSekolah: '', daftarTerbuka: true }, _cfg);
async function getPengaturan(t) { try { await auth(t, ['Admin']); return resp(true, { pg: pg(), maxLanggar: cfg().maxLanggar, namaSekolah: cfg().namaSekolah, daftarTerbuka: !!cfg().daftarTerbuka, ssUrl: 'https://supabase.com/dashboard' }, 'OK'); } catch (e) { return resp(false, null, e.message); } }
async function simpanPengaturan(t, d) {
  try {
    await auth(t, ['Admin']); const mx = Math.round(Number(d.maxLanggar)), a = Number(d.memadai), b = Number(d.baik), c = Number(d.istimewa);
    if (!(a > 0 && a < b && b < c && c <= 100)) return resp(false, null, 'Batas harus berurutan: Memadai < Baik < Istimewa (maks. 100).');
    if (!(mx >= 1 && mx <= 10)) return resp(false, null, 'Batas pelanggaran harus 1-10.');
    const nm = sv(d.namaSekolah).replace(/[\u0000-\u001f]/g, '').slice(0, 80), dft = d.daftarTerbuka === true || d.daftarTerbuka === 'Ya';
    await C().put('CFG', JSON.stringify({ memadai: a, baik: b, istimewa: c, maxLanggar: mx, namaSekolah: nm, daftarTerbuka: dft }), 0); await C().remove('dash');
    return resp(true, { pg: { memadai: a, baik: b, istimewa: c }, maxLanggar: mx, namaSekolah: nm, daftarTerbuka: dft }, 'Pengaturan disimpan.');
  } catch (e) { return resp(false, null, e.message); }
}
async function gantiSandi(t, lama, baru) {
  try {
    const u = await auth(t, ['Admin', 'Guru']); baru = sv(baru);
    if (baru.length < 6) return resp(false, null, 'Sandi baru minimal 6 karakter.');
    return await locked(async () => {
      const r = await DB.find('Akun_Staf', 'ID', u.id);
      if (!r || r.HashPassword !== hash(String(lama || ''))) return resp(false, null, 'Sandi lama salah.');
      await DB.update('Akun_Staf', { ID: u.id }, { HashPassword: hash(baru) });
      return resp(true, null, 'Kata sandi diganti.');
    });
  } catch (e) { return resp(false, null, e.message); }
}
async function bersihkanCache(t) { try { await auth(t, ['Admin']); await C().removeAll(['tb_Sesi_Ujian', 'ver_soal', 'dash']); return resp(true, null, 'Cache dibersihkan.'); } catch (e) { return resp(false, null, e.message); } }

// ── CRUD Admin ──
const KEYS = { siswa: ['Akun_Siswa', ['NISN']], guru: ['Akun_Staf', ['ID']], sesi: ['Sesi_Ujian', ['ID_Sesi']], soal: ['Bank_Soal', ['ID_Soal']], pelanggaran: ['Log_Pelanggaran', ['ID_Sesi', 'NISN', 'Jenis', 'Waktu']] };
async function hapus(t, n, kv) { // hapus 1 baris berdasarkan kunci; dicari ulang di dalam lock agar tidak salah baris
  try {
    const u = await auth(t, ['Admin']), m = KEYS[n];
    if (!m || !Array.isArray(kv) || kv.length !== m[1].length) return resp(false, null, 'Permintaan tidak valid.');
    return await locked(async () => {
      const tbl = m[0], key = m[1]; let target, filt = {};
      if (n === 'pelanggaran') { // kunci tampilan: Sesi, NISN, Jenis, Waktu (sudah diformat) → cocokkan Waktu di sini
        const cand = await DB.query(tbl, { ID_Sesi: String(kv[0]), NISN: String(kv[1]), Jenis: String(kv[2]) }, { urut: true });
        target = cand.filter(r => String(fmtWaktu('Waktu', r.Waktu)) === String(kv[3]))[0]; if (target) filt = { _urut: target._urut };
      } else { key.forEach((c, j) => filt[c] = String(kv[j])); target = (await DB.query(tbl, filt, { limit: 1 }))[0]; }
      if (!target) return resp(false, null, 'Data tidak ditemukan (mungkin sudah dihapus).');
      if (n === 'guru' && (target.Peran !== 'Guru' || target.ID === u.id)) return resp(false, null, 'Hanya akun Guru yang bisa dihapus.');
      await DB.del(tbl, filt); inval(tbl); await C().remove('dash');
      return resp(true, null, 'Data dihapus.');
    });
  } catch (e) { return resp(false, null, e.message); }
}
async function hapusSemuaSoal(t) {
  try {
    await auth(t, ['Admin']);
    return await locked(async () => {
      const n = await DB.count('Bank_Soal');
      if (n < 1) return resp(true, null, 'Bank soal sudah kosong.');
      await DB.del('Bank_Soal', { ID_Soal: { not: 'is.null' } }); inval('Bank_Soal'); return resp(true, null, n + ' soal dihapus.');
    });
  } catch (e) { return resp(false, null, e.message); }
}
async function tambahSiswa(t, d) {
  try {
    await auth(t, ['Admin']); d = d || {}; const n = sv(d.nisn), nama = sv(d.nama), sek = sv(d.sekolah), kls = sv(d.kelas); let pw = sv(d.password), gen = '';
    if (!NISN_RE.test(n)) return resp(false, null, 'NISN harus 10 digit angka.');
    if (!nama || !sek || !kls) return resp(false, null, 'Nama, asal sekolah, dan kelas wajib diisi.');
    if (pw && pw.length < 6) return resp(false, null, 'Kata sandi minimal 6 karakter.');
    return await locked(async () => {
      if (await DB.find('Akun_Siswa', 'NISN', n)) return resp(false, null, 'NISN sudah terdaftar.');
      if (!pw) pw = gen = String(Math.floor(100000 + Math.random() * 900000));
      await DB.insert('Akun_Siswa', [barisSiswa(n, nama, sek, kls, hash(pw))]); await C().remove('dash');
      return resp(true, { pin: gen, nisn: n }, 'Peserta ditambahkan.');
    });
  } catch (e) { return resp(false, null, e.message); }
}
async function editGuru(t, d) {
  try {
    await auth(t, ['Admin']); d = d || {}; const id = sv(d.id), nama = sv(d.nama), mapel = sv(d.mapel), un = sv(d.username) || id, pw = sv(d.password);
    if (!nama || !mapel) return resp(false, null, 'Nama dan Mapel wajib diisi.');
    if (pw && pw.length < 6) return resp(false, null, 'Kata sandi minimal 6 karakter.');
    return await locked(async () => {
      const all = await DB.query('Akun_Staf'), r = all.find(x => x.ID === id);
      if (!r || r.Peran !== 'Guru') return resp(false, null, 'Akun guru tidak ditemukan.');
      if (all.some(x => x.ID !== id && String(x.Username).toLowerCase() === un.toLowerCase())) return resp(false, null, 'Username sudah dipakai.');
      await DB.update('Akun_Staf', { ID: id }, { Nama: nama, Peran: 'Guru', Mapel: mapel, Username: un, HashPassword: pw ? hash(pw) : r.HashPassword });
      return resp(true, null, 'Akun guru diperbarui.');
    });
  } catch (e) { return resp(false, null, e.message); }
}
async function simpanSesi(t, d, edit) {
  try {
    await auth(t, ['Admin']); d = d || {};
    const id = sv(d.id), mapel = sv(d.mapel), kelas = sv(d.kelas).split(',').map(x => x.trim()).filter(Boolean).join(','), dur = Number(d.durasi);
    if (!/^[\w-]{3,30}$/.test(id)) return resp(false, null, 'ID sesi 3-30 karakter (huruf, angka, - atau _).');
    if (!mapel) return resp(false, null, 'Nama paket soal wajib diisi.');
    if (!(dur >= 5 && dur <= 300)) return resp(false, null, 'Durasi 5-300 menit.');
    const jd = v => { v = sv(v); if (!v) return ''; const ms = jadwalMs_(v); if (ms === null) throw new Error('Format jadwal tidak valid (gunakan tanggal dan jam yang benar).'); return Utilities.formatDate(new Date(ms), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm'); };
    const mulai = d.mulai === undefined ? undefined : jd(d.mulai), selesai = d.selesai === undefined ? undefined : jd(d.selesai); // undefined = pakai nilai lama
    if (mulai && selesai && jadwalMs_(selesai) <= jadwalMs_(mulai)) return resp(false, null, 'Waktu selesai harus setelah waktu mulai.');
    return await locked(async () => {
      const all = await DB.query('Sesi_Ujian'), ex = all.find(r => r.ID_Sesi === id);
      if (edit && !ex) return resp(false, null, 'Sesi tidak ditemukan.');
      if (!edit && ex) return resp(false, null, 'ID sesi sudah dipakai.');
      const tk = sv(d.token).toUpperCase() || genToken();
      if (!/^[A-Z0-9]{4,10}$/.test(tk)) return resp(false, null, 'Token 4-10 huruf/angka.');
      if (all.some(r => r.ID_Sesi !== id && String(r.Token).toUpperCase() === tk)) return resp(false, null, 'Token sudah dipakai sesi lain.');
      const row = { ID_Sesi: id, Mapel: mapel, Kelas: kelas, Token: tk, Durasi: dur, Mulai: mulai === undefined ? (ex ? ex.Mulai : '') : mulai, Selesai: selesai === undefined ? (ex ? ex.Selesai : '') : selesai, Status: d.status === 'Aktif' ? 'Aktif' : 'Ditutup', AcakSoal: d.acakSoal === 'Ya', AcakOpsi: d.acakOpsi === 'Ya' };
      if (ex) await DB.update('Sesi_Ujian', { ID_Sesi: id }, row); else await DB.insert('Sesi_Ujian', [row]);
      inval('Sesi_Ujian'); await C().remove('dash'); return resp(true, null, 'Sesi disimpan.');
    });
  } catch (e) { return resp(false, null, e.message); }
}
async function statusSesi(t, id) {
  try {
    await auth(t, ['Admin']);
    return await locked(async () => {
      const r = await DB.find('Sesi_Ujian', 'ID_Sesi', id); if (!r) return resp(false, null, 'Sesi tidak ditemukan.');
      const n = r.Status === 'Aktif' ? 'Ditutup' : 'Aktif'; await DB.update('Sesi_Ujian', { ID_Sesi: id }, { Status: n }); inval('Sesi_Ujian'); await C().remove('dash');
      return resp(true, { status: n }, 'Sesi ' + (n === 'Aktif' ? 'diaktifkan.' : 'dinonaktifkan.'));
    });
  } catch (e) { return resp(false, null, e.message); }
}

async function tambahSoal(t, d) {
  try {
    const u = await auth(t, ['Admin', 'Guru']); d = d || {};
    const x = rakitSoal({ id: sv(d.id) || 'Q-' + Utilities.getUuid().slice(0, 8).toUpperCase(), mapel: sv(d.mapel), kategori: d.kategori, teks: sv(d.teks), op: ['a', 'b', 'c', 'd', 'e'].map(c => sv(d[c])),
      kunci: sv(d.kunci).toUpperCase(), bobot: sv(d.bobot), url: sv(d.url) }, u);
    if (x.err) return resp(false, null, x.err.charAt(0).toUpperCase() + x.err.slice(1) + (/\.$/.test(x.err) ? '' : '.'));
    return await locked(async () => {
      if (await DB.find('Bank_Soal', 'ID_Soal', x.row.ID_Soal)) return resp(false, null, 'ID soal sudah dipakai.');
      await DB.insert('Bank_Soal', [x.row]); inval('Bank_Soal');
      return resp(true, { id: x.row.ID_Soal }, 'Soal ' + x.row.ID_Soal + ' (' + x.row.Kategori + ') ditambahkan.');
    });
  } catch (e) { return resp(false, null, e.message); }
}


// ── Daftar mandiri: nama, asal sekolah, kelas, NISN, kata sandi ──
const NISN_RE = /^\d{10}$/;
const barisSiswa = (n, nama, sek, kls, h) => ({ NISN: n, Nama: nama, Sekolah: sek, Kelas: kls, Username: n, HashPassword: h, Status: 'Aktif' });
function infoDaftar() { try { return resp(true, { terbuka: !!cfg().daftarTerbuka, nama: cfg().namaSekolah }, 'OK'); } catch (e) { return resp(false, null, e.message); } }
async function daftarPeserta(d) {
  try {
    if (!cfg().daftarTerbuka) return resp(false, null, 'Pendaftaran sedang ditutup. Hubungi panitia.');
    d = d || {}; const bersih = v => sv(v).replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ');
    const nama = bersih(d.nama), sek = bersih(d.sekolah), kls = bersih(d.kelas), n = sv(d.nisn), pw = sv(d.password);
    if (nama.length < 3 || nama.length > 80) return resp(false, null, 'Nama lengkap 3-80 karakter.');
    if (sek.length < 3 || sek.length > 100) return resp(false, null, 'Asal sekolah 3-100 karakter.');
    if (!kls || kls.length > 20) return resp(false, null, 'Kelas wajib diisi (maks. 20 karakter).');
    if (!NISN_RE.test(n)) return resp(false, null, 'NISN harus 10 digit angka.');
    if (pw.length < 6 || pw.length > 64) return resp(false, null, 'Kata sandi 6-64 karakter.');
    return await locked(async () => {
      if (await DB.find('Akun_Siswa', 'NISN', n)) return resp(false, null, 'NISN sudah terdaftar. Silakan masuk.');
      await DB.insert('Akun_Siswa', [barisSiswa(n, nama, sek, kls, hash(pw))]); await C().remove('dash');
      return resp(true, { nisn: n }, 'Pendaftaran berhasil.');
    }, 'd_' + n);
  } catch (e) { return resp(false, null, e.message); }
}

async function jalankan(fn, args) {
  _cfg = JSON.parse((await C().get('CFG')) || '{}');
  if (!fn) return resp(true, { nama: cfg().namaSekolah }, 'CBT Core API aktif.');
  if (!Object.prototype.hasOwnProperty.call(API, fn)) return resp(false, null, 'Aksi tidak dikenal.');
  return API[fn](...(Array.isArray(args) ? args : []));
}
module.exports = { jalankan };
