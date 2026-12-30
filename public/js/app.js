/** CBT CORE — Frontend SPA. URL tidak pernah berubah; token sesi hanya di memori JS. */
const S = { tok: null, u: null, page: 'overview', cache: {}, ses: null, soal: [], jw: {}, i: 0, sisa: 0, q: {}, ch: {}, tm: null, sv: null, rf: null, busy: 0 };
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const view = id => document.querySelectorAll('.view').forEach(v => v.hidden = v.id !== id);
function toast(m, t) { const e = $('toast'); e.textContent = m; e.className = 'toast-x show ' + (t || ''); clearTimeout(e._t); e._t = setTimeout(() => e.className = 'toast-x', 3500); }
function dlg(t, b, fn) { $('dT').textContent = t; $('dB').textContent = b; $('dlg').hidden = false; $('dOk').onclick = () => { dlgClose(); fn(); }; }
function dlgClose() { $('dlg').hidden = true; }
function theme() { const n = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = n; try { localStorage.setItem('cbt_theme', n); } catch (e) {} Object.values(S.ch).forEach(c => c.update()); }

/** Pemanggil backend: loading bar, error handler, auto-logout jika sesi berakhir */
const AT = {}, IN = {}, V = {}, BACA = ['dashboard', 'tabel', 'getPengaturan', 'infoDaftar', 'cekToken'];
const hapusUmur = () => Object.keys(AT).forEach(k => delete AT[k]);
const sudah = {};
function lib(src, cb) {
  if (!sudah[src]) sudah[src] = new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { delete sudah[src]; s.remove(); no(); }; document.head.appendChild(s); });
  sudah[src].then(cb || (() => {}), () => toast('Pustaka gagal dimuat, periksa koneksi.', 'err'));
}
const CHART = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.min.js', XL = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
function api(fn, args, ok, quiet, fail) {
  if (!quiet) { S.busy++; $('bar').classList.add('on'); }
  const done = () => { if (!quiet && --S.busy <= 0) $('bar').classList.remove('on'); };
  const err = m => { if (/Sesi berakhir/.test(m)) { toast(m, 'err'); return logout(true); } fail ? fail(m) : (toast(m || 'Gagal', 'err'), unlock()); };
  if (!API_URL || API_URL.indexOf('ISI_') === 0) { done(); return err('API_URL belum diisi di js/config.js'); }
  fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ fn: fn, args: args }) })
    .then(r => r.json())
    .then(r => { done(); r && r.success ? (BACA.includes(fn) || hapusUmur(), ok && ok(r.data, r.message)) : err(r && r.message); },
          e => { done(); err('Gagal terhubung ke server: ' + e.message); });
}

function unlock() { document.querySelectorAll('#gI button:disabled').forEach(b => { b.disabled = false; b.textContent = 'Mulai Kerjakan Ujian'; }); }

// ── Login / Logout ──
let tipe = 'siswa';
function setTipe(t) { tipe = t; document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t)); $('lu').textContent = t === 'siswa' ? 'NISN' : 'ID Staf / Username'; tampilDaftar(); }
// ── Daftar peserta (nama, instansi, email, password + kode verifikasi email) ──
const DF = { terbuka: false };
function tampilDaftar() { $('ldf').hidden = !(DF.terbuka && tipe === 'siswa'); }
function muatDaftar() { api('infoDaftar', [], d => { DF.terbuka = d.terbuka; tampilDaftar(); }, true, () => {}); }
function bukaDaftar(e) { e.preventDefault(); view('v-daftar'); }
function daftarUI(e) {
  e.preventDefault(); const b = $('dfb'), ids = ['d_nama', 'd_sek', 'd_kls', 'd_nisn', 'd_pw'], v = ids.map(i => $(i).value.trim()); b.disabled = true;
  api('daftarPeserta', [{ nama: v[0], sekolah: v[1], kelas: v[2], nisn: v[3], password: v[4] }], (d, m) => {
    b.disabled = false; ids.forEach(i => $(i).value = ''); setTipe('siswa'); $('un').value = d.nisn; view('v-login'); $('pw').focus(); toast(m + ' Masuk dengan NISN dan kata sandi.', 'ok');
  }, false, m => { b.disabled = false; toast(m, 'err'); });
}
function doLoginUI(e) {
  e.preventDefault(); const b = $('lb'); b.disabled = true;
  api('doLogin', [$('un').value, $('pw').value, tipe], d => {
    b.disabled = false; $('pw').value = ''; S.tok = d.token; S.u = d.user;
    try { sessionStorage.setItem('cbt_sesi', JSON.stringify(d)); } catch (e) {}
    d.user.peran === 'Siswa' ? openGate() : openStaff();
  }, false, m => { b.disabled = false; toast(m, 'err'); });
}
function logout(silent) {
  try { sessionStorage.removeItem('cbt_sesi'); } catch (e) {}
  hapusUmur(); S.fl = false; Object.keys(IN).forEach(k => IN[k] = false);
  guardOff(); $('lck').hidden = true; $('wrn').hidden = true;
  if (S.tok && !silent) api('doLogout', [S.tok], null, true);
  [S.tm, S.sv, S.rf].forEach(clearInterval); Object.values(S.ch).forEach(c => c.destroy());
  Object.assign(S, { tok: null, u: null, cache: {}, ch: {}, q: {}, jw: {}, soal: [] }); view('v-login');
}

