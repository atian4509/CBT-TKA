/** CBT TKA — Frontend SPA. Token sesi hanya disimpan di memori. */
const S = { tok: null, u: null, epoch: 0, page: 'overview', ses: null, soal: [], jw: {}, i: 0, akhir: 0, q: {}, ch: {}, tm: null, sv: null, rf: null, busy: 0, kirim: false };
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const view = id => document.querySelectorAll('.view').forEach(v => v.hidden = v.id !== id);
function toast(m, t) { const e = $('toast'); e.textContent = m; e.className = 'toast-x show ' + (t || ''); clearTimeout(e._t); e._t = setTimeout(() => e.className = 'toast-x', 4000); }
function dlg(t, b, fn) { $('dT').textContent = t; $('dB').textContent = b; $('dlg').hidden = false; $('dOk').onclick = () => { dlgClose(); fn(); }; }
function dlgClose() { $('dlg').hidden = true; }
function theme() { const n = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = n; try { localStorage.setItem('cbt_theme', n); } catch (e) {} }

/** Pemanggil backend. Aksi yang aman diulang dicoba lagi otomatis saat server sibuk / jaringan goyang. */
const ULANG = ['infoPublik', 'muat', 'dashboard', 'tabel', 'getPengaturan', 'cekToken', 'mulaiUjian', 'simpan', 'selesai'];
const jeda = ms => new Promise(ok => setTimeout(ok, ms));
async function kirimServer(isi, coba) {
  const ctrl = new AbortController(), batas = setTimeout(() => ctrl.abort(), 45000);
  try {
    const r = await fetch(GAS_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(isi), signal: ctrl.signal });
    return JSON.parse(await r.text());
  } catch (e) {
    if (ULANG.includes(isi.fn) && coba < 2) { await jeda(800 * (coba + 1) + Math.random() * 1200); return kirimServer(isi, coba + 1); }
    throw e;
  } finally { clearTimeout(batas); }
}
const urlSah = () => /^https:\/\/script\.google\.com\/(a\/(macros\/)?[^/]+\/)?(macros\/)?s\/[\w-]+\/exec$/.test(GAS_URL) || /^http:\/\/localhost[:/]/.test(GAS_URL);
/** petunjuk di halaman masuk bila server tidak bisa dihubungi */
function bantuKoneksi(tampil) {
  const b = $('bantu'); b.hidden = !tampil; if (!tampil) return;
  b.innerHTML = !urlSah()
    ? '<b>Alamat server salah.</b> Isi <code>js/config.js</code> dengan URL Web App Apps Script yang berakhiran <code>/exec</code>.'
    : `<b>Server tidak terjangkau.</b> <a href="${esc(GAS_URL)}" target="_blank" rel="noopener">Buka alamat server</a>. Seharusnya tampil teks berisi <code>"success":true</code>. Bila diminta login Google, ubah deployment menjadi <i>Who has access: Anyone</i>. Bila tampil halaman error, jalankan fungsi <code>pasang</code> lalu deploy <i>New version</i>.`;
}
function api(fn, args, ok, quiet, fail, sesudah) {
  if (!quiet) { S.busy++; $('bar').classList.add('on'); }
  const done = () => { if (!quiet && --S.busy <= 0) { S.busy = 0; $('bar').classList.remove('on'); } };
  const tok = S.tok;
  const err = m => {
    if (/Sesi berakhir/.test(m)) { if (tok === S.tok) { toast(m, 'err'); logout(true); } return; }
    fail ? fail(m) : (toast(m || 'Gagal', 'err'), unlock());
  };
  if (!GAS_URL || GAS_URL.indexOf('ISI_') === 0) { done(); bantuKoneksi(true); return err('GAS_URL belum diisi di js/config.js'); }
  const isi = { fn: fn, args: args }; if (sesudah) isi.sesudah = sesudah;
  kirimServer(isi, 0).then(r => { done(); bantuKoneksi(false); r && r.success ? ok && ok(r.data, r.message, r) : err(r && r.message); },
    () => { done(); bantuKoneksi(true); err('Gagal terhubung ke server.'); });
}
function unlock() { document.querySelectorAll('#gI button:disabled').forEach(b => { b.disabled = false; b.textContent = 'Mulai Kerjakan Ujian'; }); }