// ── Peserta: token → ujian ──
function openGate() { $('gN').textContent = S.u.nama; $('gK').textContent = 'NISN ' + S.u.id + ' · ' + S.u.sekolah + ' · Kelas ' + S.u.kelas; $('gI').innerHTML = ''; $('tk').value = ''; view('v-gate'); }
function cekTokenUI() {
  api('cekToken', [S.tok, $('tk').value], d => {
    S.ses = d;
    $('gI').innerHTML = `<div class="gl in"><b>${esc(d.mapel)}</b><div class="mut small">${d.durasi} menit · ${d.jumlah} soal</div><div class="mut small">PG ${d.komposisi.PG} · PG Kompleks ${d.komposisi.PGK} · Benar/Salah ${d.komposisi.BS}</div>${d.mulai || d.selesai ? `<div class=\"mut small\">Jadwal: ${fmtJ(d.mulai)} – ${fmtJ(d.selesai)} WIB</div>` : ''}
      <button class="btn-p w-100 mt-3" onclick="mulai()">Mulai Kerjakan Ujian <i class="bi bi-arrow-right"></i></button></div>`;
  });
}
const lsKey = () => 'cbt_' + S.ses.idSesi + '_' + S.u.id;
function mulai() {
  reqFs(); // harus di dalam klik pengguna agar layar penuh diizinkan browser
  const mb = document.querySelector('#gI button'); if (mb) { mb.disabled = true; mb.textContent = 'Menyiapkan soal…'; }
  api('mulaiUjian', [S.tok, S.ses.idSesi], d => {
    if (d.terkunci) return showLock(); $('lck').hidden = true;
    if (d.selesai) return hasil(d.hasil);
    Object.assign(S, { soal: d.soal, jw: d.jawaban || {}, sisa: d.sisa, i: 0, q: {} });
    try { const l = JSON.parse(localStorage.getItem(lsKey()) || 'null'); if (l) Object.keys(l.q || {}).forEach(id => { S.jw[id] = l.jw[id]; S.q[id] = l.q[id]; }); } catch (e) {}
    $('eM').textContent = S.ses.mapel; $('eS').textContent = S.u.nama + ' · NISN ' + S.u.id;
    view('v-exam'); drawQ(); startTimer(); flush(); guardOn();
  });
}
const KN = { PG: 'Pilihan Ganda', PGK: 'PG Kompleks (jawaban lebih dari satu)', BS: 'Benar / Salah' };
const pilihan = id => ((S.jw[id] || {}).j || '').split(',').filter(Boolean);
const lengkap = q => q.kat === 'BS' ? pilihan(q.id).length === q.opsi.length : pilihan(q.id).length > 0;
function drawQ() {
  const q = S.soal[S.i]; if (!q) return; const a = S.jw[q.id] || {}, p = pilihan(q.id);
  $('qNo').textContent = `Soal ${S.i + 1} dari ${S.soal.length}`; $('qB').textContent = KN[q.kat];
  $('qTx').textContent = q.teks; tampilGambar(q.img);
  $('qOp').innerHTML = q.opsi.map((o, k) => q.kat === 'BS'
    ? `<div class="opt"><span class="flex-grow-1">${esc(o.t)}</span>${['B', 'S'].map(v => `<button class="btn-g act ${p.includes(o.k + ':' + v) ? 'on' : ''}" onclick="pilih('${o.k}','${v}')">${v === 'B' ? 'Benar' : 'Salah'}</button>`).join('')}</div>`
    : `<button class="opt ${p.includes(o.k) ? 'sel' : ''}" aria-pressed="${p.includes(o.k)}" onclick="pilih('${o.k}')"><span class="ltr">${'ABCDE'[k]}</span><span>${esc(o.t)}</span></button>`).join('');
  $('qR').checked = !!a.r; drawGrid();
}
function drawGrid() {
  let t = 0, r = 0, h = '';
  S.soal.forEach((q, k) => {
    const a = S.jw[q.id] || {}, ok = lengkap(q); if (ok) t++; if (a.r) r++;
    h += `<button class="gb ${a.r ? 'rg' : ok ? 'tj' : ''} ${k === S.i ? 'cur' : ''}" onclick="jump(${k})">${k + 1}</button>`;
  });
  $('qGrid').innerHTML = h; $('qSt').textContent = `${t} terjawab · ${r} ragu-ragu · ${S.soal.length - t} belum lengkap`;
}
/** Optimistic UI: UI + localStorage instan, sinkron ke server di latar belakang (batch) */
function queue(id) {
  const a = S.jw[id]; S.q[id] = { id: id, j: a.j || '', r: a.r ? 1 : 0 };
  try { localStorage.setItem(lsKey(), JSON.stringify({ jw: S.jw, q: S.q })); } catch (e) {}
  $('eSv').textContent = 'Menyimpan…'; if (Object.keys(S.q).length >= 5) flush();
}
function pilih(k, v) {
  const q = S.soal[S.i], c = S.jw[q.id] || {}; let p = pilihan(q.id);
  if (q.kat === 'BS') p = p.filter(x => x[0] !== k).concat(k + ':' + v);
  else if (q.kat === 'PGK') p = p.includes(k) ? p.filter(x => x !== k) : p.concat(k);
  else p = p.includes(k) ? [] : [k];
  S.jw[q.id] = { j: p.sort().join(','), r: c.r }; queue(q.id); drawQ();
}
function ragu() { const q = S.soal[S.i], c = S.jw[q.id] || {}; S.jw[q.id] = { j: c.j || '', r: $('qR').checked }; queue(q.id); drawGrid(); }
function jump(k) { S.i = k; drawQ(); } // kirim berkala, bukan tiap klik
document.addEventListener('visibilitychange', () => { if (document.hidden && S.ses && AC.on) flush(); });
function nav(d) { jump(Math.min(S.soal.length - 1, Math.max(0, S.i + d))); }
function flush(cb) {
  if (S.fl) return cb && setTimeout(() => flush(cb), 300); // satu pengiriman pada satu waktu
  const b = Object.values(S.q); if (!b.length) return cb && cb();
  S.fl = true;
  api('simpan', [S.tok, S.ses.idSesi, b], () => {
    S.fl = false;
    b.forEach(x => { const c = S.q[x.id]; if (c && c.j === x.j && c.r === x.r) delete S.q[x.id]; });
    try { localStorage.setItem(lsKey(), JSON.stringify({ jw: S.jw, q: S.q })); } catch (e) {}
    $('eSv').textContent = 'Tersimpan ' + new Date().toLocaleTimeString('id-ID'); cb && cb();
  }, true, m => { S.fl = false; $('eSv').textContent = 'Offline — jawaban aman di perangkat'; if (/terkunci/i.test(m)) return showLock(); if (/habis/i.test(m)) return submit(true); cb && cb(); });
}
const fmt = s => { s = Math.max(0, s); return [Math.floor(s / 3600), Math.floor(s % 3600 / 60), s % 60].map(x => String(x).padStart(2, '0')).join(':'); };
function startTimer() {
  [S.tm, S.sv].forEach(clearInterval); $('eT').textContent = fmt(S.sisa);
  S.tm = setInterval(() => { S.sisa--; $('eT').textContent = fmt(S.sisa); $('eT').parentElement.classList.toggle('warn', S.sisa < 300); if (S.sisa <= 0) submit(true); }, 1000);
  S.sv = setInterval(() => flush(), 8000);
}
function confirmFinish() { dlg('Selesaikan ujian?', 'Jawaban akan dikunci dan dinilai. Anda tidak dapat kembali ke ruang ujian.', () => submit(false)); }
function submit(auto) {
  [S.tm, S.sv].forEach(clearInterval); if (auto) toast('Waktu habis, ujian diserahkan otomatis.', 'err');
  flush(() => api('selesai', [S.tok, S.ses.idSesi], d => { try { localStorage.removeItem(lsKey()); } catch (e) {} hasil(d); },
    false, m => { toast(m, 'err'); setTimeout(() => submit(auto), 5000); }));
}
function hasil(d) {
  guardOff(); $('lck').hidden = true;
  $('rM').textContent = 'Nilai ' + d.mapel; $('rN').textContent = d.nilai; $('rV').textContent = d.predikat; $('rV').className = 'pill ' + (d.predikat === 'Kurang' ? 'er' : 'ok');
  $('rDet').textContent = `${d.benar} dari ${d.total} soal benar. Skala 0-100: Memadai ≥ ${d.pg.memadai}, Baik ≥ ${d.pg.baik}, Istimewa ≥ ${d.pg.istimewa}.`;
  view('v-result');
}

// ── Admin / Operator ──
const NAV = [['overview', 'Overview', 'bi-house-door', 'DASHBOARD SIMULASI TKA'], ['siswa', 'Peserta & Akun', 'bi-people', 'MANAJEMEN PESERTA'], ['guru', 'Akun Operator', 'bi-person-badge', 'MANAJEMEN AKUN OPERATOR'], ['sesi', 'Sesi & Token', 'bi-calendar-check', 'SESI UJIAN & TOKEN AKSES'],
  ['soal', 'Bank Soal', 'bi-book', 'BANK SOAL TKA'], ['monitoring', 'Monitoring Ujian', 'bi-bar-chart', 'MONITORING UJIAN REAL-TIME'], ['pelanggaran', 'Pelanggaran', 'bi-shield-exclamation', 'LOG PELANGGARAN & KUNCI UJIAN'], ['rekap', 'Rekap Skor', 'bi-file-earmark-bar-graph', 'REKAP NILAI TKA'], ['pengaturan', 'Pengaturan', 'bi-gear', 'PENGATURAN SISTEM']];
const LBL = { Sekolah: 'Asal Sekolah', Mapel: 'Mata Uji', Kategori: 'Bentuk', Hasil: 'Predikat', JumlahBenar: 'Benar', WaktuMulai: 'Mulai', WaktuSelesai: 'Selesai', ID_Sesi: 'ID Sesi', ID_Soal: 'ID Soal' };
function openStaff() {
  const items = NAV.filter(n => !(['siswa', 'guru', 'pengaturan'].includes(n[0]) && S.u.peran !== 'Admin'));
  $('nav').innerHTML = items.map(n => `<a data-p="${n[0]}" onclick="go('${n[0]}')"><i class="bi ${n[2]}"></i>${n[1]}</a>`).join('');
  lib(CHART); lib(XL); view('v-staff'); go('overview'); clearInterval(S.rf);
  items.slice(1).forEach((n, k) => setTimeout(() => load(n[0], true), 150 * (k + 1))); // prefetch: pindah menu terasa instan
  S.rf = setInterval(() => { if (!document.hidden && ['overview', 'monitoring', 'pelanggaran'].includes(S.page)) { AT[S.page] = 0; load(S.page, true); } }, 15000);
}
function go(p) {
  S.page = p; $('side').classList.remove('open');
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.dataset.p === p));
  const n = NAV.find(x => x[0] === p); $('pT').textContent = n[3]; $('pS').textContent = S.u.nama + ' · ' + S.u.peran;
  if (S.cache[p]) render(p, S.cache[p]); else $('pg').innerHTML = '<div class="sk"></div>'; // tampil instan dari cache
  if (S.cache[p] || !IN[p]) load(p, !!S.cache[p]);
}
function load(p, quiet) {
  if (quiet && (IN[p] || Date.now() - AT[p] < 30000)) return; // data masih segar: 0 panggilan
  const v = V[p] = (V[p] || 0) + 1, tok = S.tok; IN[p] = true;
  api(p === 'overview' ? 'dashboard' : p === 'pengaturan' ? 'getPengaturan' : 'tabel', ['overview', 'pengaturan'].includes(p) ? [S.tok] : [S.tok, p === 'monitoring' ? 'rekap' : p], d => {
    if (v !== V[p] || tok !== S.tok) return; // respons lama diabaikan
    IN[p] = false; AT[p] = Date.now();
    const sama = JSON.stringify(d) === JSON.stringify(S.cache[p]); S.cache[p] = d;
    if (S.page === p && !(sama && quiet)) render(p, d);
  }, quiet, m => { IN[p] = false; toast(m, 'err'); });
}
function render(p, d) { p === 'overview' ? overview(d) : p === 'pengaturan' ? pengaturan(d) : table(p, d); }
function overview(d) {
  if (typeof Chart === 'undefined') return lib(CHART, () => S.page === 'overview' && overview(d));
  Chart.defaults.animation = false;
  const g = d.pg, L = Object.keys(d.kat);
  const K = [['Total Peserta', d.total, 'c-blue'], ['Selesai', d.selesai, 'c-green'], ['Rata-rata Nilai', d.rata, 'c-cyan'], ['Mengerjakan', d.mengerjakan, 'c-purple'], ['Belum Mulai', d.belum, 'c-orange']];
  $('pg').innerHTML = `<div class="mut small mb-2">Predikat: Memadai ≥ ${g.memadai} · Baik ≥ ${g.baik} · Istimewa ≥ ${g.istimewa}</div><div class="row g-3 mb-3">${K.map(k => `<div class="col-6 col-xl"><div class="kpi ${k[2]}"><small>${k[0]}</small><b>${k[1]}</b></div></div>`).join('')}</div>
  <div class="row g-3 mb-3"><div class="col-md-6"><div class="gl cd"><h6>Sebaran Predikat</h6><div class="cv"><canvas id="c1"></canvas></div></div></div>
  <div class="col-md-6"><div class="gl cd"><h6>Pengerjaan Berdasarkan Hari</h6><div class="cv"><canvas id="c3"></canvas></div></div></div></div>
  <div class="gl cd"><h6>Aktivitas Ujian Terbaru</h6><div class="tw"><table><tr><th>NISN</th><th>Nama</th><th>Sekolah</th><th>Kelas</th><th>Status</th><th>Nilai</th></tr>
  ${d.recent.map(r => `<tr><td>${esc(r.nisn)}</td><td>${esc(r.nama)}</td><td>${esc(r.sekolah)}</td><td>${esc(r.kelas)}</td><td>${bd(r.status)}</td><td>${esc(r.nilai)}</td></tr>`).join('') || '<tr><td colspan="6" class="mut">Belum ada aktivitas.</td></tr>'}</table></div></div>`;
  const tx = '#9aa3c7', op = { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { ticks: { color: tx } }, y: { beginAtZero: true, ticks: { color: tx, precision: 0 } } } };
  Object.values(S.ch).forEach(c => c.destroy());
  S.ch.a = new Chart($('c1'), { type: 'bar', data: { labels: L, datasets: [{ data: L.map(k => d.kat[k]), backgroundColor: ['#fb7185', '#fbbf24', '#34d399', '#22d3ee'], borderRadius: 6 }] }, options: op });
  S.ch.c = new Chart($('c3'), { type: 'bar', data: { labels: ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'], datasets: [{ data: d.hari, backgroundColor: '#7c6cff', borderRadius: 6 }] }, options: op });
}
const bd = s => `<span class="bd s-${String(s).split(' ')[0]}">${esc(s)}</span>`;
const TB = {
  siswa: [['bi-download', 'Template', "tpl('siswa')"], ['bi-upload', 'Import Excel/CSV', "pick('siswa')"]],
  soal: [['bi-download', 'Template', "tpl('soal')"], ['bi-upload', 'Import Excel/CSV', "pick('soal')"]],
  rekap: [['bi-file-earmark-excel', 'Export Excel', 'exportRekap()']],
  guru: [['bi-person-plus', 'Tambah Operator', 'formGuru()']]
};
function table(p, d) {
  const act = !!ACT[p]; let rows = p === 'pelanggaran' ? d.rows.slice().reverse() : d.rows;
  if (p === 'monitoring') { // hanya peserta yang sedang mengerjakan, dengan kolom yang relevan
    rows = rows.filter(r => r[d.cols.indexOf('Status')] === 'Mengerjakan');
    const pick = ['ID_Sesi', 'NISN', 'Nama', 'Status', 'WaktuMulai'].map(c => d.cols.indexOf(c)).filter(i => i > -1);
    rows = rows.map(r => pick.map(i => r[i])); d = Object.assign({}, d, { cols: pick.map(i => d.cols[i]) });
  }
  S.rows = rows; S.cols = d.cols;
  $('pg').innerHTML = `<div class="gl cd"><div class="d-flex gap-2 mb-3 flex-wrap align-items-center"><input id="sq" placeholder="Cari data…" aria-label="Cari" oninput="srch('${p}')" style="max-width:300px"><span class="mut small" id="cnt"></span>
  <span class="ms-auto d-flex gap-2 flex-wrap">${(TB[p] || []).filter(b => !b[3] || S.u.peran === 'Admin').map(b => `<button class="btn-g act" onclick="${b[2]}"><i class="bi ${b[0]}"></i> ${b[1]}</button>`).join('')}</span></div>
  <div class="tw"><table><thead><tr>${d.cols.map(c => `<th>${esc(LBL[c] || c)}</th>`).join('')}${act ? '<th class="ak">Aksi</th>' : ''}</tr></thead><tbody id="tb"></tbody></table></div></div>`;
  tbody(p);
}
let _st; const srch = p => { clearTimeout(_st); _st = setTimeout(() => tbody(p), 250); }; // debounce pencarian
const fmtJ = s => { const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}:\d{2})$/.exec(String(s || '')); return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}` : '—'; }; // yyyy-MM-dd HH:mm → dd/MM/yyyy HH:mm
const ACT = { siswa: [['del', 'Hapus', 1]], guru: [['edit', 'Edit'], ['del', 'Hapus', 1]], sesi: [['edit', 'Edit'], ['tog', ''], ['acak', 'Acak Token'], ['del', 'Hapus', 1]], soal: [['del', 'Hapus', 1]], pelanggaran: [['kunci', 'Buka Kunci'], ['del', 'Hapus', 1]], monitoring: [['reset', 'Reset']], rekap: [['reset', 'Reset'], ['hrek', 'Hapus', 1]] };
function tbody(p) { // render maks. 200 baris; tombol aksi memakai indeks baris (tanpa escape string di onclick)
  const q = ($('sq') ? $('sq').value : '').toLowerCase(), si = S.cols.indexOf('Status'), pi = S.cols.indexOf('Peran'), adm = S.u.peran === 'Admin';
  S.fr = S.rows.filter(r => !q || r.join(' ').toLowerCase().includes(q));
  $('cnt').textContent = S.fr.length > 200 ? `Menampilkan 200 dari ${S.fr.length} data — gunakan pencarian` : S.fr.length + ' data';
  const btn = (r, i, a) => `<button class="btn-g act ${a[2] ? 'dg' : ''}" onclick="rowAct('${a[0]}',${i})">${a[0] === 'tog' ? (r[si] === 'Aktif' ? 'Nonaktifkan' : 'Aktifkan') : a[1]}</button>`;
  $('tb').innerHTML = S.fr.slice(0, 200).map((r, i) => `<tr>${r.map((c, x) => `<td>${x === si ? bd(c) : p === 'sesi' && (S.cols[x] === 'Mulai' || S.cols[x] === 'Selesai') ? esc(fmtJ(c)) : esc(String(c).length > 70 ? String(c).slice(0, 70) + '…' : c)}</td>`).join('')}${
    ACT[p] ? `<td class="nw">${ACT[p].filter(a => (adm || ['kunci', 'acak', 'buka', 'reset', 'hrek'].includes(a[0])) && !(p === 'guru' && r[pi] !== 'Guru')).map(a => btn(r, i, a)).join(' ')}</td>` : ''}</tr>`).join('') || `<tr><td colspan="${S.cols.length + 1}" class="mut">Tidak ada data.</td></tr>`;
}
// ── Excel: template, import, export (SheetJS, di browser) ──
const xl = () => typeof XLSX !== 'undefined' || (toast('Pustaka Excel belum termuat, coba lagi sebentar.', 'err'), false);
function xlsDown(f, h, rows) { if (!xl()) return; const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([h].concat(rows)), 'Data'); XLSX.writeFile(wb, f); }
const TPL = {
  siswa: ['template-peserta.xlsx', ['NISN', 'Nama', 'Asal_Sekolah', 'Kelas', 'Password'], [['0012345678', 'Contoh Peserta', 'SMP Contoh', '9A', '']]],
  soal: ['template-bank-soal.xlsx', ['ID_Soal', 'Mapel', 'Kategori', 'Pertanyaan', 'A', 'B', 'C', 'D', 'E', 'Kunci', 'Bobot', 'URL_Gambar'], [
    ['', 'Matematika', 'PG', '15% × 240 = ...', '30', '32', '36', '40', '', 'C', 1, ''],
    ['', 'Matematika', 'PGK', 'Manakah bilangan prima?', '2', '9', '11', '15', '', 'A,C', 1, ''],
    ['', 'Matematika', 'BS', 'Tentukan benar atau salah.', '1/2 = 0,5', '3² = 6', '√49 = 7', '', '', 'B,S,B', 1, '']]]
};
function tpl(k) { xlsDown(TPL[k][0], TPL[k][1], TPL[k][2]); }
function pick(k) { S.imp = k; $('fi').value = ''; $('fi').click(); }
function fileChosen(inp) {
  const f = inp.files[0]; if (!f || !xl()) return; const k = S.imp, rd = new FileReader();
  rd.onload = () => {
    let rows; try { const wb = XLSX.read(rd.result, { type: 'array' }); rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false }); } catch (e) { return toast('File tidak bisa dibaca.', 'err'); }
    if (!rows.length) return toast('File kosong atau tanpa baris data.', 'err');
    dlg('Import ' + rows.length + ' baris?', f.name + ' akan ditambahkan ke ' + (k === 'siswa' ? 'daftar peserta' : 'bank soal') + '. Data yang sudah ada dilewati.', () =>
      api(k === 'siswa' ? 'importSiswa' : 'importSoal', [S.tok, rows], (d, m) => {
        toast(m + (d.dilewati ? ' ' + d.dilewati + ' dilewati.' : '') + (d.galat.length ? ' ' + d.galat[0] : ''), d.galat.length ? 'err' : 'ok');
        if (d.kredensial && d.kredensial.length) xlsDown('kredensial-peserta-baru.xlsx', ['NISN', 'Nama', 'Asal_Sekolah', 'Kelas', 'PIN'], d.kredensial.map(c => [c.NISN, c.Nama, c.Sekolah, c.Kelas, c.PIN]));
        delete S.cache[S.page]; load(S.page);
      }));
  };
  rd.readAsArrayBuffer(f);
}
function exportRekap() { if (!S.fr || !S.fr.length) return toast('Tidak ada data untuk diekspor.', 'err'); xlsDown('rekap-skor-' + new Date().toISOString().slice(0, 10) + '.xlsx', S.cols.map(c => LBL[c] || c), S.fr); }
// ── Form akun operator ──
function frm(title, fields, fn, vals) { // field: [key, label, type | 'select:A|B', opsional, readonly]
  vals = vals || {}; $('fT').textContent = title;
  $('fB').innerHTML = fields.map(f => { const id = 'f_' + f[0], v = vals[f[0]] == null ? '' : vals[f[0]];
    return `<label for="${id}" class="small mut mt-2">${f[1]}</label>` + (f[2] === 'textarea' ? `<textarea id="${id}" rows="3" autocomplete="off">${esc(v)}</textarea>` : f[2].startsWith('select:') ? `<select id="${id}">${f[2].slice(7).split('|').map(o => `<option${o === v ? ' selected' : ''}>${o}</option>`).join('')}</select>` : `<input id="${id}" type="${f[2]}" value="${esc(v)}"${f[4] ? ' readonly' : ''} autocomplete="off">`); }).join('');
  $('frm').hidden = false;
  $('fOk').onclick = () => {
    const d = {}; fields.forEach(f => d[f[0]] = $('f_' + f[0]).value.trim());
    const bad = fields.find(f => !f[3] && !d[f[0]]); if (bad) return toast('Kolom "' + bad[1] + '" wajib diisi.', 'err');
    if (fields.some(f => f[2] === 'password' && d[f[0]] && d[f[0]].length < 6)) return toast('Kata sandi minimal 6 karakter.', 'err');
    $('frm').hidden = true; fn(d);
  };
}
const reload = p => { delete S.cache[p]; load(p); };
function formGuru(r) {
  const e = !!r;
  frm(e ? 'Edit Akun Operator' : 'Tambah Akun Operator', [['id', 'ID Operator / NIP', 'text', 0, e], ['nama', 'Nama Lengkap & Gelar', 'text'], ['mapel', 'Paket Soal yang dikelola (sama persis dengan Bank Soal)', 'text'], ['username', 'Username (kosong = ID)', 'text', 1], ['password', e ? 'Kata Sandi baru (kosongkan jika tidak diubah)' : 'Kata Sandi (min. 6 karakter)', 'password', e]],
    d => api(e ? 'editGuru' : 'tambahGuru', [S.tok, d], (x, m) => { toast(m, 'ok'); reload('guru'); }), e ? { id: r[0], nama: r[1], mapel: r[3], username: r[4] } : {});
}
function formSiswa() {
  frm('Tambah Peserta', [['nama', 'Nama Lengkap', 'text'], ['sekolah', 'Asal Sekolah', 'text'], ['kelas', 'Kelas', 'text'], ['nisn', 'NISN (10 digit)', 'text'], ['password', 'Kata sandi (kosong = PIN acak)', 'text', 1]],
    d => api('tambahSiswa', [S.tok, d], (x, m) => { reload('siswa'); x.pin ? dlg('Akun dibuat', 'NISN ' + x.nisn + ' — PIN: ' + x.pin + '. Catat sekarang.', () => {}) : toast(m, 'ok'); }));
}
function formSesi(r) {
  const e = !!r, yn = x => x === true || String(x).toUpperCase() === 'TRUE' ? 'Ya' : 'Tidak';
  frm(e ? 'Edit Sesi Ujian' : 'Tambah Sesi Ujian', [['id', 'ID Sesi (mis. SESI-02-FSK)', 'text', 0, e], ['mapel', 'Paket Soal (sama persis dengan Bank Soal)', 'text'], ['kelas', 'Kelas yang diizinkan (pisahkan koma; kosong = semua)', 'text', 1], ['token', 'Token (kosong = acak)', 'text', 1], ['durasi', 'Durasi (menit)', 'number'], ['mulai', 'Mulai (WIB; kosong = langsung bisa)', 'datetime-local', 1], ['selesai', 'Selesai (WIB; peserta baru tidak bisa mulai setelah ini; kosong = tanpa batas)', 'datetime-local', 1], ['status', 'Status', 'select:Aktif|Ditutup'], ['acakSoal', 'Acak urutan soal', 'select:Ya|Tidak'], ['acakOpsi', 'Acak pilihan jawaban', 'select:Ya|Tidak']],
    d => api('simpanSesi', [S.tok, d, e], (x, m) => { toast(m, 'ok'); reload('sesi'); }),
    e ? { id: r[0], mapel: r[1], kelas: r[2], token: r[3], durasi: r[4], mulai: String(r[5] || '').replace(' ', 'T'), selesai: String(r[6] || '').replace(' ', 'T'), status: r[7], acakSoal: yn(r[8]), acakOpsi: yn(r[9]) } : { durasi: 75, status: 'Aktif', acakSoal: 'Ya', acakOpsi: 'Tidak' });
}
const KEYC = { siswa: ['NISN'], guru: ['ID'], sesi: ['ID_Sesi'], soal: ['ID_Soal'], pelanggaran: ['ID_Sesi', 'NISN', 'Jenis', 'Waktu'] };
function hapusBaris(p, r) { // optimistic: baris hilang seketika, server menyusul
  const kv = KEYC[p].map(c => String(r[S.cols.indexOf(c)])), cat = { sesi: ' Rekap nilai sesi ini tidak ikut terhapus.', siswa: ' Rekap skor peserta tetap tersimpan.' }[p] || '';
  dlg('Hapus data ini?', kv.join(' · ') + ' akan dihapus permanen.' + cat, () => {
    V[p] = (V[p] || 0) + 1; IN[p] = false; S.rows = S.rows.filter(x => x !== r); if (S.cache[p]) S.cache[p].rows = S.cache[p].rows.filter(x => x !== r); tbody(p); toast('Data dihapus.', 'ok');
    api('hapus', [S.tok, p, kv], null, true, m => { toast(m, 'err'); reload(p); });
  });
}
function formSoal() {
  const g = S.u.peran === 'Guru';
  frm('Tambah Soal', [['id', 'ID Soal (kosong = otomatis)', 'text', 1], ['mapel', 'Mata Uji (sama persis dengan Sesi Ujian)', 'text', 0, g], ['kategori', 'Bentuk Soal (BS = Benar/Salah)', 'select:PG|PGK|BS'], ['teks', 'Pertanyaan / stimulus', 'textarea'], ['a', 'Pilihan / pernyataan A', 'text'], ['b', 'B', 'text'], ['c', 'C', 'text', 1], ['d', 'D', 'text', 1], ['e', 'E', 'text', 1],
    ['kunci', 'Kunci (PG: B · PGK: A,C · BS: B,S,B)', 'text'], ['bobot', 'Bobot (kosong = 1)', 'number', 1], ['url', 'URL gambar (opsional)', 'text', 1]],
    d => api('tambahSoal', [S.tok, d], (x, m) => { toast(m, 'ok'); reload('soal'); }), { mapel: g ? S.u.mapel : '', kategori: 'PG' });
}
function hapusSemua() {
  frm('Hapus SEMUA soal', [['k', 'Ketik HAPUS untuk konfirmasi (tidak bisa dibatalkan)', 'text']],
    d => d.k !== 'HAPUS' ? toast('Konfirmasi salah, tidak ada yang dihapus.', 'err') : api('hapusSemuaSoal', [S.tok], (x, m) => { toast(m, 'ok'); reload('soal'); }));
}
function rowAct(a, i) {
  const r = S.fr[i], p = S.page, g = n => r[S.cols.indexOf(n)];
  if (a === 'del') return hapusBaris(p, r);
  if (a === 'edit') return p === 'guru' ? formGuru(r) : formSesi(r);
  if (a === 'acak') return acak(g('ID_Sesi'));
  if (a === 'buka' || a === 'reset') return resetHasil(String(g('ID_Sesi')), String(g('NISN')), g('Nama'), false);
  if (a === 'hrek') return resetHasil(String(g('ID_Sesi')), String(g('NISN')), g('Nama'), true);
  if (a === 'kunci') return kunci(g('ID_Sesi'), String(g('NISN')));
  if (a === 'tog') { const si = S.cols.indexOf('Status'); r[si] = r[si] === 'Aktif' ? 'Ditutup' : 'Aktif'; tbody(p); api('statusSesi', [S.tok, g('ID_Sesi')], (x, m) => toast(m, 'ok'), true, m => { toast(m, 'err'); reload(p); }); }
}
TB.siswa.push(['bi-person-plus', 'Tambah Peserta', 'formSiswa()', 1]); TB.sesi = [['bi-plus-circle', 'Tambah Sesi', 'formSesi()', 1]]; TB.soal.push(['bi-plus-circle', 'Tambah Soal', 'formSoal()']); TB.soal.push(['bi-trash', 'Hapus Semua', 'hapusSemua()', 1]);
// ── Pengaturan ──
function pengaturan(d) {
  $('pg').innerHTML = `<div class="row g-3"><div class="col-lg-6"><div class="gl cd"><h6>Identitas &amp; Penilaian</h6>
    <label class="small mut" for="s_nm">Nama penyelenggara / instansi</label><input id="s_nm" maxlength="80" placeholder="mis. Panitia Seleksi Contoh" value="${esc(d.namaSekolah || '')}">
    <div class="small mut mt-3">Batas predikat (nilai 0-100)</div>
    <div class="row g-2">${[['s_a', 'Memadai', 'memadai'], ['s_b', 'Baik', 'baik'], ['s_c', 'Istimewa', 'istimewa']].map(x => `<div class="col-4"><label class="small mut" for="${x[0]}">${x[1]}</label><input id="${x[0]}" type="number" step="0.01" value="${esc(d.pg[x[2]])}"></div>`).join('')}</div>
    <label class="small mut mt-2" for="s_mx">Batas pelanggaran sebelum ujian dikunci (1-10)</label><input id="s_mx" type="number" min="1" max="10" value="${esc(d.maxLanggar)}">
    <label class="small mut mt-2" for="s_dft">Pendaftaran mandiri peserta</label><select id="s_dft"><option value="Ya"${d.daftarTerbuka ? ' selected' : ''}>Dibuka</option><option value="Tidak"${d.daftarTerbuka ? '' : ' selected'}>Ditutup</option></select>
    <button class="btn-p mt-3" onclick="simpanCfg()">Simpan Pengaturan</button></div></div>
  <div class="col-lg-6"><div class="gl cd"><h6>Ganti Kata Sandi Saya</h6>
    <label class="small mut" for="s_old">Sandi lama</label><input id="s_old" type="password" autocomplete="current-password">
    <label class="small mut mt-2" for="s_new">Sandi baru (min. 6 karakter)</label><input id="s_new" type="password" autocomplete="new-password">
    <button class="btn-p mt-3" onclick="ganti()">Ganti Sandi</button></div></div>
  <div class="col-12"><div class="gl cd"><h6>Data &amp; Sistem</h6><div class="d-flex gap-2 flex-wrap"><a class="btn-g act" href="${esc(d.ssUrl)}" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;text-decoration:none">Buka Database Supabase</a><button class="btn-g act" onclick="bersih()">Bersihkan Cache</button></div>
    <p class="mut small mt-2 mb-0">Gunakan "Bersihkan Cache" setelah mengubah data langsung di Supabase (Table Editor).</p></div></div></div>`;
}
function setSekolah(n) { // nama lembaga: login, sidebar, judul tab (disimpan lokal agar muncul instan)
  n = (n || '').trim(); const l = $('lsch'); l.textContent = n; l.hidden = !n; $('bsub').textContent = n || 'COMPUTER ASSISTED TEST';
  document.title = n ? n + ' — CBT Core' : 'CBT Core'; try { localStorage.setItem('cbt_nama', n); } catch (e) {}
}
function simpanCfg() { api('simpanPengaturan', [S.tok, { memadai: $('s_a').value, baik: $('s_b').value, istimewa: $('s_c').value, maxLanggar: $('s_mx').value, namaSekolah: $('s_nm').value, daftarTerbuka: $('s_dft').value === 'Ya' }], (d, m) => { S.cache.pengaturan = Object.assign(S.cache.pengaturan || {}, d); delete S.cache.overview; setSekolah(d.namaSekolah); DF.terbuka = d.daftarTerbuka; tampilDaftar(); toast(m, 'ok'); }); }
function ganti() { api('gantiSandi', [S.tok, $('s_old').value, $('s_new').value], (d, m) => { $('s_old').value = $('s_new').value = ''; toast(m, 'ok'); }); }
function bersih() { api('bersihkanCache', [S.tok], (d, m) => toast(m, 'ok')); }
function acak(id) { dlg('Acak token baru?', 'Token lama langsung tidak berlaku.', () => api('acakToken', [S.tok, id], (d, m) => { toast(m, 'ok'); load('sesi'); })); }
function buka(id, nisn) { // optimistic: baris hilang seketika, server menyusul di latar belakang
  dlg('Buka ulang akses?', 'Jawaban & rekap peserta ' + nisn + ' pada sesi ini akan direset.', () => {
    const keep = r => !(r[0] === id && String(r[1]) === nisn); S.rows = S.rows.filter(keep);
    ['monitoring', 'rekap'].forEach(x => { if (S.cache[x]) S.cache[x].rows = S.cache[x].rows.filter(keep); }); tbody(S.page); toast('Akses dibuka ulang.', 'ok');
    api('bukaUlang', [S.tok, id, nisn], null, true, m => { toast(m, 'err'); load(S.page); });
  });
}