// ── Sesi di tab ini: muat ulang halaman tidak perlu login lagi. Hilang saat tab ditutup. ──
const ss = {
  ambil: k => { try { return JSON.parse(sessionStorage.getItem(k)); } catch (e) { return null; } },
  simpan: (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  hapus: k => { try { sessionStorage.removeItem(k); } catch (e) {} }
};
const ingat = () => ss.simpan('tka_masuk', { tok: S.tok, u: S.u, page: S.page, kode: S.kode || '' });

// ── Pustaka berat dimuat hanya saat dibutuhkan (peserta tidak perlu mengunduhnya) ──
const LIB = { xlsx: ['XLSX', 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'], chart: ['Chart', 'https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.min.js'] }, janji = {};
function muatLib(n) {
  if (window[LIB[n][0]]) return Promise.resolve(true);
  return janji[n] || (janji[n] = new Promise(ok => {
    const s = document.createElement('script'); s.src = LIB[n][1];
    s.onload = () => ok(true); s.onerror = () => { delete janji[n]; s.remove(); ok(false); };
    document.head.appendChild(s);
  }));
}

// ── Daftar & masuk ──
let tipe = 'siswa', terbuka = false;
function setTipe(t) {
  tipe = t; document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
  $('lu').textContent = t === 'siswa' ? 'NISN' : 'Username'; $('un').inputMode = t === 'siswa' ? 'numeric' : 'text'; tampilDaftar();
}
function tampilDaftar() { $('ldf').hidden = !(terbuka && tipe === 'siswa'); }
function bukaDaftar(e) { e.preventDefault(); view('v-daftar'); }
function daftarUI(e) {
  e.preventDefault(); if ($('d_pw').value !== $('d_pw2').value) return toast('Ulangan kata sandi tidak sama.', 'err');
  const b = $('dfb'); b.disabled = true;
  const d = { nama: $('d_nama').value, sekolah: $('d_sekolah').value, kelas: $('d_kelas').value, nisn: $('d_nisn').value.trim(), password: $('d_pw').value };
  api('daftar', [d], (x, m) => {
    b.disabled = false; ['d_nama', 'd_sekolah', 'd_kelas', 'd_nisn', 'd_pw', 'd_pw2'].forEach(i => $(i).value = '');
    setTipe('siswa'); $('un').value = x.nisn; $('pw').value = ''; view('v-login'); toast(m, 'ok'); $('pw').focus();
  }, false, m => { b.disabled = false; toast(m, 'err'); });
}
function doLoginUI(e) {
  e.preventDefault(); const b = $('lb'); b.disabled = true;
  b.innerHTML = 'Memeriksa…';
  const selesai = () => { b.disabled = false; b.innerHTML = 'Masuk <i class="bi bi-arrow-right"></i>'; };
  api('doLogin', [$('un').value, $('pw').value, tipe], (d, m, r) => {
    selesai(); $('pw').value = ''; S.tok = d.token; S.u = d.user; S.page = 'overview'; S.kode = ''; ingat();
    if (d.user.peran === 'Siswa') return openGate();
    openStaff(r.sesudah && r.sesudah[0]);
  }, false, m => { selesai(); toast(m, 'err'); }, tipe === 'staf' ? [['dashboard']] : null);
}
function logout(silent) {
  guardOff(); $('lck').hidden = true; $('wrn').hidden = true; $('frm').hidden = true; dlgClose();
  if (S.tok && !silent) api('doLogout', [S.tok], null, true);
  [S.tm, S.sv, S.rf].forEach(clearInterval); Object.values(S.ch).forEach(c => c.destroy()); ss.hapus('tka_masuk'); ss.hapus('tka_data'); D = {}; jalan = {}; S.epoch++; S.kode = '';
  Object.assign(S, { tok: null, u: null, ch: {}, q: {}, jw: {}, soal: [], kirim: false }); view('v-login');
}

// ── Peserta: token → ujian ──
function openGate() { $('gN').textContent = S.u.nama; $('gK').textContent = `NISN ${S.u.id} · Kelas ${S.u.kelas} · ${S.u.sekolah}`; $('gI').innerHTML = ''; $('tk').value = ''; view('v-gate'); }
function lanjutMapel() { openGate(); }
const fmtJ = s => { const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}:\d{2})$/.exec(String(s || '')); return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}` : '—'; };
function cekTokenUI() {
  const kode = $('tk').value.trim(); if (!kode) return;
  $('gI').innerHTML = '<div class="mut small">Memeriksa token…</div>';
  api('cekToken', [S.tok, kode], d => {
    S.ses = d; S.kode = kode; ingat();
    $('gI').innerHTML = `<div class="gl in"><b>${esc(d.mapel)}</b><div class="mut small">${esc(d.durasi)} menit · ${esc(d.jumlah)} soal</div>${d.mulai || d.selesai ? `<div class="mut small">Jadwal: ${fmtJ(d.mulai)} – ${fmtJ(d.selesai)} WIB</div>` : ''}
      <button class="btn-p w-100 mt-3" onclick="mulai()">Mulai Kerjakan Ujian <i class="bi bi-arrow-right"></i></button></div>`;
  }, false, m => { $('gI').innerHTML = ''; toast(m, 'err'); });
}
/** unduh semua gambar soal di latar agar pindah nomor tidak menunggu */
function praMuatGambar(daftar) {
  const antre = daftar.map(q => q.img).filter(Boolean);
  const lanjut = () => { const u = antre.shift(); if (!u) return; const i = new Image(); i.referrerPolicy = 'no-referrer'; i.onload = i.onerror = lanjut; i.src = sumberGambar(u)[0]; };
  lanjut(); lanjut(); lanjut();
}
const lsKey = () => 'tka_' + S.ses.idSesi + '_' + S.u.id;
const simpanLokal = () => { try { localStorage.setItem(lsKey(), JSON.stringify({ jw: S.jw, q: S.q })); } catch (e) {} };
function mulai() {
  reqFs();
  const mb = document.querySelector('#gI button'); if (mb) { mb.disabled = true; mb.textContent = 'Menyiapkan soal…'; }
  api('mulaiUjian', [S.tok, S.ses.idSesi], d => {
    if (d.terkunci) return showLock(); $('lck').hidden = true;
    if (d.selesai) return hasil(d.hasil);
    Object.assign(S, { soal: d.soal, jw: d.jawaban || {}, akhir: Date.now() + d.sisa * 1000, i: 0, q: {}, kirim: false });
    // hanya jawaban yang belum terkirim yang diambil dari perangkat (agar hasil "Reset" tidak terisi jawaban lama)
    try { const l = JSON.parse(localStorage.getItem(lsKey()) || 'null'); if (l) Object.keys(l.q || {}).forEach(id => { S.jw[id] = l.jw[id]; S.q[id] = l.q[id]; }); } catch (e) {}
    $('eM').textContent = S.ses.mapel; $('eS').textContent = `${S.u.nama} · NISN ${S.u.id}`;
    view('v-exam'); drawQ(); startTimer(); flush(); guardOn(); praMuatGambar(S.soal);
  });
}
/** Link Google Drive "Bagikan" adalah halaman web, bukan file gambar → ubah ke alamat gambarnya */
function driveId(url) {
  const m = /^https?:\/\/(?:(?:drive|docs)\.google\.com\/(?:(?:a\/[^/]+\/)?file\/(?:u\/\d+\/)?d\/|(?:u\/\d+\/)?(?:open|uc|thumbnail)\?(?:[^#]*&)?id=)|lh3\.googleusercontent\.com\/d\/)([\w-]{20,})/.exec(String(url || '').trim());
  return m ? m[1] : '';
}
function sumberGambar(url) {
  const id = driveId(url);
  return id ? ['https://drive.google.com/thumbnail?id=' + id + '&sz=w1600', 'https://lh3.googleusercontent.com/d/' + id + '=w1600'] : [String(url).trim()];
}
/** memuat gambar; bila alamat pertama gagal dicoba cadangannya, bila semua gagal tampilkan pesan */
function pasangGambar(img, err, url, pesan) {
  if (url && img.dataset.url === url && !img.hidden) return; // soal digambar ulang saat memilih jawaban: jangan muat lagi
  img.onload = img.onerror = null; img.removeAttribute('src'); img.hidden = true; err.hidden = true; img.dataset.url = url || '';
  if (!url) return;
  const src = sumberGambar(url); let i = 0;
  img.referrerPolicy = 'no-referrer'; img.hidden = false;
  img.onerror = () => { if (++i < src.length) img.src = src[i]; else { img.hidden = true; err.textContent = pesan; err.hidden = false; } };
  img.src = src[0];
}
function perbesar(src) { $('zImg').referrerPolicy = 'no-referrer'; $('zImg').src = src; $('zoom').hidden = false; }
function tutupZoom() { $('zoom').hidden = true; }
const NT = { PG: 'Pilihan Ganda', PGK: 'Pilihan Ganda Kompleks', KATEGORI: 'PG Kompleks Kategori' };
const bagian = j => String(j || '').split(',').filter(Boolean);
/** terjawab penuh? KATEGORI: semua pernyataan sudah ditanggapi */
function terjawab(q) { const a = S.jw[q.id]; if (!a || !a.j) return false; return q.tipe !== 'KATEGORI' || bagian(a.j).filter(x => x !== '0').length === q.opsi.length; }
function drawQ() {
  const q = S.soal[S.i]; if (!q) return; const a = S.jw[q.id] || {};
  $('qNo').textContent = `Soal ${S.i + 1} dari ${S.soal.length}`; $('qB').textContent = NT[q.tipe];
  $('qSti').hidden = !q.stimulus; $('qSti').textContent = q.stimulus || '';
  $('qTx').textContent = q.teks; tutupZoom(); pasangGambar($('qImg'), $('qImgErr'), q.img, 'Gambar soal gagal dimuat. Muat ulang soal ini atau lapor ke pengawas.');
  const pilihan = bagian(a.j);
  if (q.tipe === 'KATEGORI') {
    $('qOp').innerHTML = `<div class="hint">Tentukan jawaban untuk setiap pernyataan.</div><div class="tw"><table class="kt"><thead><tr><th style="text-align:left;width:auto">Pernyataan</th><th>${esc(q.label[0])}</th><th>${esc(q.label[1])}</th></tr></thead><tbody>${q.opsi.map((o, k) =>
      `<tr><td>${esc(o.t)}</td>${[1, 2].map(v => `<td class="c"><input type="radio" name="kt${k}" aria-label="Pernyataan ${k + 1}: ${esc(q.label[v - 1])}" ${pilihan[k] === String(v) ? 'checked' : ''} onchange="pilihKat(${k},${v})"></td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  } else {
    const multi = q.tipe === 'PGK';
    $('qOp').innerHTML = (multi ? '<div class="hint">Jawaban benar bisa lebih dari satu. Pilih semua yang tepat.</div>' : '') +
      q.opsi.map((o, k) => { const on = pilihan.includes(o.k); return `<button class="opt ${on ? 'sel' : ''}" aria-pressed="${on}" onclick="pilih('${esc(o.k)}')"><span class="ltr ${multi ? 'box' : ''}">${multi && on ? '✓' : 'ABCDE'[k]}</span><span>${esc(o.t)}</span></button>`; }).join('');
  }
  $('qR').checked = !!a.r; drawGrid();
}
function drawGrid() {
  let t = 0, r = 0;
  $('qGrid').innerHTML = S.soal.map((q, k) => { const a = S.jw[q.id] || {}, ok = terjawab(q); if (ok) t++; if (a.r) r++; return `<button class="gb ${a.r ? 'rg' : ok ? 'tj' : ''} ${k === S.i ? 'cur' : ''}" onclick="jump(${k})">${k + 1}</button>`; }).join('');
  $('qSt').textContent = `${t} terjawab · ${r} ragu-ragu · ${S.soal.length - t} belum lengkap`;
}
function ubah(j) {
  const q = S.soal[S.i], c = S.jw[q.id] || {}; S.jw[q.id] = { j: j, r: !!c.r }; queue(q.id);
}
function queue(id) {
  const a = S.jw[id]; S.q[id] = { id: id, j: a.j || '', r: a.r ? 1 : 0 }; simpanLokal();
  $('eSv').textContent = 'Menyimpan…'; if (Object.keys(S.q).length >= 5) flush();
}
function pilih(k) {
  const q = S.soal[S.i], lama = bagian((S.jw[q.id] || {}).j);
  const baru = q.tipe === 'PGK' ? (lama.includes(k) ? lama.filter(x => x !== k) : lama.concat(k)).sort().join(',') : (lama[0] === k ? '' : k);
  ubah(baru); drawQ();
}
function pilihKat(baris, v) {
  const q = S.soal[S.i], lama = bagian((S.jw[q.id] || {}).j), arr = q.opsi.map((o, k) => lama[k] || '0'); arr[baris] = String(v);
  ubah(arr.join(',')); drawGrid();
}
function ragu() { const q = S.soal[S.i], c = S.jw[q.id] || {}; S.jw[q.id] = { j: c.j || '', r: $('qR').checked }; queue(q.id); drawGrid(); }
function jump(k) { S.i = k; drawQ(); }
function nav(d) { jump(Math.min(S.soal.length - 1, Math.max(0, S.i + d))); }
function flush() {
  const b = Object.values(S.q); if (!b.length || S.kirim) return;
  api('simpan', [S.tok, S.ses.idSesi, b], () => {
    b.forEach(x => { const c = S.q[x.id]; if (c && c.j === x.j && c.r === x.r) delete S.q[x.id]; });
    simpanLokal(); $('eSv').textContent = 'Tersimpan ' + new Date().toLocaleTimeString('id-ID');
  }, true, m => { if (/terkunci/i.test(m)) return showLock(); if (/habis/i.test(m)) return submit(true); $('eSv').textContent = 'Belum tersimpan ke server — aman di perangkat'; });
}
const fmt = s => { s = Math.max(0, s); return [Math.floor(s / 3600), Math.floor(s % 3600 / 60), s % 60].map(x => String(x).padStart(2, '0')).join(':'); };
function startTimer() {
  [S.tm, S.sv].forEach(clearInterval);
  const tik = () => { const sisa = Math.ceil((S.akhir - Date.now()) / 1000); $('eT').textContent = fmt(sisa); $('eT').parentElement.classList.toggle('warn', sisa < 300); if (sisa <= 0) submit(true); };
  S.tm = setInterval(tik, 1000); tik();
  S.sv = setInterval(flush, 30000); // jarang menulis agar server kuat menampung banyak peserta
}
function confirmFinish() {
  const kurang = S.soal.filter(q => !terjawab(q)).length;
  dlg('Selesaikan ujian?', (kurang ? kurang + ' soal belum dijawab lengkap. ' : '') + 'Jawaban akan dikunci dan tidak dapat diubah lagi.', () => submit(false));
}
function submit(auto) {
  if (S.kirim) return; S.kirim = true; [S.tm, S.sv].forEach(clearInterval);
  if (auto) toast('Waktu habis, ujian diserahkan otomatis.', 'err');
  // kirim SEMUA jawaban saat menyerahkan, agar tidak ada yang hilang bila sangga server terhapus
  const semua = Object.keys(S.jw).map(id => ({ id: id, j: S.jw[id].j || '', r: S.jw[id].r ? 1 : 0 }));
  const kirim = () => api('selesai', [S.tok, S.ses.idSesi, semua], d => { try { localStorage.removeItem(lsKey()); } catch (e) {} S.q = {}; hasil(d); },
    false, m => { toast(m, 'err'); setTimeout(() => S.tok && kirim(), 5000); });
  kirim();
}
function hasil(d) {
  tutupZoom(); guardOff(); $('lck').hidden = true; $('wrn').hidden = true; dlgClose();
  $('rM').textContent = d.mapel + (d.tampil ? '' : ' · Jawaban Anda sudah tersimpan. Hasil diumumkan oleh panitia.');
  $('rBox').hidden = !d.tampil;
  if (d.tampil) { $('rN').textContent = d.nilai; $('rV').textContent = d.kategori; $('rV').className = 'bd s-' + d.kategori; $('rD').textContent = `Benar ${d.benar} dari ${d.jumlah} soal`; }
  view('v-result');
}

// ── Admin / Guru ──
const NAV = [['overview', 'Overview', 'bi-house-door', 'DASHBOARD TKA'], ['peserta', 'Peserta', 'bi-people', 'MANAJEMEN PESERTA'], ['guru', 'Akun Guru', 'bi-person-badge', 'MANAJEMEN AKUN GURU'], ['sesi', 'Sesi & Token', 'bi-calendar-check', 'SESI UJIAN & TOKEN'],
  ['soal', 'Bank Soal', 'bi-book', 'BANK SOAL'], ['monitoring', 'Monitoring', 'bi-bar-chart', 'MONITORING UJIAN'], ['pelanggaran', 'Pelanggaran', 'bi-shield-exclamation', 'PELANGGARAN & KUNCI UJIAN'], ['rekap', 'Rekap Nilai', 'bi-file-earmark-bar-graph', 'REKAP NILAI'], ['pengaturan', 'Pengaturan', 'bi-gear', 'PENGATURAN']];
const LBL = { nisn: 'NISN', nama: 'Nama', sekolah: 'Asal Sekolah', kelas: 'Kelas', status: 'Status', username: 'Username', peran: 'Peran', mapel: 'Mata Pelajaran', id: 'ID', token: 'Token', durasi: 'Menit', mulai: 'Mulai', selesai: 'Selesai', acak_soal: 'Acak Soal', acak_opsi: 'Acak Opsi', tipe: 'Tipe', pertanyaan: 'Pertanyaan', kunci: 'Kunci', bobot: 'Bobot', id_sesi: 'Sesi', benar: 'Benar', jumlah: 'Jumlah Soal', nilai: 'Nilai', kategori: 'Kategori', waktu_mulai: 'Mulai', waktu_selesai: 'Selesai', jenis: 'Jenis', waktu: 'Waktu' };
const SEMBUNYI = { soal: ['stimulus', 'a', 'b', 'c', 'd', 'e', 'label', 'gambar'], pelanggaran: ['id'] };
const ADMIN_SAJA = ['peserta', 'guru', 'pengaturan'];
/* Data admin: tampil dari memori seketika, disegarkan di latar. Semua menu diambil sekaligus dalam 1 panggilan. */
let D = {}, jalan = {}, aktif = Date.now(), detak = 0;
const SEGAR = 30000;
const kunciHal = p => p === 'overview' ? 'dashboard' : p === 'pengaturan' ? 'getPengaturan' : 'tabel:' + (p === 'monitoring' ? 'rekap' : p);
const permintaan = k => k.startsWith('tabel:') ? ['tabel', k.slice(6)] : [k];
const menuSaya = () => NAV.filter(n => !(ADMIN_SAJA.includes(n[0]) && S.u.peran !== 'Admin'));
const semuaKunci = () => [...new Set(menuSaya().map(n => kunciHal(n[0])))];
let _sd; const simpanData = () => { clearTimeout(_sd); _sd = setTimeout(() => { if (S.tok) ss.simpan('tka_data', D); }, 800); };
/** simpan hasil server; gambar ulang hanya bila isi menu yang sedang dibuka berubah */
function terima(k, data) {
  const lama = D[k], teks = JSON.stringify(data);
  D[k] = { d: data, s: teks, t: Date.now() }; simpanData();
  if ((!lama || lama.s !== teks) && kunciHal(S.page) === k) gambar(S.page, true);
}
function ambil(daftar, diam) {
  daftar = daftar.filter(k => !jalan[k]).slice(0, 10); if (!daftar.length || !S.tok) return;
  const ep = S.epoch; daftar.forEach(k => jalan[k] = ep + 1);
  const lepas = () => daftar.forEach(k => { if (jalan[k] === ep + 1) delete jalan[k]; });
  const gagal = m => {
    lepas(); const k = S.tok ? kunciHal(S.page) : '';
    if (daftar.includes(k) && !D[k]) $('pg').innerHTML = `<div class="gl p-4 text-center"><p class="mut">${esc(m)}</p><button class="btn-g" onclick="segarkan()">Coba lagi</button></div>`;
    else if (!diam) toast(m, 'err');
  };
  const usang = () => { lepas(); return ep !== S.epoch; }; // ada penulisan sesudah permintaan ini → buang
  if (daftar.length === 1) {
    const q = permintaan(daftar[0]);
    api(q[0], [S.tok].concat(q.slice(1)), d => { if (!usang()) terima(daftar[0], d); }, diam, gagal);
  } else api('muat', [S.tok, daftar.map(permintaan)], h => { if (!usang()) h.forEach((r, i) => { if (r.success) terima(daftar[i], r.data); else if (daftar[i] === kunciHal(S.page)) gagal(r.message); }); }, diam, gagal);
}
const basi = k => !D[k] || D[k].basi || Date.now() - D[k].t > SEGAR;
/** semua aksi tulis admin lewat sini: hasil + daftar terbaru datang dalam 1 panggilan */
function tulis(fn, args, ok, fail, diam) {
  S.epoch++; jalan = {}; Object.values(D).forEach(x => x.basi = true);
  const k = [...new Set([kunciHal(S.page), 'dashboard'])];
  api(fn, [S.tok].concat(args), (d, m, r) => {
    S.epoch++; jalan = {};
    (r.sesudah || []).forEach((x, i) => { if (x.success) terima(k[i], x.data); });
    ok && ok(d, m);
    ambil(semuaKunci().filter(x => !D[x] || D[x].basi), true); // menu lain disegarkan di latar
  }, diam, m => { fail ? fail(m) : toast(m, 'err'); ambil([kunciHal(S.page)], true); }, k.map(permintaan));
}
function openStaff(awal) {
  $('nav').innerHTML = menuSaya().map(n => `<a data-p="${n[0]}" onclick="go('${n[0]}')"><i class="bi ${n[2]}"></i>${n[1]}</a>`).join('');
  view('v-staff'); if (awal && awal.success) terima('dashboard', awal.data);
  go(menuSaya().some(n => n[0] === S.page) ? S.page : 'overview');
  setTimeout(() => ambil(semuaKunci().filter(basi), true), 50); // siapkan semua menu
  muatLib('chart'); muatLib('xlsx');
  clearInterval(S.rf); S.rf = setInterval(() => { // segarkan otomatis; melambat bila ditinggal
    detak++; if (document.hidden || (Date.now() - aktif > 120000 && detak % 4)) return;
    if (['overview', 'monitoring', 'pelanggaran'].includes(S.page)) ambil([kunciHal(S.page)], true);
  }, 30000);
}
function go(p) {
  S.page = p; ingat(); $('side').classList.remove('open');
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.dataset.p === p));
  const n = NAV.find(x => x[0] === p); $('pT').textContent = n[3]; $('pS').textContent = S.u.nama + ' · ' + S.u.peran;
  const k = kunciHal(p);
  if (D[k]) gambar(p); else $('pg').innerHTML = '<div class="sk"></div>';
  if (basi(k)) ambil([k], !!D[k]);
}
/** tombol "Muat ulang" */
function segarkan() { const k = kunciHal(S.page); delete jalan[k]; ambil([k], false); }
function gambar(p, latar) {
  if (latar && p === 'pengaturan' && $('pg').contains(document.activeElement)) return; // jangan timpa yang sedang diketik
  const c = $('sq'), cari = latar && c ? c.value : '', fokus = c && document.activeElement === c;
  render(p, D[kunciHal(p)].d);
  if (cari && $('sq')) { $('sq').value = cari; tbody(p); }
  if (fokus && latar && $('sq')) $('sq').focus();
}
function render(p, d) { p === 'overview' ? overview(d) : p === 'pengaturan' ? pengaturan(d) : table(p, d); }
const bd = s => `<span class="bd s-${esc(String(s).split(' ')[0])}">${esc(s)}</span>`;
function overview(d) {
  const K = [['Peserta Aktif', d.total, 'c-blue', 'bi-people'], ['Ujian Selesai', d.selesai, 'c-green', 'bi-check-circle'], ['Sedang Mengerjakan', d.mengerjakan, 'c-purple', 'bi-clock'], ['Belum Pernah Ujian', d.belum, 'c-orange', 'bi-hourglass']];
  $('pg').innerHTML = `<div class="row g-3 mb-3">${K.map(k => `<div class="col-6 col-xl-3"><div class="kpi ${k[2]}"><small><i class="bi ${k[3]}"></i> ${k[0]}</small><b>${esc(k[1])}</b></div></div>`).join('')}</div>
  <div class="row g-3 mb-3"><div class="col-md-6"><div class="gl cd"><h6>Sebaran Kategori Capaian</h6><div class="cv"><canvas id="c1" role="img" aria-label="Sebaran kategori capaian"></canvas></div></div></div>
  <div class="col-md-6"><div class="gl cd"><h6>Rata-rata Nilai per Mata Pelajaran</h6><div class="tw"><table><tr><th>Mata Pelajaran</th><th>Peserta selesai</th><th>Rata-rata</th></tr>${d.mapel.map(m => `<tr><td>${esc(m.mapel)}</td><td>${m.peserta}</td><td><b>${m.rata}</b></td></tr>`).join('') || '<tr><td colspan="3" class="mut">Belum ada hasil.</td></tr>'}</table></div></div></div></div>
  <div class="gl cd"><h6>Aktivitas Terbaru</h6><div class="tw"><table><tr><th>NISN</th><th>Nama</th><th>Sekolah</th><th>Mata Pelajaran</th><th>Status</th><th>Nilai</th></tr>
  ${d.recent.map(r => `<tr><td>${esc(r.nisn)}</td><td>${esc(r.nama)}</td><td>${esc(r.sekolah)}</td><td>${esc(r.mapel)}</td><td>${bd(r.status)}</td><td>${esc(r.nilai)}</td></tr>`).join('') || '<tr><td colspan="6" class="mut">Belum ada aktivitas.</td></tr>'}</table></div></div>`;
  Object.values(S.ch).forEach(c => c.destroy()); S.ch = {};
  muatLib('chart').then(ok => { if (ok && S.page === 'overview' && $('c1')) grafik(d); });
}
function grafik(d) {
  Object.values(S.ch).forEach(c => c.destroy());
  const tx = '#9aa3c7', k = Object.keys(d.kat);
  S.ch.a = new Chart($('c1'), { type: 'bar', data: { labels: k, datasets: [{ data: k.map(x => d.kat[x]), backgroundColor: ['#22d3ee', '#34d399', '#fbbf24', '#fb7185'], borderRadius: 6 }] }, options: { responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { display: false } }, scales: { x: { ticks: { color: tx } }, y: { beginAtZero: true, ticks: { color: tx, precision: 0 } } } } });
}
const TB = {
  peserta: [['bi-person-plus', 'Tambah Peserta', 'formPeserta()'], ['bi-download', 'Template', "tpl('peserta')"], ['bi-upload', 'Import Excel/CSV', "pick('peserta')"], ['bi-file-earmark-excel', 'Export', "exportTabel('peserta')"]],
  guru: [['bi-person-plus', 'Tambah Guru', 'formGuru()']],
  sesi: [['bi-plus-circle', 'Tambah Sesi', 'formSesi()', 1]],
  soal: [['bi-plus-circle', 'Tambah Soal', 'formSoal()'], ['bi-download', 'Template', "tpl('soal')"], ['bi-upload', 'Import Excel/CSV', "pick('soal')"], ['bi-trash', 'Hapus Semua', 'hapusSemua()', 1]],
  rekap: [['bi-file-earmark-excel', 'Export Excel', "exportTabel('rekap')"]]
};
const ACT = { peserta: [['edit', 'Edit / Sandi'], ['del', 'Hapus', 1]], guru: [['edit', 'Edit'], ['del', 'Hapus', 1]], sesi: [['edit', 'Edit', 0, 1], ['tog', '', 0, 1], ['acak', 'Acak Token'], ['del', 'Hapus', 1, 1]], soal: [['edit', 'Edit'], ['del', 'Hapus', 1, 1]], pelanggaran: [['kunci', 'Buka Kunci'], ['del', 'Hapus', 1, 1]], monitoring: [['reset', 'Reset']], rekap: [['reset', 'Reset', 1]] };
function table(p, d) {
  let rows = d.rows.map(r => d.cols.reduce((o, c, i) => (o[c] = r[i], o), {})), cols = d.cols.filter(c => !(SEMBUNYI[p] || []).includes(c));
  if (p === 'monitoring') { rows = rows.filter(r => r.status === 'Mengerjakan'); cols = ['id_sesi', 'nisn', 'nama', 'kelas', 'mapel', 'status', 'waktu_mulai']; }
  S.rows = rows; S.cols = cols; S.allCols = d.cols;
  $('pg').innerHTML = `<div class="gl cd"><div class="d-flex gap-2 mb-3 flex-wrap align-items-center"><input id="sq" placeholder="Cari data…" aria-label="Cari" oninput="srch('${p}')" style="max-width:300px"><span class="mut small" id="cnt"></span>
  <span class="ms-auto d-flex gap-2 flex-wrap">${(TB[p] || []).filter(b => !b[3] || S.u.peran === 'Admin').map(b => `<button class="btn-g act" onclick="${b[2]}"><i class="bi ${b[0]}"></i> ${b[1]}</button>`).join('')}</span></div>
  <div class="tw"><table><thead><tr>${cols.map(c => `<th>${esc(LBL[c] || c)}</th>`).join('')}${ACT[p] ? '<th class="ak">Aksi</th>' : ''}</tr></thead><tbody id="tb"></tbody></table></div></div>`;
  tbody(p);
}
let _st; const srch = p => { clearTimeout(_st); _st = setTimeout(() => tbody(p), 80); };
function sel(c, v) {
  if (c === 'status' || c === 'kategori') return v === '' ? '' : bd(v);
  if (c === 'mulai' || c === 'selesai') return esc(fmtJ(v));
  if (typeof v === 'boolean') return v ? 'Ya' : 'Tidak';
  const s = String(v); return esc(s.length > 60 ? s.slice(0, 60) + '…' : s);
}
function tbody(p) {
  const q = ($('sq') ? $('sq').value : '').toLowerCase(), adm = S.u.peran === 'Admin';
  S.fr = S.rows.filter(r => !q || Object.values(r).join(' ').toLowerCase().includes(q));
  $('cnt').textContent = S.fr.length > 200 ? `Menampilkan 200 dari ${S.fr.length} data — gunakan pencarian` : S.fr.length + ' data';
  $('tb').innerHTML = S.fr.slice(0, 200).map((r, i) => `<tr>${S.cols.map(c => `<td>${sel(c, r[c])}</td>`).join('')}${ACT[p] ? `<td class="nw">${ACT[p]
    .filter(a => (adm || !(a[3] || (p === 'rekap' && a[0] !== 'reset'))) && !(p === 'guru' && r.peran !== 'Guru'))
    .map(a => `<button class="btn-g act ${a[2] && a[0] === 'del' ? 'dg' : ''}" onclick="rowAct('${a[0]}',${i})">${a[0] === 'tog' ? (r.status === 'Aktif' ? 'Tutup' : 'Aktifkan') : a[1]}</button>`).join(' ')}</td>` : ''}</tr>`).join('') || `<tr><td colspan="${S.cols.length + 1}" class="mut">Tidak ada data.</td></tr>`;
}
/** ubah data di layar dulu; bila server menolak, data asli diambil lagi */
function optimis(p, ubah) {
  const k = kunciHal(p); if (!D[k]) return;
  const d = JSON.parse(D[k].s); ubah(d); D[k] = { d: d, s: JSON.stringify(d), t: Date.now() }; gambar(p, true);
}
function rowAct(a, i) {
  const r = S.fr[i], p = S.page, kirim = (fn, args) => tulis(fn, args, (x, m) => toast(m, 'ok'));
  if (a === 'edit') return ({ peserta: formPeserta, guru: formGuru, sesi: formSesi, soal: formSoal })[p](r);
  if (a === 'del') {
    const id = String(p === 'peserta' ? r.nisn : p === 'guru' ? r.username : r.id);
    const ket = p === 'peserta' ? r.nama + ' (' + id + ') beserta seluruh hasil ujiannya akan dihapus permanen.' : (p === 'pelanggaran' ? 'Catatan pelanggaran ' + r.nama : id) + ' akan dihapus permanen.';
    return dlg('Hapus data ini?', ket, () => {
      optimis(p, d => { const c = d.cols.indexOf(p === 'peserta' ? 'nisn' : p === 'guru' ? 'username' : 'id'); d.rows = d.rows.filter(x => String(x[c]) !== id); });
      tulis('hapus', [p, id], (x, m) => toast(m, 'ok'), null, true);
    });
  }
  if (a === 'tog') {
    optimis(p, d => { const c = d.cols.indexOf('id'), s = d.cols.indexOf('status'); d.rows.forEach(x => { if (x[c] === r.id) x[s] = x[s] === 'Aktif' ? 'Ditutup' : 'Aktif'; }); });
    return tulis('statusSesi', [r.id], (x, m) => toast(m, 'ok'), null, true);
  }
  if (a === 'acak') return dlg('Acak token baru?', 'Token lama langsung tidak berlaku.', () => kirim('acakToken', [r.id]));
  if (a === 'kunci') return dlg('Buka kunci ujian?', r.nama + ' dapat melanjutkan ujian dan hitungan pelanggarannya direset.', () => kirim('bukaKunci', [r.id_sesi, String(r.nisn)]));
  if (a === 'reset') return dlg('Reset hasil peserta?', `${r.nama} (${r.nisn}) · sesi ${r.id_sesi}. Nilai dan jawaban dihapus; peserta mengulang dari awal.`, () => kirim('resetPeserta', [r.id_sesi, String(r.nisn)]));
}

// ── Formulir ──
/** field: [key, label, type | 'select:A|B', opsional, readonly] */
function frm(title, fields, fn, vals) {
  vals = vals || {}; $('fT').textContent = title;
  $('fB').innerHTML = fields.map(f => { const id = 'f_' + f[0], v = vals[f[0]] == null ? '' : vals[f[0]], ro = f[4] ? ' readonly' : '';
    return `<label for="${id}" class="small mut mt-2">${f[1]}</label>` + (f[2] === 'textarea' ? `<textarea id="${id}" rows="3"${ro}>${esc(v)}</textarea>` : f[2].startsWith('select:') ? `<select id="${id}">${f[2].slice(7).split('|').map(o => `<option${o === String(v) ? ' selected' : ''}>${o}</option>`).join('')}</select>` : `<input id="${id}" type="${f[2]}" value="${esc(v)}"${ro} autocomplete="${f[2] === 'password' ? 'new-password' : 'off'}">`); }).join('');
  $('frm').hidden = false;
  $('fOk').onclick = () => {
    const d = {}; fields.forEach(f => d[f[0]] = $('f_' + f[0]).value.trim());
    const bad = fields.find(f => !f[3] && !d[f[0]]); if (bad) return toast('Kolom "' + bad[1] + '" wajib diisi.', 'err');
    fn(d);
  };
}
/** form ditutup hanya bila server menerima, agar isian tidak hilang saat ditolak */
function simpanForm(fn, d, e) {
  const b = $('fOk'), pulih = () => { b.disabled = false; b.textContent = 'Simpan'; };
  b.disabled = true; b.textContent = 'Menyimpan…';
  tulis(fn, [d, e], (x, m) => { pulih(); $('frm').hidden = true; toast(m, 'ok'); }, m => { pulih(); toast(m, 'err'); });
}
const sandi = e => ['password', e ? 'Kata sandi baru (kosongkan jika tidak diubah)' : 'Kata sandi (min. 6 karakter)', 'password', e];
function formPeserta(r) {
  const e = !!r;
  frm(e ? 'Edit Peserta / Reset Sandi' : 'Tambah Peserta', [['nisn', 'NISN (10 angka)', 'text', 0, e], ['nama', 'Nama lengkap', 'text'], ['sekolah', 'Asal sekolah', 'text'], ['kelas', 'Kelas', 'text'], ['status', 'Status', 'select:Aktif|Nonaktif'], sandi(e)],
    d => simpanForm('simpanPeserta', d, e), r || { status: 'Aktif' });
}
function formGuru(r) {
  const e = !!r;
  frm(e ? 'Edit Akun Guru' : 'Tambah Akun Guru', [['username', 'Username', 'text', 0, e], ['nama', 'Nama lengkap', 'text'], ['mapel', 'Mata pelajaran (sama persis dengan Bank Soal)', 'text'], sandi(e)],
    d => simpanForm('simpanGuru', d, e), r || {});
}
function formSesi(r) {
  const e = !!r, yn = x => x ? 'Ya' : 'Tidak';
  frm(e ? 'Edit Sesi Ujian' : 'Tambah Sesi Ujian', [['id', 'ID Sesi (mis. MTK-GEL1)', 'text', 0, e], ['mapel', 'Mata pelajaran (sama persis dengan Bank Soal)', 'text'], ['kelas', 'Kelas yang diizinkan (pisahkan koma; kosong = semua)', 'text', 1], ['sekolah', 'Sekolah yang diizinkan (pisahkan koma; kosong = semua)', 'text', 1], ['token', 'Token (kosong = acak)', 'text', 1], ['durasi', 'Durasi (menit)', 'number'],
    ['mulai', 'Mulai (WIB, opsional)', 'datetime-local', 1], ['selesai', 'Batas mulai terakhir (WIB, opsional)', 'datetime-local', 1], ['status', 'Status', 'select:Aktif|Ditutup'], ['acak_soal', 'Acak urutan soal', 'select:Ya|Tidak'], ['acak_opsi', 'Acak pilihan jawaban', 'select:Ya|Tidak']],
    d => simpanForm('simpanSesi', d, e),
    e ? Object.assign({}, r, { mulai: String(r.mulai).replace(' ', 'T'), selesai: String(r.selesai).replace(' ', 'T'), acak_soal: yn(r.acak_soal), acak_opsi: yn(r.acak_opsi) }) : { durasi: 75, status: 'Aktif', acak_soal: 'Ya', acak_opsi: 'Ya' });
}
function formSoal(r) {
  const e = !!r, g = S.u.peran === 'Guru';
  frm(e ? 'Edit Soal' : 'Tambah Soal', [['id', 'ID Soal (kosong = otomatis)', 'text', 1, e], ['mapel', 'Mata pelajaran', 'text', 0, g], ['tipe', 'Tipe (PG = satu jawaban · PGK = banyak jawaban · KATEGORI = tabel Benar/Salah)', 'select:PG|PGK|KATEGORI'],
    ['stimulus', 'Stimulus / bacaan (opsional; samakan teksnya untuk soal grup)', 'textarea', 1], ['pertanyaan', 'Pertanyaan', 'textarea'], ['a', 'Pilihan / Pernyataan A', 'text'], ['b', 'Pilihan / Pernyataan B', 'text'], ['c', 'Pilihan / Pernyataan C', 'text', 1], ['d', 'Pilihan / Pernyataan D', 'text', 1], ['e', 'Pilihan / Pernyataan E', 'text', 1],
    ['kunci', 'Kunci — PG: B · PGK: A,C · KATEGORI: 1,2,1 (1 = label pertama, 2 = label kedua)', 'text'], ['label', 'Label KATEGORI (kosong = Benar|Salah)', 'text', 1], ['bobot', 'Bobot (kosong = 1)', 'number', 1], ['gambar', 'URL gambar (opsional)', 'text', 1]],
    d => simpanForm('simpanSoal', d, e), r || { mapel: g ? S.u.mapel : '', tipe: 'PG' });
  // pratinjau: admin langsung tahu apakah link gambar bisa dibuka peserta
  const inp = $('f_gambar');
  inp.insertAdjacentHTML('afterend', '<img id="pvImg" class="qimg mt-2" hidden alt="Pratinjau gambar"><div id="pvErr" class="imgerr" hidden></div>');
  const lihat = () => pasangGambar($('pvImg'), $('pvErr'), inp.value.trim(), 'Gambar tidak bisa dimuat. Di Google Drive: Bagikan → Akses umum → "Siapa saja yang memiliki link", dan pastikan link menuju file gambar, bukan folder.');
  inp.addEventListener('change', lihat); lihat();
}
function hapusSemua() {
  frm('Hapus SEMUA soal', [['k', 'Ketik HAPUS untuk konfirmasi (tidak bisa dibatalkan)', 'text']],
    d => { if (d.k !== 'HAPUS') return toast('Konfirmasi salah.', 'err'); $('frm').hidden = true; tulis('hapusSemuaSoal', [], (x, m) => toast(m, 'ok')); });
}