/** Reset / Hapus hasil satu peserta agar bisa mengerjakan ulang. Menunggu server (loading bar) lalu baris hilang dari tabel. */
function resetHasil(id, nisn, nama, hapus) {
  const isi = `${nama} (${nisn}) · sesi ${id}. ` + (hapus
    ? 'Skor, jawaban, dan catatan pelanggaran peserta pada sesi ini dihapus permanen. Peserta dapat mengerjakan dari awal dengan token sesi.'
    : 'Skor dan jawaban dihapus; catatan pelanggaran tetap tersimpan sebagai arsip. Peserta dapat mengerjakan dari awal dengan token sesi.');
  dlg(hapus ? 'Hapus hasil peserta ini?' : 'Reset hasil peserta ini?', isi, () => api(hapus ? 'hapusHasil' : 'resetPeserta', [S.tok, id, nisn], (d, m) => {
    const ci = S.cols.indexOf('ID_Sesi'), ni = S.cols.indexOf('NISN'), keep = r => !(String(r[ci]) === id && String(r[ni]) === nisn);
    S.rows = S.rows.filter(keep); ['monitoring', 'rekap'].forEach(x => { if (S.cache[x]) S.cache[x].rows = S.cache[x].rows.filter(keep); });
    delete S.cache.overview; if (hapus) delete S.cache.pelanggaran; tbody(S.page); toast(m, 'ok');
  }, false, m => toast(m, 'err')));
}