// ── Excel ──
const xl = () => muatLib('xlsx').then(ok => (ok || toast('Pustaka Excel gagal dimuat. Periksa internet.', 'err'), ok));
async function xlsDown(f, h, rows) { if (!await xl()) return; const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([h].concat(rows)), 'Data'); XLSX.writeFile(wb, f); }
const TPL = {
  peserta: ['template-peserta.xlsx', ['NISN', 'Nama', 'Asal_Sekolah', 'Kelas', 'Password'], [['0012345678', 'Contoh Peserta', 'SMA Contoh', 'XII IPA 1', '']]],
  soal: ['template-bank-soal.xlsx', ['ID_Soal', 'Mapel', 'Tipe', 'Stimulus', 'Pertanyaan', 'A', 'B', 'C', 'D', 'E', 'Kunci', 'Label', 'Bobot', 'URL_Gambar'], [
    ['', 'Matematika', 'PG', '', 'Hasil dari 15% × 240 adalah ...', '30', '32', '36', '40', '45', 'C', '', 1, ''],
    ['', 'Matematika', 'PGK', '', 'Manakah yang merupakan bilangan prima?', '2', '9', '11', '15', '', 'A,C', '', 1, ''],
    ['', 'Matematika', 'KATEGORI', 'Sebuah persegi memiliki panjang sisi 6 cm.', 'Tentukan benar atau salah setiap pernyataan.', 'Kelilingnya 24 cm', 'Luasnya 30 cm²', 'Keempat sudutnya siku-siku', '', '', '1,2,1', 'Benar|Salah', 1, '']]]
};
function tpl(k) { xlsDown(TPL[k][0], TPL[k][1], TPL[k][2]); }
function pick(k) { muatLib('xlsx'); S.imp = k; $('fi').value = ''; $('fi').click(); }
async function fileChosen(inp) {
  const f = inp.files[0]; if (!f || !await xl()) return; const k = S.imp, rd = new FileReader();
  rd.onload = () => {
    let rows; try { const wb = XLSX.read(rd.result, { type: 'array', raw: true }); rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false }); } catch (e) { return toast('File tidak bisa dibaca.', 'err'); }
    if (!rows.length) return toast('File kosong.', 'err');
    dlg('Import ' + rows.length + ' baris?', f.name + ' akan ditambahkan. Data yang sudah ada dilewati.', () =>
      tulis(k === 'peserta' ? 'importPeserta' : 'importSoal', [rows], (d, m) => {
        toast(m + (d.dilewati ? ' ' + d.dilewati + ' dilewati.' : '') + (d.galat.length ? ' ' + d.galat[0] : ''), d.galat.length ? 'err' : 'ok');
        if (d.kredensial && d.kredensial.length) xlsDown('sandi-peserta-baru.xlsx', ['NISN', 'Nama', 'Asal_Sekolah', 'Kelas', 'Password'], d.kredensial);
      }));
  };
  rd.readAsArrayBuffer(f);
}
function exportTabel(p) { if (!S.fr || !S.fr.length) return toast('Tidak ada data untuk diekspor.', 'err'); xlsDown(p + '-' + new Date().toISOString().slice(0, 10) + '.xlsx', S.cols.map(c => LBL[c] || c), S.fr.map(r => S.cols.map(c => r[c]))); }

// ── Pengaturan ──
function pengaturan(d) {
  const ya = (id, v) => `<select id="${id}"><option${v ? ' selected' : ''}>Ya</option><option${v ? '' : ' selected'}>Tidak</option></select>`;
  const inp = (id, label, v, type) => `<label class="small mut mt-2" for="${id}">${label}</label><input id="${id}" type="${type || 'text'}" value="${esc(v)}" step="any">`;
  $('pg').innerHTML = `<div class="row g-3"><div class="col-lg-6"><div class="gl cd"><h6>Ujian</h6>
    ${inp('s_nm', 'Nama sekolah / penyelenggara', d.nama)}
    <label class="small mut mt-2" for="s_dft">Pendaftaran mandiri dibuka</label>${ya('s_dft', d.daftarTerbuka)}
    <label class="small mut mt-2" for="s_tn">Tampilkan nilai ke peserta setelah selesai</label>${ya('s_tn', d.tampilNilai)}
    ${inp('s_mx', 'Batas pelanggaran sebelum dikunci (1-10)', d.maxLanggar, 'number')}
    <div class="small mut mt-3">Batas bawah kategori capaian (nilai 0-100). Di bawah Memadai = Kurang.</div>
    <div class="row g-2"><div class="col-4">${inp('s_mm', 'Memadai', d.memadai, 'number')}</div><div class="col-4">${inp('s_bk', 'Baik', d.baik, 'number')}</div><div class="col-4">${inp('s_is', 'Istimewa', d.istimewa, 'number')}</div></div>
    <button class="btn-p mt-3" onclick="simpanCfg()">Simpan Pengaturan</button></div></div>
  <div class="col-lg-6"><div class="gl cd"><h6>Ganti Kata Sandi Saya</h6>
    <label class="small mut" for="s_old">Sandi lama</label><input id="s_old" type="password" autocomplete="current-password">
    <label class="small mut mt-2" for="s_new">Sandi baru (min. 6 karakter)</label><input id="s_new" type="password" autocomplete="new-password">
    <button class="btn-p mt-3" onclick="ganti()">Ganti Sandi</button>
    <h6 class="mt-4">Data &amp; Sistem</h6><div class="d-flex gap-2 flex-wrap"><a class="btn-g act" href="${esc(d.dbUrl)}" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;text-decoration:none">Buka Supabase</a><button class="btn-g act" onclick="bersih()">Bersihkan Cache</button></div></div></div></div>`;
}
function setSekolah(n) {
  n = (n || '').trim(); const l = $('lsch'); l.textContent = n; l.hidden = !n; $('bsub').textContent = n || 'TES KEMAMPUAN AKADEMIK';
  document.title = n ? n + ' — CBT TKA' : 'CBT TKA';
}
function simpanCfg() {
  tulis('simpanPengaturan', [{ nama: $('s_nm').value, daftarTerbuka: $('s_dft').value, tampilNilai: $('s_tn').value, maxLanggar: $('s_mx').value, memadai: $('s_mm').value, baik: $('s_bk').value, istimewa: $('s_is').value }],
    (d, m) => { setSekolah(d.nama); terbuka = d.daftarTerbuka; tampilDaftar(); simpanPublik(d.nama, d.daftarTerbuka); toast(m, 'ok'); });
}
function ganti() { api('gantiSandi', [S.tok, $('s_old').value, $('s_new').value], (d, m) => { $('s_old').value = $('s_new').value = ''; toast(m, 'ok'); }); }
function bersih() { tulis('bersihkanCache', [], (d, m) => toast(m, 'ok')); }