// ── Anti-nyontek (sisi klien; penegakan kunci ada di server) ──
const AC = { on: false, last: 0, fs: false };
function reqFs() { const e = document.documentElement; if (e.requestFullscreen && !document.fullscreenElement) e.requestFullscreen().catch(() => {}); }
function guardOn() {
  AC.on = true; AC.fs = !!document.fullscreenElement; document.body.classList.add('noselect');
  $('wm').textContent = Array(80).fill(S.u.nama + ' · ' + S.u.id).join('   '); // watermark identitas: menyulitkan foto/screenshot disebar
}
function guardOff() { AC.on = false; document.body.classList.remove('noselect'); $('wm').textContent = ''; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }
function showLock() { AC.on = false; $('wrn').hidden = true; $('lck').hidden = false; }
function warn(t, b) { $('wT').textContent = t; $('wB').textContent = b; $('wrn').hidden = false; $('wOk').onclick = () => { $('wrn').hidden = true; reqFs(); }; }
function viol(j) {
  if (!AC.on || Date.now() - AC.last < 2500) return; AC.last = Date.now(); // blur + visibilitychange sering terpicu bersamaan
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
function kunci(id, nisn) { dlg('Buka kunci ujian?', 'Siswa ' + nisn + ' dapat melanjutkan dan hitungan pelanggaran direset.', () => api('bukaKunci', [S.tok, id, nisn], (d, m) => toast(m, 'ok'))); }

document.addEventListener('DOMContentLoaded', () => {
  try { document.documentElement.dataset.theme = localStorage.getItem('cbt_theme') || 'dark'; } catch (e) {}
  try { setSekolah(localStorage.getItem('cbt_nama') || ''); } catch (e) {}
  try { if (API_URL.indexOf('ISI_') !== 0) fetch(API_URL).then(r => r.json()).then(r => r && r.data && setSekolah(r.data.nama)).catch(() => {}); } catch (e) {} // pemanasan backend + ambil nama lembaga
  $('ld').style.opacity = 0; setTimeout(() => $('ld').remove(), 300); view('v-login'); muatDaftar();
  try { const d = JSON.parse(sessionStorage.getItem('cbt_sesi')); if (d) { S.tok = d.token; S.u = d.user; d.user.peran === 'Siswa' ? openGate() : openStaff(); } } catch (e) {}
  $('tk').addEventListener('keydown', e => { if (e.key === 'Enter') cekTokenUI(); });
});

/* ---------- Gambar soal ---------- */
// Link "bagikan" Google Drive adalah halaman web, bukan file gambar: ubah ke alamat gambarnya.
function sumberGambar(url) {
  const u = String(url || '').trim();
  const m = /^https?:\/\/(?:drive|docs)\.google\.com\//i.test(u) && (u.match(/\/d\/([\w-]{20,})/) || u.match(/[?&]id=([\w-]{20,})/));
  return m ? ['https://drive.google.com/thumbnail?id=' + m[1] + '&sz=w1600', 'https://lh3.googleusercontent.com/d/' + m[1] + '=w1600'] : [u];
}
function tampilGambar(url) {
  const img = $('qImg'), err = $('qImgErr');
  if (url && img.dataset.u === url && !img.hidden) return; // gambar sama: jangan muat ulang tiap klik jawaban
  img.dataset.u = url || '';
  img.onerror = null; img.removeAttribute('src'); img.hidden = !url; err.hidden = true;
  if (!url) return;
  const daftar = sumberGambar(url); let i = 0;
  img.onerror = () => {
    if (++i < daftar.length) { img.src = daftar[i]; return; }
    img.hidden = true; err.hidden = false;
  };
  err.querySelector('button').onclick = () => tampilGambar(url);
  img.src = daftar[0];
}