// ── Anti-nyontek (sisi klien; kunci ditegakkan server) ──
const AC = { on: false, last: 0, fs: false };
function reqFs() { const e = document.documentElement; if (e.requestFullscreen && !document.fullscreenElement) e.requestFullscreen().catch(() => {}); }
function guardOn() {
  AC.on = true; AC.fs = !!document.fullscreenElement; document.body.classList.add('noselect');
  $('wm').textContent = Array(80).fill(S.u.nama + ' · ' + S.u.id).join('   ');
}
function guardOff() { AC.on = false; document.body.classList.remove('noselect'); $('wm').textContent = ''; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }
function showLock() { AC.on = false; tutupZoom(); $('wrn').hidden = true; dlgClose(); $('lck').hidden = false; }
function warn(t, b) { $('wT').textContent = t; $('wB').textContent = b; $('wrn').hidden = false; $('wOk').onclick = () => { $('wrn').hidden = true; reqFs(); }; }
function viol(j) {
  if (!AC.on || S.kirim || Date.now() - AC.last < 2500) return; AC.last = Date.now();
  api('lapor', [S.tok, S.ses.idSesi, j], d => {
    if (d.terkunci) return showLock();
    warn('Peringatan ' + d.n + ' dari ' + d.max, 'Terdeteksi: ' + j.toLowerCase() + '. Pelanggaran ke-' + d.max + ' akan mengunci ujian Anda.');
  }, true, m => { if (/terkunci/i.test(m)) showLock(); });
}
document.addEventListener('visibilitychange', () => { if (document.hidden) viol('Pindah tab'); });
window.addEventListener('blur', () => viol('Jendela tidak fokus'));
document.addEventListener('fullscreenchange', () => { if (document.fullscreenElement) AC.fs = true; else if (AC.on && AC.fs) { AC.fs = false; viol('Keluar layar penuh'); } });
['copy', 'cut', 'paste', 'contextmenu', 'dragstart'].forEach(ev => document.addEventListener(ev, e => { if (AC.on) e.preventDefault(); }));
document.addEventListener('keydown', e => {
  if (!AC.on) return; const x = e.key.toLowerCase(), m = e.ctrlKey || e.metaKey;
  if (e.key === 'F12' || e.key === 'PrintScreen' || (m && ['c', 'v', 'x', 'a', 'p', 's', 'u'].includes(x)) || (m && e.shiftKey && ['i', 'j', 'c'].includes(x))) e.preventDefault();
});

const simpanPublik = (nama, buka) => { try { localStorage.setItem('tka_publik', JSON.stringify({ nama: nama, terbuka: buka })); } catch (e) {} };
function terapkanPublik(d) { terbuka = d.terbuka; setSekolah(d.nama); tampilDaftar(); }
['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, () => aktif = Date.now(), { passive: true }));
// niat: kursor/jari mendekati menu → datanya disiapkan sebelum diklik
document.addEventListener('pointerover', e => { const a = e.target.closest && e.target.closest('#nav a'); if (a && S.tok) { const k = kunciHal(a.dataset.p); if (basi(k)) ambil([k], true); } }, { passive: true });

document.addEventListener('DOMContentLoaded', () => {
  try { document.documentElement.dataset.theme = localStorage.getItem('cbt_theme') || 'dark'; } catch (e) {}
  $('ld').remove();
  try { const p = JSON.parse(localStorage.getItem('tka_publik')); if (p) terapkanPublik(p); } catch (e) {}
  const m = ss.ambil('tka_masuk');
  if (m && m.tok) { // muat ulang halaman: langsung kembali ke tempat semula
    Object.assign(S, { tok: m.tok, u: m.u, page: m.page, kode: m.kode });
    if (m.u.peran === 'Siswa') { openGate(); if (m.kode) { $('tk').value = m.kode; cekTokenUI(); } }
    else { D = ss.ambil('tka_data') || {}; Object.values(D).forEach(x => x.basi = true); openStaff(); }
  } else view('v-login');
  api('infoPublik', [], d => { terapkanPublik(d); simpanPublik(d.nama, d.terbuka); }, true, () => {});
  $('tk').addEventListener('keydown', e => { if (e.key === 'Enter') cekTokenUI(); });
});
