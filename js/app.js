/* OBE CPL Tracker — frontend terpisah (GitHub Pages) + REST API Google Apps Script.
   Data dimuat SEKALI (bootstrap); navigasi & filter = 0 ms di browser. Satu-satunya pengaturan: GAS_URL di js/config.js. */
const S = { tok: null, d: null, nm: null, nl: null, ed: {}, base: {}, nc: {}, q: '', pg: 0, ang: 'ALL', ch: {}, must: false, dirty: false };
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = { g: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, s: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }, r: k => { try { localStorage.removeItem(k); } catch (e) {} } };
/* ── Jaringan: fetch ke REST API Apps Script (gas-pro-api) + optimasi (gas-scale-turbo) ── */
const API_URL = typeof GAS_URL === 'string' ? GAS_URL.trim() : '';
window.VC = (() => { const v = new URLSearchParams(location.search).get('v') || ''; return /^OBE-\d{4}-[0-9A-F]{8}$/.test(v) ? v : ''; })(); // kode verifikasi dari QR
const NET = { n: 0, t: null };
function netOn(d) { // indikator proses tipis di atas layar (muncul bila permintaan > 120 ms)
  NET.n = Math.max(0, NET.n + d); const b = $('netbar'); if (!b) return; clearTimeout(NET.t);
  if (NET.n > 0) NET.t = setTimeout(() => { b.hidden = false; }, 120); else b.hidden = true;
}
const isRead = fn => /^get/.test(fn) || ['bootstrap', 'statusAwal', 'verifyDocument', 'cekIntegritas', 'diagnosa'].indexOf(fn) >= 0;
async function kirim(body) { // POST text/plain → tanpa preflight CORS; credentials omit → tanpa cookie Google (aman di browser multi-akun)
  if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(API_URL)) throw Object.assign(new Error('Aplikasi belum diatur: isi GAS_URL di js/config.js dengan URL Web App yang berakhiran /exec.'), { biz: 1 });
  netOn(1);
  try {
    let r;
    try { r = await fetch(API_URL, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, credentials: 'omit', redirect: 'follow' }); }
    catch (e) { throw Object.assign(new Error('Tidak dapat terhubung ke server aplikasi. Periksa internet, dan pastikan deployment memakai Who has access: Anyone.'), { t: 1 }); }
    if (!r.ok) throw Object.assign(new Error('Server aplikasi menolak permintaan (HTTP ' + r.status + ').'), { t: 1 });
    const x = await r.text();
    try { return JSON.parse(x); } catch (e) { throw Object.assign(new Error('Server tidak mengembalikan data aplikasi. Pastikan deployment memakai Who has access: Anyone dan URL berakhiran /exec.'), { t: 1 }); }
  } finally { netOn(-1); }
}
const hasil = r => { if (r && r.success) return r; throw Object.assign(new Error(r ? r.message : 'Tidak ada respons server'), { biz: 1 }); };
// Penggabung: panggilan BACA dalam satu putaran event-loop dikirim sebagai SATU permintaan 'batch' (maks. 12)
const BQ = []; let bqT = null;
const antreBaca = (fn, a) => new Promise((res, rej) => { BQ.push({ fn, a, res, rej }); if (!bqT) bqT = setTimeout(kirimAntre, 0); });
async function kirimAntre() {
  const q = BQ.splice(0, 12); bqT = BQ.length ? setTimeout(kirimAntre, 0) : null;
  if (q.length === 1) { try { q[0].res(hasil(await kirim({ action: q[0].fn, args: q[0].a }))); } catch (e) { q[0].rej(e); } return; }
  try { const r = hasil(await kirim({ action: 'batch', calls: q.map(x => ({ action: x.fn, args: x.a })) })); q.forEach((x, i) => { try { x.res(hasil(r.data[i])); } catch (e) { x.rej(e); } }); }
  catch (e) { q.forEach(x => x.rej(e)); }
}
// Cache baca singkat + dedup permintaan kembar; setiap TULIS menaikkan epoch → cache dibuang (data tidak pernah basi setelah menyimpan)
const RC = {}, INF = {}; let EPOCH = 0;
const RC_FN = /^(getAkun|getRTL|getPL|getPengaturan|getLaporan|getUsulanKomp|getCadangan|getAnalisis|getBimbingan|getPortal|getLog|getLogo|getCatatan|getKomponen|getKompDosen|getPeserta)$/, RC_TTL = 60000;
const rcBersih = () => { EPOCH++; for (const k in RC) delete RC[k]; };
function api0(fn, ...a) {
  if (fn === 'catatGalat' || fn === 'logout') return kirim({ action: fn, args: a }).then(hasil);
  if (!isRead(fn)) { // tulis: langsung dikirim, data terbaru (boot) ikut kembali dalam respons yang sama
    rcBersih();
    return kirim({ action: fn, args: a, boot: 1 }).then(r => { if (r && r.boot) S.bootNext = { t: Date.now(), d: r.boot }; return hasil(r); });
  }
  const k = EPOCH + '|' + fn + '|' + JSON.stringify(a), c = RC[k];
  if (c && Date.now() - c.t < RC_TTL) return Promise.resolve(c.r);
  if (INF[k]) return INF[k];
  const ep = EPOCH, p = antreBaca(fn, a).then(r => { if (RC_FN.test(fn) && ep === EPOCH) RC[k] = { t: Date.now(), r }; return r; });
  INF[k] = p; p.then(() => delete INF[k], () => delete INF[k]);
  return p;
}
function prefetch() { // saat browser senggang: muat data menu lain dalam SATU permintaan → membuka menu terasa instan
  const t = S.tok, p = S.d && S.d.user.peran;
  const L = p === 'admin' ? ['getAkun', 'getRTL', 'getPL', 'getLaporan', 'getUsulanKomp', 'getPengaturan', 'getAnalisis'] : p === 'dosen' ? ['getRTL', 'getBimbingan', 'getUsulanKomp'] : p === 'mahasiswa' ? ['getPortal'] : [];
  (window.requestIdleCallback || (f => setTimeout(f, 800)))(() => { if (S.tok === t) L.forEach(fn => api0(fn, t).catch(() => {})); });
}
// Cuplikan bootstrap per tab (sessionStorage): muat ulang halaman tampil seketika, lalu diperbarui di latar
const bootSimpan = () => { try { sessionStorage.setItem('obe_boot', JSON.stringify({ tok: S.tok, d: S.raw })); } catch (e) {} };
const bootBaca = () => { try { const o = JSON.parse(sessionStorage.getItem('obe_boot') || 'null'); return o && o.tok === S.tok ? o.d : null; } catch (e) { return null; } };
const bootHapus = () => { try { sessionStorage.removeItem('obe_boot'); } catch (e) {} };
const api = async (fn, ...a) => { for (let i = 0; ; i++) { try { return await api0(fn, ...a); } catch (e) { if (!e.t || !/^(get|bootstrap|cek|verify|diagnosa)/.test(fn) || i >= 2) throw e; await new Promise(r => setTimeout(r, 700 * (i + 1))); } } };
function friendly(m) { m = String(m); return /lock/i.test(m) ? 'Sistem sedang sibuk. Coba lagi sebentar.' : /too many times|quota/i.test(m) ? 'Kuota layanan Google tercapai. Coba lagi beberapa menit lagi.' : /maximum execution time/i.test(m) ? 'Proses melebihi batas waktu. Coba lagi atau kurangi jumlah data.' : /failed to fetch|network|timeout/i.test(m) ? 'Koneksi bermasalah. Periksa jaringan lalu coba lagi.' : m; }
const call = (fn, ...a) => api(fn, S.tok, ...a).catch(e => { if (/Sesi/.test(e.message)) showLogin(); e.message = friendly(e.message); throw e; });
const deb = (f, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; };
const act = () => S.d.periode.find(p => p.status === 'aktif');
const pred = v => { const t = (S.d && S.d.predikat) || [85, 70, 55]; return v >= t[0] ? 'Sangat Baik' : v >= t[1] ? 'Baik' : v >= t[2] ? 'Cukup' : 'Kurang'; };
const STL = { tercapai: 'Tercapai', perhatian: 'Perhatian', belum: 'Belum Tercapai' }, COL = { tercapai: '#22B573', perhatian: '#F5A524', belum: '#E5484D' };
const bdg = s => `<span class="bdg ${s}">${STL[s]}</span>`;
const MENU = {
  admin: [['dash', 'Dashboard', 'bi-grid'], ['kur', 'Kurikulum', 'bi-book'], ['nilai', 'Input Nilai', 'bi-pencil-square'], ['peng', 'Pengampu', 'bi-people'], ['map', 'Pemetaan & Bobot', 'bi-diagram-3'], ['per', 'Periode & Kunci', 'bi-calendar-check'], ['rtl', 'Evaluasi & Tindak Lanjut', 'bi-clipboard-check'], ['heat', 'Heatmap Beban', 'bi-grid-3x3-gap'], ['lap', 'Pusat Laporan', 'bi-file-earmark-pdf'], ['log', 'Log Aktivitas', 'bi-clock-history'], ['dsn', 'Dosen', 'bi-person-workspace'], ['mhs', 'Mahasiswa', 'bi-mortarboard'], ['an', 'Analisis CPL', 'bi-graph-up'], ['pl', 'CPL → Profil Lulusan', 'bi-diagram-2'], ['set', 'Pengaturan', 'bi-gear'], ['mk', 'Capaian Kelas', 'bi-bar-chart-steps'], ['komp', 'Komponen Asesmen', 'bi-sliders']],
  dosen: [['dash', 'Dashboard', 'bi-grid'], ['nilai', 'Input Nilai', 'bi-pencil-square'], ['rtl', 'Evaluasi & Tindak Lanjut', 'bi-clipboard-check'], ['mk', 'Capaian Kelas', 'bi-bar-chart-steps'], ['komp', 'Komponen Asesmen', 'bi-sliders'], ['bim', 'Mahasiswa Bimbingan', 'bi-people']],
  mahasiswa: [['cap', 'Capaian Saya', 'bi-person-badge']]
};
const JNS = { cpl: 'Laporan CPL Prodi', rtl: 'Laporan Evaluasi CQI', mk: 'Portofolio Mata Kuliah', skpi: 'Pratinjau SKPI' };
const TTL = { dash: 'Dashboard Ketercapaian CPL', kur: 'Kurikulum OBE', nilai: 'Input Nilai', peng: 'Pengampu & Penugasan Kelas', map: 'Pemetaan & Pembobotan', per: 'Periode & Kunci', rtl: 'Evaluasi & Tindak Lanjut', heat: 'Heatmap Beban Kurikulum', lap: 'Pusat Laporan', log: 'Log Aktivitas', dsn: 'Dosen & Akun', mhs: 'Direktori Mahasiswa', an: 'Analisis CPL', pl: 'CPL → Profil Lulusan', set: 'Pengaturan Instansi', mk: 'Capaian Mata Kuliah & CPMK', komp: 'Komponen Asesmen', bim: 'Mahasiswa Bimbingan', cap: 'Capaian Saya', pw: 'Ganti Kata Sandi' };

function toast(m, t) {
  const e = document.createElement('div'); e.className = 'toast ' + (t || ''); e.textContent = m; $('toasts').appendChild(e);
  setTimeout(() => e.remove(), 4000);
}
function chart(id, cfg) {
  if (!window.Chart || !$(id)) return;
  if (S.ch[id]) S.ch[id].destroy();
  Chart.defaults.font.family = 'Inter'; S.ch[id] = new Chart($(id), cfg);
}

/* ── Siklus sesi ── */
document.documentElement.dataset.theme = LS.g('theme') || 'light';
if (window.VC) { showLogin(); $('vfBox').hidden = false; $('vfC').value = window.VC; vfDoc(); } // dibuka dari QR dokumen
else { S.tok = LS.g('tok'); S.tok ? boot() : showLogin(); }
function showLogin() { S.tok = null; LS.r('tok'); bootHapus(); rcBersih(); $('boot').hidden = true; $('app').hidden = true; $('login').hidden = false; cekAwal(); }
/* ── Penyiapan pertama (produksi): bila belum ada admin aktif, layar masuk diganti formulir "Siapkan Aplikasi" ── */
function cekAwal() { api0('statusAwal').then(r => { if (r.data && r.data.perlu) setupShow(r.data); }).catch(() => {}); }
function setupShow(s) {
  const lf = $('login').querySelector('form'), f = $('setupF'), bisa = s.pemilik || s.kode;
  lf.hidden = true; f.hidden = false;
  f.innerHTML = `<h2>Siapkan Aplikasi</h2><p class="muted">Aplikasi baru terpasang dan belum memiliki admin. Buat akun admin prodi di sini; akun dosen dan mahasiswa nanti dibuat dari dalam aplikasi.</p>
  <div id="suErr" class="alert-err" hidden role="alert"></div>
  ${bisa ? '' : '<div class="alert-err" role="alert">Belum ada admin. Jalankan <b>mulaiSetup()</b> di editor Apps Script untuk mendapatkan email & sandi sementara admin, atau <b>kodePenyiapan()</b> untuk kode layar ini.</div>'}
  <label for="suN">Nama admin</label><input id="suN" required autocomplete="name" placeholder="mis. Admin Prodi Informatika" ${bisa ? '' : 'disabled'}>
  <label for="suE">Email admin</label><input id="suE" type="email" required autocomplete="username" value="${esc(s.email || '')}" ${bisa ? '' : 'disabled'}>
  <label for="suP">Kata sandi</label><input id="suP" type="password" required minlength="8" autocomplete="new-password" ${bisa ? '' : 'disabled'}>
  <small class="muted">Minimal 8 karakter, memuat huruf besar dan angka/simbol.</small>
  <label for="suP2">Ulangi kata sandi</label><input id="suP2" type="password" required autocomplete="new-password" ${bisa ? '' : 'disabled'}>
  ${!s.pemilik && s.kode ? '<label for="suK">Kode penyiapan (dari log kodePenyiapan())</label><input id="suK" required autocomplete="off">' : ''}
  <button id="suB" class="btn-p" type="submit" ${bisa ? '' : 'disabled'}>Siapkan & Masuk <i class="bi bi-arrow-right"></i></button>
  <p class="muted" style="font-size:12px;margin:4px 0 0">Saat pertama kali, database dibuat di Google Drive pemilik skrip. Proses ini dapat memakan waktu hingga 1 menit.</p>`;
}
async function doSetup(ev) {
  ev.preventDefault(); const b = $('suB'), er = $('suErr'); er.hidden = true;
  if ($('suP').value !== $('suP2').value) { er.textContent = 'Ulangan kata sandi tidak sama.'; er.hidden = false; return; }
  b.disabled = true; b.textContent = 'Menyiapkan aplikasi… mohon tunggu';
  try {
    const r = await api0('siapkanAplikasi', { nama: $('suN').value, email: $('suE').value, sandi: $('suP').value, kode: $('suK') ? $('suK').value : '' });
    S.tok = r.data.token; LS.s('tok', S.tok); $('setupF').hidden = true; $('setupF').innerHTML = ''; $('login').querySelector('form').hidden = false;
    toast('Aplikasi siap. Selamat datang!', 'o'); await boot();
  } catch (e) {
    er.textContent = friendly(e.message); er.hidden = false; b.disabled = false; b.innerHTML = 'Siapkan & Masuk <i class="bi bi-arrow-right"></i>';
    if (/sudah memiliki admin/.test(e.message)) setTimeout(() => { $('setupF').hidden = true; $('login').querySelector('form').hidden = false; }, 1500);
  }
}
async function boot() {
  await new Promise(r => setTimeout(r, 0)); // tunggu seluruh skrip termuat
  const tok = S.tok, snap = bootBaca(), pasang = d => { S.raw = d; S.kv = S.kv || LS.g('kv') || ''; S.d = kurApply(S.raw); S.must = !!S.d.wajib; };
  if (snap) { pasang(snap); enter(); }
  try {
    const d = (await api('bootstrap', tok)).data; if (S.tok !== tok) return;
    if (!snap) { pasang(d); enter(); }
    else if (JSON.stringify(d) !== JSON.stringify(snap)) { // data berubah sejak cuplikan: perbarui diam-diam bila tidak ada isian yang belum disimpan
      pasang(d); kurSel(); perChip(); const on = document.querySelector('.view.on');
      if (on && !kurBusy() && R[on.id.slice(2)]) R[on.id.slice(2)]();
    }
    bootSimpan();
  } catch (e) { if (!snap || /Sesi/.test(e.message)) showLogin(); }
}
async function doLogin(ev) {
  ev.preventDefault(); const b = $('loginBtn'); b.disabled = true; $('loginErr').hidden = true;
  try {
    const r = await api('login', $('em').value, $('pw').value);
    S.tok = r.data.token; if ($('rem').checked) LS.s('tok', S.tok); $('pw').value = '';
    await boot(); if (r.data.wajib_ganti) { S.must = true; go('pw'); }
  } catch (e) { const x = $('loginErr'); x.textContent = e.message; x.hidden = false; }
  finally { b.disabled = false; }
}
function doLogout() { api('logout', S.tok).catch(() => {}); S.d = null; S.nc = {}; S.nm = null; showLogin(); }
/* ── Urutan sidebar per peran (dikelompokkan sesuai alur kerja) ── */
const NAVG = {
  admin: [['Utama', ['dash', 'an']], ['Kurikulum OBE', ['kur', 'map', 'pl', 'heat', 'komp']], ['Akademik', ['per', 'dsn', 'peng', 'mhs', 'nilai', 'mk']], ['Evaluasi & Laporan', ['rtl', 'lap']], ['Sistem', ['set', 'log', 'pw']]],
  dosen: [['Utama', ['dash']], ['Pembelajaran', ['mk', 'nilai', 'komp', 'bim']], ['Evaluasi', ['rtl']], ['Akun', ['pw']]],
  mahasiswa: [['Utama', ['cap']], ['Akun', ['pw']]]
};
function navHtml(peran, m) {
  const by = {}, used = new Set(); m.forEach(x => by[x[0]] = x); let h = '';
  const btn = x => `<button class="nv" data-s="${x[0]}" title="${esc(x[1])}" onclick="go('${x[0]}')"><i class="bi ${x[2]}"></i><span>${esc(x[1])}</span></button>`;
  (NAVG[peran] || []).forEach(g => { const it = g[1].filter(i => by[i]); if (!it.length) return; h += `<div class="ng" role="presentation">${esc(g[0])}</div>` + it.map(i => { used.add(i); return btn(by[i]); }).join(''); });
  const rest = m.filter(x => !used.has(x[0])); if (rest.length) h += '<div class="ng" role="presentation">Lainnya</div>' + rest.map(btn).join('');
  return h;
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') toggleNav(false); });

function enter() {
  const d = S.d, u = d.user, a = act();
  $('boot').hidden = true; $('login').hidden = true; $('app').hidden = false;
  $('prodiName').textContent = d.prodi.nama_prodi; $('whoN').textContent = u.nama; $('av').textContent = u.nama.trim()[0];
  $('whoR').textContent = { admin: 'Admin Prodi', dosen: 'Dosen', mahasiswa: 'Mahasiswa' }[u.peran];
  $('perChip').textContent = a ? a.semester + ' ' + a.tahun_ajaran + ' • Aktif' : 'Periode dikunci'; kurSel();
  if (S.d.demo && !$('demoB')) $('perChip').insertAdjacentHTML('afterend', '<span id="demoB" class="chip" style="background:var(--wn);color:#fff">Mode Demo • tidak disimpan</span>');
  const m = MENU[u.peran].concat([['pw', 'Ganti Kata Sandi', 'bi-key']]);
  $('nav').innerHTML = navHtml(u.peran, m); gsInit();
  go(S.must ? 'pw' : m[0][0]);
  prefetch();
}

/* ── Router instan: hanya tampil/sembunyi, URL tidak pernah berubah ── */
const R = { dash: rDash, kur: () => { rKur(); kurExtra(); }, nilai: rNilai, peng: rPeng, map: rMap, per: rPer, rtl: rRtl, heat: rHeat, lap: rLap, log: rLog, dsn: rDsn, mhs: rMhs, an: rAn, pl: rPL, set: rSet, mk: rMk, komp: rKomp, bim: rBim, cap: () => { rCap(); capExtra(); }, pw: rPw };
function go(id) {
  if (S.must && id !== 'pw') return toast('Ganti kata sandi awal terlebih dahulu.', 'e');
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + id));
  document.querySelectorAll('.nv').forEach(n => n.classList.toggle('on', n.dataset.s === id));
  const an = document.querySelector('.nv.on'); if (an) an.scrollIntoView({ block: 'nearest' });
  $('crumb').innerHTML = esc(S.d.prodi.nama_prodi) + (kurNow() ? ' / ' + esc(kurNow().nama) : '') + ' / <b>' + TTL[id] + '</b>';
  toggleNav(false); R[id](); window.scrollTo(0, 0);
}
function toggleNav(o) { $('side').classList.toggle('open', o); $('scrim').classList.toggle('open', o); document.body.style.overflow = o ? 'hidden' : ''; }
function toggleTheme() {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t; LS.s('theme', t);
}
async function refresh() { // memakai data terbaru yang ikut kembali bersama respons simpan (tanpa perjalanan tambahan)
  try { const b = S.bootNext; S.bootNext = null; S.raw = b && Date.now() - b.t < 5000 ? b.d : (await api('bootstrap', S.tok)).data; S.d = kurApply(S.raw); kurSel(); bootSimpan(); } catch (e) {}
}

/* ── Multi-kurikulum: filter di klien. Data mentah tetap di S.raw; "Semua" = perilaku lama ── */
const kurN_ = v => v === '' || v == null ? null : Number(v);
const kurList = () => (S.raw && S.raw.kur) || [];
const kurMulti = () => kurList().length > 1;
const kurNow = () => S.kv ? kurList().find(k => String(k.id) === S.kv) || null : null;
const kurOf = x => x && x.id_kurikulum ? String(x.id_kurikulum) : String((kurList()[0] || {}).id || '');
const kurRng = k => { const a = kurN_(k.angkatan_dari), b = kurN_(k.angkatan_sampai); return a === null && b === null ? 'Semua angkatan' : a === null ? 'Angkatan ' + b + ' dan sebelumnya' : b === null ? 'Angkatan ' + a + ' dan sesudahnya' : 'Angkatan ' + a + '–' + b; };
const kurCocok = (k, a) => k.status !== 'nonaktif' && (kurN_(k.angkatan_dari) === null || a >= kurN_(k.angkatan_dari)) && (kurN_(k.angkatan_sampai) === null || a <= kurN_(k.angkatan_sampai));
function kurAngC(ang, ks) { // sama dengan kurAng_ di server: rentang paling spesifik menang; tak cocok = kurikulum pertama
  const a = Number(ang), c = ks.filter(k => kurCocok(k, a));
  if (!c.length) return String(ks[0].id);
  c.sort((x, y) => (kurN_(y.angkatan_dari) === null ? -1e9 : kurN_(y.angkatan_dari)) - (kurN_(x.angkatan_dari) === null ? -1e9 : kurN_(x.angkatan_dari)));
  return String(c[0].id);
}
function kurApply(raw) {
  const ks = raw.kur || [];
  if (ks.length < 2) { S.kv = ''; return Object.assign({}, raw); }
  if (S.kcR !== raw) { S.kcR = raw; S.kc = {}; } // hasil filter disimpan per kurikulum: berganti kurikulum instan
  const first = String(ks[0].id), kOf = x => x.id_kurikulum ? String(x.id_kurikulum) : first;
  let kv = S.kv || '';
  if (raw.user.peran === 'mahasiswa') { // mahasiswa hanya melihat kurikulumnya sendiri (dari CPL yang punya capaian)
    const own = new Set((raw.cap || []).map(x => x.kode_cpl)), c0 = raw.cpl.find(c => own.has(c.kode_cpl));
    kv = c0 ? kOf(c0) : '';
  } else if (kv && !ks.some(k => String(k.id) === kv)) { kv = ''; S.kv = ''; }
  if (S.kc[kv]) return S.kc[kv];
  const d = Object.assign({}, raw); S.kc[kv] = d;
  if (!kv) return d;
  d.cpl = raw.cpl.filter(c => kOf(c) === kv);
  const cs = new Set(d.cpl.map(c => c.kode_cpl)), mkK = {};
  raw.mk.forEach(m => mkK[m.kode_mk] = kOf(m));
  d.mk = raw.mk.filter(m => kOf(m) === kv);
  d.map = raw.map.filter(m => cs.has(m.kode_cpl));
  const mp = new Set(d.map.map(m => m.kode_cpmk)), mpAll = new Set(raw.map.map(m => m.kode_cpmk));
  d.cpmk = raw.cpmk.filter(c => mkK[c.kode_mk] ? mkK[c.kode_mk] === kv : (mp.has(c.kode_cpmk) || !mpAll.has(c.kode_cpmk)));
  ['kohort', 'riwayat', 'cap'].forEach(k => { if (raw[k]) d[k] = raw[k].filter(x => cs.has(x.kode_cpl)); });
  if (raw.mhs) { const am = {}; d.mhs = raw.mhs.filter(m => (am[m.angkatan] = am[m.angkatan] || kurAngC(m.angkatan, ks)) === kv); }
  if (raw.pengampu) { const ms = new Set(d.mk.map(m => m.kode_mk)); d.pengampu = raw.pengampu.filter(x => ms.has(x.kode_mk)); }
  return d;
}
const kurCs = () => new Set(S.d.cpl.map(c => c.kode_cpl));
const kurAn = a => { if (!S.kv) return a; const s = kurCs(); return a.filter(x => s.has(x.l)); };
const kurRtl = a => { if (!S.kv) return a; const s = kurCs(); return a.filter(x => !x.kode_cpl || s.has(x.kode_cpl)); };
function kurSel() { // pemilih kurikulum di topbar: hanya tampil bila ada >1 kurikulum (dan bukan mahasiswa)
  const ks = kurList(), old = $('kurSel');
  if (ks.length < 2 || S.raw.user.peran === 'mahasiswa') { if (old) old.remove(); return; }
  const h = '<option value="">Semua kurikulum</option>' + ks.map(k => `<option value="${esc(k.id)}" ${String(k.id) === (S.kv || '') ? 'selected' : ''}>${esc(k.nama)}${k.status === 'nonaktif' ? ' (nonaktif)' : ''}</option>`).join('');
  if (old) { old.innerHTML = h; old.value = S.kv || ''; return; }
  $('perChip').insertAdjacentHTML('beforebegin', `<select id="kurSel" aria-label="Kurikulum yang ditampilkan" title="Kurikulum yang ditampilkan dan dikelola" style="width:auto;max-width:min(190px,38vw);height:36px;padding:0 8px;margin:0" onchange="kurPick(this.value)">${h}</select>`);
}
function kurBusy() { // perubahan belum disimpan yang terikat pada kurikulum terpilih
  if (S.dirty) return 'perubahan nilai';
  if (S.mp && JSON.stringify(S.mp) !== S.mb) return 'perubahan bobot pemetaan';
  if (kpDirty()) return 'perubahan komponen asesmen';
  const a = act();
  if (S.pe && a && S.d.pengampu && JSON.stringify(S.pe) !== JSON.stringify(S.d.pengampu.filter(x => x.id_periode === a.id).map(x => ({ nip: String(x.nip), kode_mk: x.kode_mk, kelas: x.kelas })))) return 'perubahan pengampu';
  if (S.ke || S.kf || S.ks) return 'formulir kurikulum yang sedang terbuka';
  return '';
}
function kurPick(v, ke) { // ganti kurikulum aktif; ke = halaman tujuan (opsional)
  v = String(v || '');
  if (v === (S.kv || '')) { if (ke) go(ke); return; }
  const b = kurBusy();
  if (b) { toast('Simpan atau batalkan ' + b + ' sebelum berganti kurikulum.', 'e'); kurSel(); return; }
  S.kv = v; LS.s('kv', v); S.d = kurApply(S.raw); dClr();
  S.mp = null; S.pe = null; S.pp = null; S.ke = null; S.kf = null; S.ks = null; S.dd = null;
  if (S.nm && !S.d.mk.some(m => m.kode_mk === S.nm)) { S.nm = null; S.nl = null; }
  if (S.kp && !S.d.mk.some(m => m.kode_mk === S.kp.mk)) S.kp = null;
  kurSel();
  const on = document.querySelector('.view.on'); go(ke || (on ? on.id.slice(2) : 'dash'));
}
function kurPilihan(ket) { // kartu pilih kurikulum untuk halaman penyusun struktur
  const raw = S.raw;
  return `<div class="cardx"><h4>Pilih kurikulum yang akan dikelola</h4><p class="muted" style="margin:4px 0 12px">${ket}</p><div class="grid g2">${kurList().map(k => { const id = String(k.id), nc = raw.cpl.filter(c => kurOf(c) === id).length, nm = raw.mk.filter(m => kurOf(m) === id).length;
    return `<button type="button" class="btn-s" style="height:auto;padding:14px;display:block;text-align:left;white-space:normal;width:100%" onclick="kurPick('${esc(id)}')"><b>${esc(k.nama)}</b>${k.status === 'nonaktif' ? ' <span class="muted">(nonaktif)</span>' : ''}<br><span class="muted">${esc(kurRng(k))} • ${nc} CPL • ${nm} MK</span></button>`; }).join('')}</div></div>`;
}
function kurGate(vid, judul) { // true = halaman diganti kartu pilih kurikulum (prodi >1 kurikulum, "Semua" terpilih)
  if (!kurMulti() || S.kv) return false;
  $(vid).innerHTML = `<div class="ph"><div><h2>${judul}</h2><p>Prodi ini memiliki ${kurList().length} kurikulum. Pilih satu kurikulum agar data tidak tercampur.</p></div></div>` + kurPilihan('Setiap kurikulum disusun terpisah. Anda dapat berganti kurikulum kapan saja dari pemilih di bagian atas.');
  return true;
}

/* ── Dashboard: filter angkatan diproses di klien ── */
function dist() {
  const d = S.d; if (!d.cap || !d.mhs) return null;
  const a = {}, s = {}, o = { 'Sangat Baik': 0, 'Baik': 0, 'Cukup': 0, 'Kurang': 0 };
  d.mhs.forEach(m => a[m.nim] = String(m.angkatan));
  d.cap.forEach(c => { if (S.ang !== 'ALL' && a[c.nim] !== String(S.ang)) return; (s[c.nim] = s[c.nim] || []).push(+c.nilai_capaian); });
  Object.values(s).forEach(v => o[pred(v.reduce((x, y) => x + y, 0) / v.length)]++);
  return o;
}
function rDash() {
  const d = S.d, amb = +d.prodi.ambang_cpl, ang = String(S.ang);
  const angs = ['ALL'].concat([...new Set(d.kohort.map(k => String(k.angkatan)).filter(a => a !== 'ALL'))].sort());
  const rows = d.cpl.filter(c => c.status === 'aktif').map(c => ({ c, k: d.kohort.find(k => k.kode_cpl === c.kode_cpl && String(k.angkatan) === ang) })).filter(r => r.k);
  const n = rows.length || 1, avg = rows.reduce((s, r) => s + r.k.rata_rata, 0) / n, tc = rows.filter(r => r.k.status === 'tercapai').length;
  const pl = rows.reduce((s, r) => s + r.k.persen_lulus_ambang, 0) / n, ds = dist();
  const kp = (l, v, sub, p) => `<div class="cardx kpi"><small>${l}</small><div class="v">${v}</div><div class="bar"><i style="width:${Math.min(100, p)}%"></i></div><div class="muted" style="margin-top:6px">${sub}</div></div>`;
  const warn = rows.filter(r => r.k.status !== 'tercapai');
  $('v-dash').innerHTML = `
  <div class="ph"><div><h2>Dashboard Ketercapaian CPL</h2><p>${esc(d.prodi.nama_prodi)} • ambang minimum ${amb}</p></div>
    <select id="fAng" aria-label="Angkatan" onchange="S.ang=this.value;rDash()">${angs.map(a => `<option value="${a}" ${a === ang ? 'selected' : ''}>${a === 'ALL' ? 'Semua angkatan' : 'Angkatan ' + a}</option>`).join('')}</select></div>
  <div class="grid g4">
    ${kp('Rata-rata capaian CPL', avg.toFixed(1), 'Ambang ' + amb, avg)}
    ${kp('CPL tercapai', tc + ' / ' + rows.length, 'Target kohort ' + d.prodi.ambang_persen_kohort + '% mahasiswa lulus ambang', rows.length ? tc / rows.length * 100 : 0)}
    ${kp('Mahasiswa di atas ambang', pl.toFixed(1) + '%', 'Rata-rata seluruh CPL', pl)}
    ${kp('Kelengkapan input nilai', (d.kelengkapan || 0) + '%', 'Periode aktif', d.kelengkapan || 0)}
  </div>
  <div class="grid ${ds ? 'g21' : ''}" style="margin:20px 0">
    <div class="cardx"><h4>Capaian per CPL vs ambang</h4><div class="chart"><canvas id="cBar" role="img" aria-label="Grafik capaian per CPL"></canvas></div></div>
    ${ds ? `<div class="cardx"><h4>Distribusi predikat lulusan</h4><div class="chart"><canvas id="cDon" role="img" aria-label="Distribusi predikat"></canvas></div></div>` : ''}
  </div>
  ${trendCard()}<h3 style="margin:0 0 12px">Ketercapaian butir CPL</h3>
  <div class="grid g2">${rows.map(r => `<div class="cardx cpl ${r.k.status === 'belum' ? 'belum' : ''}"><div class="top2"><span class="code">${esc(r.c.kode_cpl)}</span>${bdg(r.k.status)}</div>
    <b>${esc(r.c.nama)}</b><div class="pc"><span class="muted">${r.k.persen_lulus_ambang}% mhs lulus ambang</span><b>${r.k.rata_rata}%</b></div>
    <div class="bar"><i style="width:${Math.min(100, r.k.rata_rata)}%;background:${COL[r.k.status]}"></i></div></div>`).join('') || '<div class="cardx muted">Belum ada data nilai. Input nilai terlebih dahulu.</div>'}</div>
  <div class="cardx" style="margin-top:20px"><h4>Peringatan dini</h4>${warn.map(r => `<div class="warn">${esc(r.c.kode_cpl)} (${esc(r.c.nama)}) ${r.k.status === 'belum' ? 'di bawah' : 'mendekati'} ambang ${amb}: rata-rata ${r.k.rata_rata}.</div>`).join('') || '<div class="muted">Semua CPL memenuhi ambang.</div>'}</div>`;
  chart('cBar', { type: 'bar', data: { labels: rows.map(r => r.c.kode_cpl), datasets: [
    { label: 'Capaian', data: rows.map(r => r.k.rata_rata), backgroundColor: rows.map(r => COL[r.k.status]), borderRadius: 6 },
    { type: 'line', label: 'Ambang', data: rows.map(() => amb), borderColor: '#E5484D', borderDash: [6, 4], pointRadius: 0 }] },
    options: { responsive: true, maintainAspectRatio: false, scales: { y: { min: 0, max: 100 } } } });
  drawTrend(); if (ds) chart('cDon', { type: 'doughnut', data: { labels: Object.keys(ds), datasets: [{ data: Object.values(ds), backgroundColor: ['#22B573', '#3B6DF6', '#F5A524', '#E5484D'] }] },
    options: { responsive: true, maintainAspectRatio: false, cutout: '65%' } });
}

/* ── Kurikulum + audit kesehatan (dihitung di klien) ── */
function rKur() {
  const d = S.d, tot = {};
  d.map.forEach(m => tot[m.kode_cpl] = (tot[m.kode_cpl] || 0) + +m.bobot);
  const mkOf = c => [...new Set(d.map.filter(m => m.kode_cpl === c).map(m => (d.cpmk.find(x => x.kode_cpmk === m.kode_cpmk) || {}).kode_mk))].filter(Boolean);
  const orphan = d.cpmk.filter(c => !d.map.some(m => m.kode_cpmk === c.kode_cpmk)).length, iss = [];
  d.cpl.forEach(c => {
    if (Math.round(tot[c.kode_cpl] || 0) !== 100) iss.push(c.kode_cpl + ': total bobot ' + Math.round(tot[c.kode_cpl] || 0) + '% (harus 100%)');
    if (mkOf(c.kode_cpl).length < 2) iss.push(c.kode_cpl + ': hanya ' + mkOf(c.kode_cpl).length + ' MK pendukung (minimal 2)');
  });
  if (orphan) iss.push(orphan + ' CPMK belum dipetakan ke CPL');
  $('v-kur').innerHTML = `<div class="ph"><div><h2>Kurikulum & Taksonomi OBE</h2><p>${kurNow() ? esc(kurNow().nama) + ' • ' + esc(kurRng(kurNow())) + ' • ' : ''}${d.cpl.length} CPL • ${d.mk.length} mata kuliah • ${d.cpmk.length} CPMK</p></div></div>
  <div class="grid g21"><div class="grid">${d.cpl.map(c => `<div class="cardx"><div class="top2" style="display:flex;justify-content:space-between"><span class="code">${esc(c.kode_cpl)}</span><span class="muted">Ambang ${c.ambang_khusus || d.prodi.ambang_cpl}</span></div>
    <h4 style="margin:8px 0 4px">${esc(c.nama)}</h4><p class="muted" style="margin:0 0 8px">${esc(c.deskripsi)}</p>
    <div>${mkOf(c.kode_cpl).map(k => `<span class="code" style="margin-right:4px">${esc(k)}</span>`).join('')}</div></div>`).join('')}</div>
  <div class="cardx" style="align-self:start"><h4>Audit otomatis kurikulum</h4>
    ${iss.length ? iss.map(i => `<div class="warn">${esc(i)}</div>`).join('') : bdg('tercapai') + '<p class="muted">Semua aturan validasi terpenuhi.</p>'}</div></div>`;
}

/* ── Input nilai: optimistic UI, draf lokal, simpan batch ── */
const bad = v => v !== undefined && v !== '' && !(v >= 0 && v <= 100);
function rNilai() {
  const d = S.d;
  $('v-nilai').innerHTML = `<div class="ph"><div><h2>Input Nilai Mahasiswa</h2><p>Isi nilai komponen asesmen; CPL dihitung otomatis setelah disimpan.</p></div></div>
  <div class="tools"><select id="selMk" aria-label="Mata kuliah" onchange="loadNilai(this.value)"><option value="">Pilih mata kuliah…</option>${d.mk.map(m => `<option value="${esc(m.kode_mk)}" ${m.kode_mk === S.nm ? 'selected' : ''}>${esc(m.kode_mk)} — ${esc(m.nama)}</option>`).join('')}</select>
  <button class="btn-s" onclick="nlZero()">Isi kosong = 0</button><button class="btn-s" onclick="nlRevert()">Batalkan perubahan</button><button class="btn-s" onclick="nlTpl()"><i class="bi bi-download"></i> Template Excel</button><label class="btn-s" style="margin:0;text-transform:none;letter-spacing:0;cursor:pointer"><i class="bi bi-file-earmark-excel"></i> Impor .xlsx<input type="file" accept=".xlsx,.xls" hidden onchange="nlFile(this)"></label><input id="qN" placeholder="Cari nama atau NIM…" aria-label="Cari mahasiswa" value="${esc(S.q)}" oninput="srch(this.value)"></div><div id="nlImp"></div><div id="nlBox"></div>`;
  if (S.nm && S.nl) tblNilai();
}
const srch = deb(v => { S.q = v; S.pg = 0; tblNilai(); }, 250);
async function loadNilai(mk, kl) {
  S.nm = mk; S.pg = 0; S.dirty = false; if (!mk) { $('nlBox').innerHTML = ''; return; }
  const a = act(); if (!a) return toast('Periode dikunci: data hanya-baca.', 'e');
  const key = mk + '|' + (kl || ''); S.nk = key;
  if (S.nc[key]) useN(S.nc[key]); else $('nlBox').innerHTML = '<div class="skel"></div>'.repeat(5);
  try { const r = await call('getNilai', mk, a.id, kl); S.nc[key] = r.data; if (S.nk === key && !S.dirty) useN(r.data); } catch (e) { toast(e.message, 'e'); }
}
function useN(n) {
  S.nl = n; S.ed = {}; n.nilai.forEach(x => S.ed[x.nim + '|' + x.id_komponen] = x.nilai); S.base = Object.assign({}, S.ed);
  const dr = LS.g('dr_' + S.nm); if (dr) { try { Object.assign(S.ed, JSON.parse(dr)); S.dirty = true; toast('Draf lokal dipulihkan.'); } catch (e) {} }
  tblNilai();
}
function tblNilai() {
  const n = S.nl; if (!n || !$('nlBox')) return;
  const q = S.q.toLowerCase(), ls = n.mhs.filter(m => !q || m.nama.toLowerCase().includes(q) || m.nim.includes(q));
  const pages = Math.max(1, Math.ceil(ls.length / 15)); S.pg = Math.min(S.pg, pages - 1);
  const pg = ls.slice(S.pg * 15, S.pg * 15 + 15), filled = Object.values(S.ed).filter(v => v !== '').length;
  const kls = `<div class="tools"><select aria-label="Kelas" onchange="loadNilai(S.nm,this.value)">${(n.kelas || []).map(k => `<option ${k === n.kl ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select><span class="muted">${ls.length ? '' : 'Belum ada peserta di kelas ini. Atur di menu Pengampu.'}</span></div>`;
  $('nlBox').innerHTML = kls + `<div class="tw"><table><thead><tr><th>NIM</th><th>Nama</th>${n.kom.map(c => `<th>${esc(c.nama_komponen)} • ${esc(c.kode_cpmk)}<br><span class="muted">${c.bobot}%</span></th>`).join('')}</tr></thead>
  <tbody>${pg.map(m => `<tr><td>${esc(m.nim)}</td><td>${esc(m.nama)}</td>${n.kom.map(c => { const k = m.nim + '|' + c.id, v = S.ed[k];
    return `<td><input type="number" min="0" max="100" step="0.1" inputmode="decimal" data-k="${esc(k)}" value="${v === undefined ? '' : v}" oninput="cell(this)" aria-label="Nilai ${esc(m.nama)} ${esc(c.nama_komponen)}" class="${bad(v) ? 'bad' : ''}"></td>`; }).join('')}</tr>`).join('')}</tbody></table>
  <div class="pg"><span class="muted">${filled} nilai terisi • ${ls.length} mahasiswa</span><span id="svS" class="muted"></span><button class="btn-s" onclick="pgN(-1)" aria-label="Sebelumnya">‹</button><span>${S.pg + 1}/${pages}</span><button class="btn-s" onclick="pgN(1)" aria-label="Berikutnya">›</button>
  <button id="svB" class="btn-p" style="margin:0" onclick="saveN()"><i class="bi bi-lightning-charge"></i> Simpan & Hitung CPL</button></div></div>`;
}
function pgN(x) { S.pg = Math.max(0, S.pg + x); tblNilai(); }
const draft = deb(() => { const o = {}; Object.keys(S.ed).forEach(k => { if (S.ed[k] !== S.base[k]) o[k] = S.ed[k]; }); LS.s('dr_' + S.nm, JSON.stringify(o)); const st = $('svS'); if (st) st.textContent = '• draf tersimpan ' + new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }); }, 600);
function cell(el) { const v = el.value === '' ? '' : +el.value; S.ed[el.dataset.k] = v; el.classList.toggle('bad', bad(v)); S.dirty = true; draft(); }
async function saveN() {
  const rows = []; let nb = 0;
  Object.keys(S.ed).forEach(k => { const v = S.ed[k]; if (v === '') return; if (bad(v)) { nb++; return; } if (S.base[k] !== v) { const p = k.split('|'); rows.push({ nim: p[0], id_komponen: p[1], nilai: v }); } });
  if (nb) return toast(nb + ' nilai di luar 0–100. Perbaiki dahulu.', 'e');
  if (!rows.length) return toast('Tidak ada perubahan untuk disimpan.');
  const b = $('svB'); b.disabled = true; toast('Menyimpan ' + rows.length + ' nilai…');
  try {
    const r = await call('saveNilai', S.nm, act().id, rows);
    rows.forEach(x => S.base[x.nim + '|' + x.id_komponen] = x.nilai); S.dirty = false; LS.r('dr_' + S.nm); S.nc = {};
    toast(r.message, 'o'); await refresh();
  } catch (e) { toast(e.message, 'e'); } finally { if ($('svB')) $('svB').disabled = false; }
}

/* ── Capaian mahasiswa (hanya data milik sendiri) ── */
function rCap() {
  const d = S.d, amb = +d.prodi.ambang_cpl;
  const rows = d.cpl.map(c => ({ c, v: (d.cap.find(x => x.kode_cpl === c.kode_cpl) || {}).nilai_capaian })).filter(r => r.v !== undefined);
  const avg = rows.length ? rows.reduce((s, r) => s + r.v, 0) / rows.length : 0, ok = rows.filter(r => r.v >= amb).length;
  $('v-cap').innerHTML = `<div class="ph"><div><h2>${esc(d.user.nama)}</h2><p>NIM ${esc(d.user.ref)} • ${esc(d.prodi.nama_prodi)}</p></div></div>
  <div class="grid g4" style="margin-bottom:20px">
    <div class="cardx kpi"><small>Indeks ketercapaian</small><div class="v">${avg.toFixed(1)}</div><div class="muted">Predikat: ${pred(avg)}</div></div>
    <div class="cardx kpi"><small>CPL terpenuhi</small><div class="v">${ok} / ${rows.length}</div><div class="bar"><i style="width:${rows.length ? ok / rows.length * 100 : 0}%"></i></div></div>
    <div class="cardx kpi"><small>Ambang</small><div class="v">${amb}</div></div></div>
  <div class="grid g2"><div class="cardx"><h4>Peta radar CPL</h4><div class="chart"><canvas id="cRad" role="img" aria-label="Radar capaian CPL"></canvas></div></div>
  <div class="grid" style="align-content:start">${rows.map(r => { const s = r.v >= amb ? 'tercapai' : r.v >= amb - 5 ? 'perhatian' : 'belum';
    return `<div class="cardx cpl"><div class="top2"><span class="code">${esc(r.c.kode_cpl)}</span>${bdg(s)}</div><b>${esc(r.c.nama)}</b><div class="pc"><span class="muted">${pred(r.v)}</span><b>${r.v}</b></div><div class="bar"><i style="width:${Math.min(100, r.v)}%;background:${COL[s]}"></i></div></div>`; }).join('') || '<div class="cardx muted">Belum ada nilai yang tercatat.</div>'}</div></div>`;
  chart('cRad', { type: 'radar', data: { labels: rows.map(r => r.c.kode_cpl), datasets: [
    { label: 'Capaian', data: rows.map(r => r.v), backgroundColor: 'rgba(59,109,246,.2)', borderColor: '#3B6DF6' },
    { label: 'Ambang', data: rows.map(() => amb), borderColor: '#E5484D', borderDash: [6, 4], pointRadius: 0, fill: false }] },
    options: { responsive: true, maintainAspectRatio: false, scales: { r: { min: 0, max: 100 } } } });
}

/* ── Pengampu (admin): edit lokal instan, simpan batch ── */
function rPeng() {
  const d = S.d, a = act(), V = $('v-peng');
  if (!a) { V.innerHTML = '<div class="cardx muted">Tidak ada periode aktif.</div>'; return; }
  if (!S.pe) S.pe = d.pengampu.filter(x => x.id_periode === a.id).map(x => ({ nip: String(x.nip), kode_mk: x.kode_mk, kelas: x.kelas }));
  const no = d.mk.filter(m => !S.pe.some(p => p.kode_mk === m.kode_mk));
  const so = (arr, v, f) => arr.map(o => `<option value="${esc(o[0])}" ${String(o[0]) === String(v) ? 'selected' : ''}>${esc(o[1])}</option>`).join('');
  V.innerHTML = `<div class="ph"><div><h2>Pengampu & Penugasan Kelas</h2><p>${esc(a.semester)} ${esc(a.tahun_ajaran)} • dosen hanya dapat mengisi nilai MK yang ditugaskan di sini.</p></div>
  <div class="tools" style="margin:0"><button class="btn-s" onclick="peAdd()"><i class="bi bi-plus-lg"></i> Tambah Penugasan</button><button class="btn-p" style="margin:0" onclick="peSave()"><i class="bi bi-check2"></i> Simpan</button></div></div>
  ${no.length ? `<div class="warn" style="margin:0 0 16px">${no.length} MK belum punya pengampu: ${no.map(m => esc(m.kode_mk)).join(', ')}</div>` : ''}
  <div class="tw"><table><thead><tr><th>Dosen</th><th>Mata kuliah</th><th>Kelas</th><th></th></tr></thead><tbody>${S.pe.map((p, i) => `<tr>
    <td><select aria-label="Dosen" onchange="S.pe[${i}].nip=this.value">${so(d.dosen.map(x => [x.nip, x.nama]), p.nip)}</select></td>
    <td><select aria-label="Mata kuliah" onchange="S.pe[${i}].kode_mk=this.value">${so(d.mk.map(m => [m.kode_mk, m.kode_mk + ' — ' + m.nama]), p.kode_mk)}</select></td>
    <td><input aria-label="Kelas" value="${esc(p.kelas)}" maxlength="8" oninput="S.pe[${i}].kelas=this.value"></td>
    <td style="white-space:nowrap"><button class="btn-s" ${peSaved(p) ? '' : 'disabled title="Simpan penugasan dahulu"'} onclick="peOpen(${i})">Peserta (${(d.pcount || {})[a.id + '|' + p.kode_mk + '|' + p.kelas] || 0})</button> <button class="btn-s" onclick="peDel(${i})" aria-label="Hapus penugasan"><i class="bi bi-trash"></i></button></td></tr>`).join('') || '<tr><td colspan="4" class="muted">Belum ada penugasan.</td></tr>'}</tbody></table></div>${S.pp ? pePanel() : ''}`;
}
function peAdd() { if (!S.d.dosen.length || !S.d.mk.length) return toast('Tambahkan dosen dan mata kuliah terlebih dahulu.', 'e'); S.pe.push({ nip: S.d.dosen[0].nip, kode_mk: S.d.mk[0].kode_mk, kelas: 'A' }); rPeng(); }
function peDel(i) { S.pe.splice(i, 1); rPeng(); }
async function peSave() {
  try { const r = await call('savePengampu', act().id, S.pe, S.kv || ''); toast(r.message, 'o'); S.pe = null; await refresh(); rPeng(); } catch (e) { toast(e.message, 'e'); }
}

/* ── Peserta kelas (di halaman Pengampu) ── */
const peSaved = p => S.d.pengampu.some(x => x.id_periode === act().id && String(x.nip) === p.nip && x.kode_mk === p.kode_mk && x.kelas === p.kelas);
async function peOpen(i) {
  const p = S.pe[i];
  try { const r = await call('getPeserta', act().id, p.kode_mk, p.kelas); S.pp = { mk: p.kode_mk, kelas: p.kelas, txt: r.data.join('\n') }; rPeng(); } catch (e) { toast(e.message, 'e'); }
}
function pePanel() {
  const p = S.pp;
  return `<div class="cardx" style="margin-top:16px"><h4>Peserta ${esc(p.mk)} kelas ${esc(p.kelas)}</h4><label for="ppT">NIM, satu per baris</label>
  <textarea id="ppT" rows="8" style="width:100%;border:1px solid var(--bd);border-radius:8px;padding:8px;background:var(--card);color:var(--tx);font:13px Inter" oninput="S.pp.txt=this.value">${esc(p.txt)}</textarea>
  <div class="tools" style="margin:8px 0 0"><button class="btn-s" onclick="S.pp.txt=S.d.mhs.map(m=>m.nim).join('\\n');rPeng()">Isi semua mahasiswa aktif</button><button class="btn-p" style="margin:0" onclick="peSavePp()">Simpan Peserta</button><button class="btn-s" onclick="S.pp=null;rPeng()">Tutup</button></div></div>`;
}
async function peSavePp() {
  const p = S.pp, n = [...new Set(p.txt.split(/\s+/).filter(Boolean))];
  try { const r = await call('savePeserta', act().id, p.mk, p.kelas, n); toast(r.message, 'o'); S.nc = {}; await refresh(); rPeng(); } catch (e) { toast(e.message, 'e'); }
}

/* ── Periode & Kunci ── */
const bd2 = (s, l) => `<span class="bdg ${s}">${l}</span>`;
function rPer() {
  const d = S.d;
  $('v-per').innerHTML = `<div class="ph"><div><h2>Periode Akademik & Kunci Nilai</h2><p>Nilai hanya dapat diubah pada periode aktif. Mengunci periode otomatis membuat cadangan spreadsheet di Drive.</p></div></div>
  <div class="cardx" style="margin-bottom:16px"><label for="alas">Alasan (wajib saat membuka kembali periode yang sudah berisi nilai)</label><input id="alas" maxlength="200"></div>
  <div class="tw" style="margin-bottom:20px"><table><thead><tr><th>Periode</th><th>Semester</th><th>Rentang</th><th>Status</th><th></th></tr></thead><tbody>${d.periode.map(p => `<tr><td>${esc(p.id)}</td><td>${esc(p.semester)} ${esc(p.tahun_ajaran)}</td><td>${esc(String(p.tanggal_mulai).slice(0, 10))} → ${esc(String(p.tanggal_tutup).slice(0, 10))}</td>
  <td>${p.status === 'aktif' ? bd2('tercapai', 'Aktif') : bd2('belum', 'Dikunci')}</td>
  <td><button class="btn-s" onclick="perSet('${esc(p.id)}','${p.status === 'aktif' ? 'dikunci' : 'aktif'}')">${p.status === 'aktif' ? '<i class="bi bi-lock"></i> Kunci' : '<i class="bi bi-unlock"></i> Buka'}</button> <button class="btn-s" style="color:var(--er)" onclick="delArm(this,'delPer','${esc(p.id)}')" aria-label="Hapus periode"><i class="bi bi-trash"></i></button></td></tr>`).join('')}</tbody></table></div>
  <form class="cardx tools" onsubmit="perAdd(event)"><input id="pTa" placeholder="2027/2028" pattern="\\d{4}/\\d{4}" required aria-label="Tahun ajaran"><select id="pSm" aria-label="Semester"><option>Gasal</option><option>Genap</option></select>
  <input id="pM" type="date" aria-label="Tanggal mulai"><input id="pT" type="date" aria-label="Tanggal tutup"><button class="btn-p" style="margin:0" type="submit">Tambah Periode</button></form>`;
}
function perChip() { const a = act(); $('perChip').textContent = a ? a.semester + ' ' + a.tahun_ajaran + ' • Aktif' : 'Periode dikunci'; }
async function perSet(id, st) {
  try { const r = await call('setStatusPeriode', id, st, $('alas').value); toast(r.message, 'o'); S.nc = {}; S.pe = null; S.pp = null; await refresh(); perChip(); rPer(); } catch (e) { toast(e.message, 'e'); }
}
async function perAdd(ev) {
  ev.preventDefault();
  try { const r = await call('tambahPeriode', { tahun_ajaran: $('pTa').value, semester: $('pSm').value, tanggal_mulai: $('pM').value, tanggal_tutup: $('pT').value }); toast(r.message, 'o'); await refresh(); rPer(); } catch (e) { toast(e.message, 'e'); }
}

/* ── Pemetaan & Bobot: matriks CPMK × CPL, total per CPL dihitung instan ── */
const mpTot = c => Object.keys(S.mp).filter(k => k.split('|')[1] === c).reduce((s, k) => s + S.mp[k], 0);
function rMap() {
  if (kurGate('v-map', 'Pemetaan & Pembobotan Kurikulum')) return;
  const d = S.d;
  if (!S.mp) { S.mp = {}; d.map.forEach(m => S.mp[m.kode_cpmk + '|' + m.kode_cpl] = +m.bobot); S.mb = JSON.stringify(S.mp); }
  $('v-map').innerHTML = `<div class="ph"><div><h2>Pemetaan & Pembobotan Kurikulum</h2><p>Bobot CPMK terhadap CPL; total tiap kolom CPL wajib 100%.</p></div>
  <div class="tools" style="margin:0"><button class="btn-s" onclick="mpNorm()">Normalisasi ke 100%</button><button class="btn-s" onclick="S.mp=null;rMap()">Batal</button><button class="btn-p" style="margin:0" onclick="mpSave()"><i class="bi bi-check2"></i> Simpan Perubahan</button></div></div>
  <div id="mpD" class="warn" style="margin:0 0 16px" hidden>Ada perubahan bobot yang belum disimpan.</div>
  <div class="tw"><table><thead><tr><th>CPMK</th>${d.cpl.map(c => `<th>${esc(c.kode_cpl)}</th>`).join('')}</tr></thead>
  <tbody>${d.cpmk.map(m => `<tr><td><b>${esc(m.kode_cpmk)}</b></td>${d.cpl.map(c => { const k = m.kode_cpmk + '|' + c.kode_cpl;
    return `<td><input type="number" min="0" max="100" step="0.01" inputmode="decimal" data-k="${esc(k)}" value="${S.mp[k] === undefined ? '' : S.mp[k]}" oninput="mpCell(this)" aria-label="Bobot ${esc(m.kode_cpmk)} ke ${esc(c.kode_cpl)}"></td>`; }).join('')}</tr>`).join('')}</tbody>
  <tfoot><tr><th>Total</th>${d.cpl.map(c => `<th id="mt-${esc(c.kode_cpl)}"></th>`).join('')}</tr></tfoot></table></div>`;
  mpUp();
}
function mpUp() {
  S.d.cpl.forEach(c => { const t = Math.round(mpTot(c.kode_cpl) * 100) / 100, e = $('mt-' + c.kode_cpl); if (e) e.innerHTML = bdg(Math.abs(t - 100) < .05 ? 'tercapai' : 'belum').replace(/>[^<]*<\/span>$/, '>' + t + '%</span>'); });
  if ($('mpD')) $('mpD').hidden = JSON.stringify(S.mp) === S.mb;
}
function mpCell(el) { const v = el.value === '' ? undefined : +el.value; if (v === undefined) delete S.mp[el.dataset.k]; else S.mp[el.dataset.k] = v; mpUp(); }
function mpNorm() {
  S.d.cpl.forEach(c => { const t = mpTot(c.kode_cpl); if (!t) return; Object.keys(S.mp).filter(k => k.split('|')[1] === c.kode_cpl).forEach(k => S.mp[k] = Math.round(S.mp[k] / t * 10000) / 100); });
  rMap();
}
async function mpSave() {
  const rows = Object.keys(S.mp).filter(k => S.mp[k] > 0).map(k => { const p = k.split('|'); return { kode_cpmk: p[0], kode_cpl: p[1], bobot: S.mp[k] }; });
  if (Object.values(S.mp).some(v => v < 0 || v > 100)) return toast('Bobot harus 0–100.', 'e');
  try { const r = await call('savePemetaan', rows, S.kv || ''); toast(r.message, /Peringatan/.test(r.message) ? '' : 'o'); S.mp = null; await refresh(); rMap(); } catch (e) { toast(e.message, 'e'); }
}

/* ── Evaluasi & Tindak Lanjut (CQI) ── */
const RST = { draf: 'Draf', diajukan: 'Diajukan', disetujui: 'Disetujui', ditolak: 'Ditolak', selesai: 'Selesai' };
const RCL = { draf: 'perhatian', diajukan: 'perhatian', disetujui: 'tercapai', ditolak: 'belum', selesai: 'tercapai' };
const RKAT = ['Perbaikan RPS & Modul Ajar', 'Metode Asesmen & Soal Ujian', 'Fasilitas & Lisensi Lab'];
const TA = 'style="width:100%;border:1px solid var(--bd);border-radius:8px;padding:8px;background:var(--card);color:var(--tx);font:13px Inter"';
const khAll = c => S.d.kohort.find(k => String(k.angkatan) === 'ALL' && k.kode_cpl === c);
function rRtl() {
  if (S.rtl) drawRtl(); else $('v-rtl').innerHTML = '<div class="skel"></div>'.repeat(4);
  call('getRTL').then(r => { S.rtl = r.data; if (!S.rn) drawRtl(); }).catch(e => toast(e.message, 'e'));
}
function drawRtl() {
  const L = kurRtl(S.rtl || []), f = S.rf || 'semua', adm = S.d.user.peran === 'admin', n = s => L.filter(x => x.status === s).length;
  const sl = L.filter(x => x.status === 'selesai' && x.capaian_ukur_ulang !== ''), gain = sl.length ? sl.reduce((s, x) => s + (+x.capaian_ukur_ulang - +x.capaian_awal), 0) / sl.length : 0;
  const kp = (l, v, sub) => `<div class="cardx kpi"><small>${l}</small><div class="v">${v}</div><div class="muted">${sub}</div></div>`;
  const tab = k => `<button class="btn-s" style="${f === k ? 'background:var(--act);color:var(--pri)' : ''}" onclick="S.rf='${k}';drawRtl()">${k === 'semua' ? 'Semua' : RST[k]} (${k === 'semua' ? L.length : n(k)})</button>`;
  const P = t => `<span style="white-space:pre-line">${esc(t) || '-'}</span>`;
  const card = x => { const own = x.dibuat_oleh === S.d.user.email;
    const ac = (x.status === 'draf' && (adm || own) ? `<button class="btn-s" onclick="rtlEdit('${esc(x.id)}')">Ubah</button><button class="btn-p" style="margin:0" onclick="rtlAct('${esc(x.id)}','ajukan')">Ajukan</button><button class="btn-s" style="color:var(--er)" onclick="delArm(this,'delRtl','${esc(x.id)}')"><i class="bi bi-trash"></i> Hapus</button>` : '')
      + (x.status === 'diajukan' && adm ? `<input id="cat-${esc(x.id)}" placeholder="Catatan keputusan (wajib untuk tolak)" aria-label="Catatan keputusan" style="max-width:280px"><button class="btn-s" onclick="rtlAct('${esc(x.id)}','tolak')">Tolak</button><button class="btn-p" style="margin:0" onclick="rtlAct('${esc(x.id)}','setujui')">Setujui</button>` : '')
      + (x.status === 'disetujui' && adm ? `<button class="btn-p" style="margin:0" onclick="rtlAct('${esc(x.id)}','selesai')">Tandai Selesai & Ukur Ulang</button>` : '');
    return `<div class="cardx" style="margin-bottom:16px"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><span><span class="code">${esc(x.nomor)}</span> <span class="code">${esc(x.kode_cpl)}</span>${x.kode_mk ? ` <span class="code">${esc(x.kode_mk)}</span>` : ''}</span>${bd2(RCL[x.status], RST[x.status])}</div>
    <h4 style="margin:8px 0">${esc(x.judul)}</h4><div class="grid g2"><div class="warn" style="margin:0"><b>Temuan</b><br>${P(x.temuan)}<br><b>Akar masalah</b><br>${P(x.akar_masalah)}</div><div><b>Rencana (${esc(x.kategori)})</b><br>${P(x.rencana)}</div></div>
    <p class="muted" style="margin:8px 0">Capaian ${esc(x.capaian_awal)} → target ${esc(x.target_baru)}${x.status === 'selesai' ? ` • terukur ulang <b>${esc(x.capaian_ukur_ulang)}</b>` : ''} • PJ ${esc(x.pj)} • tenggat ${esc(String(x.tenggat).slice(0, 10))} • oleh ${esc(x.dibuat_oleh)}</p>
    ${x.catatan_keputusan ? `<div class="warn">Keputusan: ${esc(x.catatan_keputusan)}</div>` : ''}${ac ? `<div class="tools" style="margin:8px 0 0">${ac}</div>` : ''}</div>`; };
  const li = L.filter(x => f === 'semua' || x.status === f);
  $('v-rtl').innerHTML = `<div class="ph"><div><h2>Evaluasi & Rencana Tindak Lanjut</h2><p>Siklus perbaikan berkelanjutan (CQI) untuk CPL yang belum memenuhi ambang.</p></div><button class="btn-p" style="margin:0" onclick="rtlNew()"><i class="bi bi-plus-lg"></i> Buat Usulan</button></div>
  <div class="grid g4" style="margin-bottom:16px">${kp('Total usulan', L.length, 'Semua status')}${kp('Perlu persetujuan', n('diajukan'), 'Menunggu review')}${kp('Dalam implementasi', n('disetujui'), 'Disetujui')}${kp('Selesai', n('selesai'), 'Rata-rata kenaikan ' + (gain >= 0 ? '+' : '') + gain.toFixed(1))}</div>
  ${cqiStrip(L)}${S.rn ? rtlForm() : ''}<div class="tools">${['semua'].concat(Object.keys(RST)).map(tab).join('')}</div>${li.map(card).join('') || '<div class="cardx muted">Belum ada usulan pada status ini.</div>'}`;
}
function rtlNew() {
  if (!S.d.cpl.length) return toast('Belum ada CPL. Tambahkan di menu Kurikulum.', 'e');
  const d = S.d, w = d.cpl.find(c => khAll(c.kode_cpl) && khAll(c.kode_cpl).status !== 'tercapai') || d.cpl[0];
  S.rn = { kode_cpl: w.kode_cpl, kode_mk: d.user.peran === 'dosen' && d.mk[0] ? d.mk[0].kode_mk : '', judul: '', temuan: '', akar_masalah: '', rencana: '', kategori: RKAT[0], pj: d.user.nama, tenggat: '', target_baru: Math.min(100, +d.prodi.ambang_cpl + 4) };
  drawRtl(); window.scrollTo(0, 0);
}
function rtlEdit(id) { const x = S.rtl.find(y => y.id === id); S.rn = Object.assign({}, x, { tenggat: String(x.tenggat).slice(0, 10) }); drawRtl(); window.scrollTo(0, 0); }
function rtlForm() {
  const d = S.d, r = S.rn, adm = d.user.peran === 'admin';
  const i = (k, l, t) => `<label for="rf_${k}">${l}</label><input id="rf_${k}" type="${t || 'text'}" value="${esc(r[k])}" oninput="S.rn.${k}=this.value">`;
  const ta = (k, l) => `<label for="rf_${k}">${l}</label><textarea id="rf_${k}" rows="3" ${TA} oninput="S.rn.${k}=this.value">${esc(r[k])}</textarea>`;
  const sel = (k, l, o) => `<label for="rf_${k}">${l}</label><select id="rf_${k}" onchange="S.rn.${k}=this.value">${o.map(x => `<option value="${esc(x[0])}" ${x[0] === r[k] ? 'selected' : ''}>${esc(x[1])}</option>`).join('')}</select>`;
  return `<div class="cardx" style="margin-bottom:16px;display:flex;flex-direction:column;gap:4px"><h4>${r.id ? 'Ubah draf ' + esc(r.nomor) : 'Usulan tindak lanjut baru'}</h4>
  ${sel('kode_cpl', 'CPL', d.cpl.map(c => [c.kode_cpl, c.kode_cpl + ' — ' + c.nama + ' (capaian ' + (khAll(c.kode_cpl) ? khAll(c.kode_cpl).rata_rata : '-') + ')']))}
  ${sel('kode_mk', 'Mata kuliah' + (adm ? ' (opsional)' : ''), (adm ? [['', '— Tidak spesifik —']] : []).concat(d.mk.map(m => [m.kode_mk, m.kode_mk + ' — ' + m.nama])))}
  ${i('judul', 'Judul usulan')}${ta('temuan', 'Temuan')}${ta('akar_masalah', 'Akar masalah')}${ta('rencana', 'Rencana tindakan perbaikan')}
  ${sel('kategori', 'Kategori intervensi', RKAT.map(k => [k, k]))}${i('pj', 'Penanggung jawab')}${i('tenggat', 'Tenggat', 'date')}${i('target_baru', 'Target capaian baru', 'number')}
  <div class="tools" style="margin:8px 0 0"><button class="btn-s" onclick="rtlSave(false)">Simpan Draf</button><button class="btn-p" style="margin:0" onclick="rtlSave(true)">Simpan & Ajukan</button><button class="btn-s" onclick="S.rn=null;drawRtl()">Batal</button></div></div>`;
}
async function rtlReload() { S.rtl = (await call('getRTL')).data; drawRtl(); }
async function rtlSave(aj) {
  try { const r = await call('saveRTL', S.rn, aj); toast(r.message, 'o'); S.rn = null; await rtlReload(); } catch (e) { toast(e.message, 'e'); }
}
async function rtlAct(id, aksi) {
  try { const r = await call('ubahStatusRTL', id, aksi, ($('cat-' + id) || {}).value || ''); toast(r.message, 'o'); await rtlReload(); } catch (e) { toast(e.message, 'e'); }
}

/* ── Laporan PDF, verifikasi publik, log aktivitas, heatmap beban, fase CQI ── */
function dl(b64, name) {
  const bin = atob(b64), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  const u = URL.createObjectURL(new Blob([a], { type: 'application/pdf' })), l = document.createElement('a');
  l.href = u; l.download = name; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
}
function rLap() {
  const d = S.d;
  $('v-lap').innerHTML = `<div class="ph"><div><h2>Pusat Laporan & Dokumen Resmi</h2><p>PDF dibuat di server, disimpan di Drive, dan diberi kode verifikasi SHA-256 yang dapat dicek publik.</p></div></div>
  <div class="cardx tools"><select id="lJ" aria-label="Jenis laporan"><option value="cpl">Laporan Ketercapaian CPL Prodi</option><option value="rtl">Laporan Evaluasi & Tindak Lanjut (CQI)</option></select>
  <select id="lP" aria-label="Periode">${d.periode.map(p => `<option value="${esc(p.id)}">${esc(p.semester)} ${esc(p.tahun_ajaran)}</option>`).join('')}</select>
  <button id="lB" class="btn-p" style="margin:0" onclick="lapGen()"><i class="bi bi-file-earmark-pdf"></i> Cetak & Unduh PDF</button></div>
  <h3 style="margin:20px 0 12px">Riwayat penerbitan</h3><div id="lH"><div class="skel"></div></div>`;
  lapHist();
}
async function lapHist() {
  try {
    const r = await call('getLaporan');
    $('lH').innerHTML = `<div class="tw"><table><thead><tr><th>Kode</th><th>Jenis</th><th>Periode</th><th>Waktu</th><th>Oleh</th><th>Hash</th><th></th></tr></thead><tbody>${r.data.map(x => `<tr><td><b>${esc(x.kode)}</b></td><td>${esc(JNS[x.jenis] || x.jenis)}</td><td>${esc(x.periode)}</td><td>${esc(String(x.waktu).replace('T', ' ').slice(0, 16))}</td><td>${esc(x.dibuat_oleh)}</td><td><code>${esc(String(x.hash).slice(0, 12))}…</code></td><td><a href="https://drive.google.com/file/d/${esc(x.file_id)}/view" target="_blank" rel="noopener">Buka di Drive</a></td></tr>`).join('') || '<tr><td colspan="7" class="muted">Belum ada dokumen diterbitkan.</td></tr>'}</tbody></table></div>`;
  } catch (e) { toast(e.message, 'e'); }
}
async function lapGen() {
  const b = $('lB'); b.disabled = true; toast('Membuat PDF…');
  try { const r = await call('generateLaporan', $('lJ').value, $('lP').value, S.kv || ''); dl(r.data.b64, r.data.name); toast('Dokumen ' + r.data.code + ' diterbitkan.', 'o'); lapHist(); }
  catch (e) { toast(e.message, 'e'); } finally { b.disabled = false; }
}
async function vfDoc() { // verifikasi publik dari halaman masuk
  const o = $('vfR'); o.textContent = 'Memeriksa…';
  try { const r = (await api('verifyDocument', $('vfC').value)).data; o.textContent = '✔ Dokumen sah: ' + r.kode + ' • ' + (JNS[r.jenis] || r.jenis) + ' • periode ' + r.periode + ' • diterbitkan ' + String(r.waktu).slice(0, 10) + ' • SHA-256 ' + String(r.hash).slice(0, 16) + '…'; }
  catch (e) { o.textContent = '✖ ' + e.message; }
}

function rLog() {
  $('v-log').innerHTML = `<div class="ph"><div><h2>Log Aktivitas & Jejak Audit</h2><p>Setiap entri bertanda hash berantai (SHA-256); tidak ada fungsi ubah atau hapus. Menampilkan 200 entri terbaru.</p></div></div>
  <div class="tools"><button class="btn-s" onclick="lgChk()"><i class="bi bi-shield-check"></i> Verifikasi integritas rantai hash</button><span id="lgR" class="muted" role="status"></span><input id="lgQ" placeholder="Cari aktor, aksi, atau objek…" aria-label="Cari log" oninput="lgF(this.value)"></div><div id="lgB"><div class="skel"></div></div>`;
  call('getLog').then(r => { S.lg = r.data; lgF(''); }).catch(e => toast(e.message, 'e'));
}
const lgF = deb(q => {
  if (!S.lg || !$('lgB')) return; q = (q || '').toLowerCase();
  const l = S.lg.rows.filter(x => !q || (x.pengguna + x.aksi + x.objek).toLowerCase().includes(q));
  $('lgB').innerHTML = `<p class="muted">${S.lg.total} total entri • ${l.length} ditampilkan</p><div class="tw"><table><thead><tr><th>Waktu</th><th>Aktor</th><th>Aksi</th><th>Objek</th><th>Sebelum → Sesudah</th><th>Hash</th></tr></thead><tbody>${l.map(x => `<tr><td style="white-space:nowrap">${esc(String(x.waktu).replace('T', ' ').slice(0, 19))}</td><td>${esc(x.pengguna)}</td><td><span class="code">${esc(x.aksi)}</span></td><td>${esc(x.objek)}</td><td><code>${esc(x.lama)} → ${esc(x.baru)}</code></td><td><code>${esc(x.hash)}</code></td></tr>`).join('') || '<tr><td colspan="6" class="muted">Tidak ada entri.</td></tr>'}</tbody></table></div>`;
}, 200);

function rHeat() { // beban = total bobot CPMK milik MK terhadap CPL (dihitung di klien)
  const d = S.d, M = {};
  d.map.forEach(m => { const k = (d.cpmk.find(x => x.kode_cpmk === m.kode_cpmk) || {}).kode_mk; if (!k) return; M[k] = M[k] || {}; M[k][m.kode_cpl] = (M[k][m.kode_cpl] || 0) + +m.bobot; });
  const mk = d.mk.filter(m => M[m.kode_mk]), cnt = c => mk.filter(m => M[m.kode_mk][c]).length;
  const cell = v => { if (!v) return '<td class="muted" style="text-align:center">–</td>'; const a = Math.min(1, v / 60);
    return `<td style="text-align:center"><span style="display:inline-block;min-width:48px;padding:4px 6px;border-radius:6px;font-weight:600;background:rgba(59,109,246,${(.12 + a * .8).toFixed(2)});color:${a > .5 ? '#fff' : 'var(--tx)'}">${Math.round(v * 10) / 10}</span></td>`; };
  $('v-heat').innerHTML = `<div class="ph"><div><h2>Heatmap Beban Kurikulum</h2><p>Kontribusi bobot tiap mata kuliah terhadap CPL. Warna makin pekat = beban makin besar; kolom berbadge merah hanya didukung kurang dari 2 MK.</p></div></div>
  <div class="tw"><table><thead><tr><th>Mata kuliah</th>${d.cpl.map(c => `<th style="text-align:center">${esc(c.kode_cpl)}</th>`).join('')}<th style="text-align:center">Total beban</th></tr></thead>
  <tbody>${mk.map(m => `<tr><td><b>${esc(m.kode_mk)}</b> ${esc(m.nama)}</td>${d.cpl.map(c => cell(M[m.kode_mk][c.kode_cpl])).join('')}<td style="text-align:center"><b>${Math.round(Object.values(M[m.kode_mk]).reduce((s, x) => s + x, 0) * 10) / 10}</b></td></tr>`).join('')}</tbody>
  <tfoot><tr><th>Jumlah MK pendukung</th>${d.cpl.map(c => `<th style="text-align:center">${cnt(c.kode_cpl) < 2 ? bd2('belum', cnt(c.kode_cpl)) : cnt(c.kode_cpl)}</th>`).join('')}<th></th></tr></tfoot></table></div>
  ${d.mk.filter(m => !M[m.kode_mk]).length ? `<div class="warn">MK belum dipetakan ke CPL: ${d.mk.filter(m => !M[m.kode_mk]).map(m => esc(m.kode_mk)).join(', ')}</div>` : ''}`;
}

function cqiStrip(L) { // fase siklus CQI + tugas validasi (admin)
  const d = S.d, n = s => L.filter(x => x.status === s).length, adm = d.user.peran === 'admin';
  const df = d.cpl.filter(c => khAll(c.kode_cpl) && khAll(c.kode_cpl).status !== 'tercapai').length;
  const ph = [['01', 'Identifikasi Celah', df + ' CPL di bawah/dekat ambang', df], ['02', 'Analisis Akar Masalah', n('draf') + ' draf usulan', n('draf')], ['03', 'Usulan & Persetujuan', n('diajukan') + ' menunggu keputusan', n('diajukan')], ['04', 'Implementasi Perbaikan', n('disetujui') + ' berjalan', n('disetujui')], ['05', 'Evaluasi Ulang', n('selesai') + ' terukur ulang', n('selesai')]];
  const a = n('diajukan') ? 2 : n('disetujui') ? 3 : n('draf') ? 1 : df ? 0 : -1, pend = L.filter(x => x.status === 'diajukan');
  return `<div class="cardx" style="margin-bottom:16px"><small class="muted">KERANGKA MUTU BERKELANJUTAN • Ukur → Evaluasi → Intervensi → Validasi</small>
  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-top:8px">${ph.map((p, i) => `<div style="border:1px solid ${i === a ? 'var(--pri)' : 'var(--bd)'};background:${i === a ? 'var(--act)' : p[3] ? 'var(--okb)' : 'transparent'};border-radius:8px;padding:10px"><small class="muted">FASE ${p[0]}${i === a ? ' • AKTIF' : ''}</small><div><b>${p[1]}</b></div><div class="muted">${p[2]}</div></div>`).join('')}</div>
  ${adm && pend.length ? `<h4 style="margin:16px 0 8px">Tugas validasi (${pend.length})</h4>${pend.slice(0, 3).map(x => `<div class="warn" style="display:flex;justify-content:space-between;gap:8px;align-items:center"><span><b>${esc(x.nomor)}</b> ${esc(x.judul)}<br><span class="muted">${esc(x.dibuat_oleh)}</span></span><button class="btn-s" onclick="S.rf='diajukan';drawRtl()">Tinjau</button></div>`).join('')}` : ''}</div>`;
}

/* ── Aktivasi akun (halaman masuk), Dosen, Mahasiswa, impor Excel ── */
const pwS = v => { const k = [v.length >= 8, /[A-Z]/.test(v), /[0-9\W_]/.test(v)].filter(Boolean).length; $('aSt').textContent = ['Lemah', 'Lemah', 'Cukup', 'Kuat'][k] + ' (' + k + '/3 syarat: 8+ karakter, huruf besar, angka/simbol)'; };
async function actDoc() {
  if ($('aPw').value !== $('aPw2').value) return toast('Konfirmasi kata sandi tidak sama.', 'e');
  try { const r = await api('aktivasiAkun', $('aId').value, $('aEm').value, $('aTk').value, $('aPw').value); toast(r.message, 'o'); $('actBox').hidden = true; ['aPw', 'aPw2', 'aTk'].forEach(i => $(i).value = ''); $('em').value = $('aEm').value; }
  catch (e) { const x = $('loginErr'); x.textContent = e.message; x.hidden = false; }
}
const AKB = u => !u ? '<span class="muted">–</span>' : u.status === 'aktif' ? bd2('tercapai', 'Aktif') : u.status === 'belum_aktif' ? bd2('perhatian', 'Belum aktif') : bd2('belum', 'Nonaktif');
const redrawAk = () => { const v = document.querySelector('.view.on'); if (v && v.id === 'v-dsn') drawDsn(); else if (v && v.id === 'v-mhs') drawMhs(); };
const tokCard = () => S.tk ? `<div class="warn" style="margin:0 0 16px;display:flex;justify-content:space-between;gap:8px;align-items:center"><span>Token aktivasi <b>${esc(S.tk.email)}</b>: <code style="font-size:16px"><b>${esc(S.tk.token)}</b></code> — berlaku 7 hari, hanya tampil sekarang. Serahkan kepada pengguna.</span><button class="btn-s" onclick="S.tk=null;redrawAk()">Tutup</button></div>` : '';
function akunForm(p) {
  const i = (id, l, t) => `<div><label for="${id}">${l}</label><input id="${id}" type="${t || 'text'}" autocomplete="off"></div>`;
  return `<div class="cardx" style="margin-bottom:16px"><h4>Tambah ${p === 'dosen' ? 'dosen' : 'mahasiswa'}</h4><div class="grid g4">${i('nN', 'Nama lengkap')}${i('nR', p === 'dosen' ? 'NIDN/NIP' : 'NIM')}${i('nE', 'Email institusi', 'email')}${p === 'mahasiswa' ? i('nA', 'Angkatan', 'number') : ''}</div>
  <div class="tools" style="margin:12px 0 0"><button class="btn-p" style="margin:0" onclick="akunAdd('${p}')">Buat Akun</button><button class="btn-s" onclick="S.af=false;redrawAk()">Batal</button></div></div>`;
}
async function akunAdd(peran) {
  const g = i => $(i).value, a = { peran, nama: g('nN'), ref_id: g('nR'), email: g('nE'), angkatan: peran === 'mahasiswa' ? g('nA') : '' };
  try { const r = await call('buatAkun', a); S.tk = { email: a.email, token: r.data.token }; S.af = false; toast(r.message, 'o'); await refresh(); S.ak = (await call('getAkun')).data; redrawAk(); } catch (e) { toast(e.message, 'e'); }
}
async function akunAct(email, op) {
  try { const r = op === 'reset' ? await call('resetAkun', email) : await call('setStatusAkun', email, op === 'on'); if (r.data && r.data.token) S.tk = { email, token: r.data.token }; toast(r.message, 'o'); S.ak = (await call('getAkun')).data; redrawAk(); } catch (e) { toast(e.message, 'e'); }
}
const akunBtn = u => u ? `<button class="btn-s" onclick="akunAct('${esc(u.email)}','reset')">Reset token</button> ${u.status !== 'belum_aktif' ? `<button class="btn-s" onclick="akunAct('${esc(u.email)}','${u.status === 'aktif' ? 'off' : 'on'}')">${u.status === 'aktif' ? 'Nonaktifkan' : 'Aktifkan'}</button>` : ''}` : '';
function rDsn() { drawDsn(); call('getAkun').then(r => { S.ak = r.data; if (!S.af) drawDsn(); }).catch(e => toast(e.message, 'e')); }
function drawDsn() {
  const d = S.d, a = act(), ds = (S.ak || []).filter(u => u.peran === 'dosen');
  $('v-dsn').innerHTML = `<div class="ph"><div><h2>Dosen & Akun Pengampu</h2><p>${ds.length} dosen terdaftar. Akun baru perlu aktivasi dengan token dari admin.</p></div><button class="btn-p" style="margin:0" onclick="S.af=true;drawDsn()"><i class="bi bi-plus-lg"></i> Tambah Dosen</button></div>${tokCard()}${S.af ? akunForm('dosen') : ''}
  <div class="tw"><table><thead><tr><th>Dosen</th><th>NIDN/NIP</th><th>Email</th><th>Akun</th><th>MK diampu</th><th></th></tr></thead><tbody>${ds.map(u => `<tr><td><b>${esc(u.nama)}</b></td><td>${esc(u.ref_id)}</td><td>${esc(u.email)}</td><td>${AKB(u)}</td><td>${a ? d.pengampu.filter(p => p.id_periode === a.id && String(p.nip) === String(u.ref_id)).length : 0}</td><td style="white-space:nowrap">${akunBtn(u)} <button class="btn-s" style="color:var(--er)" onclick="delArm(this,'delDsn','${esc(u.email)}')"><i class="bi bi-trash"></i> Hapus</button></td></tr>`).join('') || '<tr><td colspan="6" class="muted">Memuat…</td></tr>'}</tbody></table></div>`;
}
function rMhs() { drawMhs(); call('getAkun').then(r => { S.ak = r.data; if (!S.af && !S.im) drawMhs(); }).catch(e => toast(e.message, 'e')); }
function drawMhs() {
  const d = S.d, amb = +d.prodi.ambang_cpl, cp = {}, acc = {}, f = S.mf || 'ALL', q = (S.mq || '').toLowerCase();
  d.cap.forEach(c => (cp[c.nim] = cp[c.nim] || []).push(+c.nilai_capaian)); (S.ak || []).filter(u => u.peran === 'mahasiswa').forEach(u => acc[String(u.ref_id)] = u);
  const av = n => cp[n] ? cp[n].reduce((x, y) => x + y, 0) / cp[n].length : null, vs = d.mhs.map(m => av(m.nim)).filter(v => v !== null);
  const angs = [...new Set(d.mhs.map(m => String(m.angkatan)))].sort(), li = d.mhs.filter(m => (f === 'ALL' || String(m.angkatan) === f) && (!q || m.nama.toLowerCase().includes(q) || m.nim.includes(q)));
  const pages = Math.max(1, Math.ceil(li.length / 10)); S.mg = Math.min(S.mg || 0, pages - 1);
  const kp = (l, v, s) => `<div class="cardx kpi"><small>${l}</small><div class="v">${v}</div><div class="muted">${s}</div></div>`, im = S.im;
  $('v-mhs').innerHTML = `<div class="ph"><div><h2>Direktori Mahasiswa</h2><p>Capaian CPL individual, akun, dan impor massal.</p></div><div class="tools" style="margin:0"><button class="btn-s" onclick="paBulk()"><i class="bi bi-person-lines-fill"></i> Dosen PA</button><button class="btn-s" onclick="imTpl()"><i class="bi bi-download"></i> Template</button><label class="btn-s" style="margin:0;text-transform:none;letter-spacing:0;cursor:pointer"><i class="bi bi-file-earmark-excel"></i> Impor .xlsx<input type="file" accept=".xlsx,.xls" hidden onchange="imFile(this)"></label><button class="btn-p" style="margin:0" onclick="S.af=true;drawMhs()"><i class="bi bi-plus-lg"></i> Tambah</button></div></div>
  <div class="grid g4" style="margin-bottom:16px">${kp('Mahasiswa aktif', d.mhs.length, angs.length + ' angkatan')}${kp('Rata-rata capaian', vs.length ? (vs.reduce((x, y) => x + y, 0) / vs.length).toFixed(1) : '-', 'Ambang ' + amb)}${kp('Perlu perhatian', vs.filter(v => v < amb).length, 'Rata-rata CPL di bawah ambang')}${kp('On-track', vs.filter(v => v >= amb).length, 'Memenuhi ambang')}</div>
  ${tokCard()}${S.af ? akunForm('mahasiswa') : ''}
  ${im ? `<div class="cardx" style="margin-bottom:16px"><h4>Pratinjau impor</h4><p>${im.valid.length} baris valid • ${im.invalid.length} baris bermasalah (akan dilewati)</p>${im.invalid.slice(0, 8).map(x => `<div class="warn">Baris ${x.n}: ${esc(x.err)}</div>`).join('')}<div class="tools" style="margin:12px 0 0"><button class="btn-p" style="margin:0" ${im.valid.length ? '' : 'disabled'} onclick="imGo()">Impor ${im.valid.length} Mahasiswa</button><button class="btn-s" onclick="S.im=null;drawMhs()">Batal</button></div></div>` : ''}
  <div class="tools"><select aria-label="Angkatan" onchange="S.mf=this.value;S.mg=0;drawMhs()"><option value="ALL">Semua angkatan</option>${angs.map(a => `<option ${a === f ? 'selected' : ''}>${a}</option>`).join('')}</select><input placeholder="Cari NIM atau nama…" aria-label="Cari" value="${esc(S.mq || '')}" oninput="mqS(this.value)"></div>
  <div class="tw"><table><thead><tr><th>NIM</th><th>Nama</th><th>Angkatan</th><th>Rata CPL</th><th>Akun</th><th></th></tr></thead><tbody>${li.slice(S.mg * 10, S.mg * 10 + 10).map(m => { const v = av(m.nim), u = acc[String(m.nim)];
    return `<tr><td>${esc(m.nim)}</td><td>${esc(m.nama)}</td><td>${esc(m.angkatan)}</td><td>${v === null ? '–' : bd2(v >= amb ? 'tercapai' : v >= amb - 5 ? 'perhatian' : 'belum', v.toFixed(1))}</td><td>${AKB(u)}</td><td style="white-space:nowrap"><button class="btn-s" onclick="catOpen('${esc(m.nim)}')">Catatan</button> ${akunBtn(u)} <button class="btn-s" style="color:var(--er)" onclick="delArm(this,'delMhs','${esc(m.nim)}')"><i class="bi bi-trash"></i> Hapus</button></td></tr>`; }).join('') || '<tr><td colspan="6" class="muted">Tidak ada data.</td></tr>'}</tbody></table>
  <div class="pg"><span class="muted">${li.length} mahasiswa</span><button class="btn-s" onclick="S.mg=Math.max(0,S.mg-1);drawMhs()" aria-label="Sebelumnya">‹</button><span>${S.mg + 1}/${pages}</span><button class="btn-s" onclick="S.mg=Math.min(${pages - 1},S.mg+1);drawMhs()" aria-label="Berikutnya">›</button></div></div>`;
}
const mqS = deb(v => { S.mq = v; S.mg = 0; drawMhs(); const e = document.querySelector('#v-mhs input[aria-label=Cari]'); if (e) { e.focus(); e.setSelectionRange(v.length, v.length); } }, 250);
function imTpl() {
  if (!window.XLSX) return toast('Pustaka Excel belum termuat, coba lagi sebentar.', 'e');
  const ws = XLSX.utils.aoa_to_sheet([['NIM', 'Nama', 'Angkatan', 'Email'], ['2301010099', 'Contoh Nama', 2023, '2301010099@unt.ac.id']]), wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Mahasiswa'); XLSX.writeFile(wb, 'Template_Impor_Mahasiswa.xlsx');
}
function imFile(inp) {
  const f = inp.files[0]; if (!f) return; if (!window.XLSX) return toast('Pustaka Excel belum termuat, coba lagi sebentar.', 'e');
  if (f.size > 2e6) return toast('Berkas maksimal 2 MB.', 'e');
  const rd = new FileReader();
  rd.onload = e => {
    try {
      const wb = XLSX.read(e.target.result, { type: 'array' }), rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' }), seen = new Set(), valid = [], invalid = [];
      rows.forEach((r, i) => { const g = k => String(r[k] != null && r[k] !== '' ? r[k] : r[k.toLowerCase()] != null ? r[k.toLowerCase()] : '').trim(), o = { nim: g('NIM'), nama: g('Nama'), angkatan: g('Angkatan'), email: g('Email') };
        const err = !/^\d{6,15}$/.test(o.nim) ? 'NIM harus 6–15 digit' : !o.nama ? 'nama kosong' : !(+o.angkatan >= 2000 && +o.angkatan <= 2100) ? 'angkatan tidak valid' : !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(o.email) ? 'email tidak valid' : seen.has(o.nim) ? 'NIM ganda di berkas' : S.d.mhs.some(m => m.nim === o.nim) ? 'NIM sudah terdaftar' : '';
        if (err) invalid.push({ n: i + 2, err }); else { seen.add(o.nim); valid.push(o); } });
      S.im = { valid, invalid }; drawMhs();
    } catch (x) { toast('Berkas tidak dapat dibaca.', 'e'); }
  };
  rd.readAsArrayBuffer(f); inp.value = '';
}
async function imGo() {
  try {
    const r = await call('imporMahasiswa', S.im.valid); toast(r.message, 'o');
    if (r.data.dibuat.length && window.XLSX) { const ws = XLSX.utils.aoa_to_sheet([['NIM', 'Nama', 'Email', 'Token Aktivasi (7 hari)']].concat(r.data.dibuat.map(x => [x.nim, x.nama, x.email, x.token]))), wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Kredensial'); XLSX.writeFile(wb, 'Token_Aktivasi_Mahasiswa.xlsx'); }
    S.im = null; await refresh(); S.ak = (await call('getAkun')).data; drawMhs();
  } catch (e) { toast(e.message, 'e'); }
}

/* ── Analisis CPL, Pengaturan Instansi, Pemetaan CPL→PL ── */
function rAn() { drawAn(); if (!S.an) call('getAnalisis').then(r => { S.an = r.data; drawAn(); }).catch(e => toast(e.message, 'e')); }
function drawAn() {
  const d = S.d, amb = +d.prodi.ambang_cpl, ang = String(S.aa || 'ALL'), an = kurAn(S.an || []);
  const angs = ['ALL'].concat([...new Set(d.kohort.map(k => String(k.angkatan)).filter(a => a !== 'ALL'))].sort());
  const rows = d.cpl.map(c => ({ c, k: d.kohort.find(k => k.kode_cpl === c.kode_cpl && String(k.angkatan) === ang) })).filter(r => r.k), n = rows.length || 1;
  const avg = rows.reduce((s, r) => s + r.k.rata_rata, 0) / n, tc = rows.filter(r => r.k.status === 'tercapai').length, pl = rows.reduce((s, r) => s + r.k.persen_lulus_ambang, 0) / n;
  const gap = rows.reduce((m, r) => !m || r.k.rata_rata - amb < m.v ? { c: r.c.kode_cpl, v: r.k.rata_rata - amb } : m, null);
  const kp = (l, v, s) => `<div class="cardx kpi"><small>${l}</small><div class="v">${v}</div><div class="muted">${s}</div></div>`;
  const mk = [...new Set(an.map(x => x.m))], val = {};
  an.forEach(x => { const k = x.m + '|' + x.l; val[k] = val[k] || { s: 0, w: 0 }; val[k].s += x.a * x.b; val[k].w += x.b; });
  const hc = v => { if (!v) return '<td class="muted" style="text-align:center">–</td>'; const x = v.s / v.w, c = x >= amb ? '34,181,115' : x >= amb - 5 ? '245,165,36' : '229,72,77';
    return `<td style="text-align:center"><span style="display:inline-block;min-width:48px;padding:4px 6px;border-radius:6px;font-weight:600;background:rgba(${c},.25)">${x.toFixed(1)}</span></td>`; };
  const dd = S.dd ? an.filter(x => x.l === S.dd).sort((a, b) => a.a - b.a) : [];
  $('v-an').innerHTML = `<div class="ph"><div><h2>Analisis Komprehensif Ketercapaian CPL</h2><p>Peta capaian, heatmap kontribusi MK × CPL, dan telusur hingga CPMK.</p></div>
  <select aria-label="Angkatan" onchange="S.aa=this.value;drawAn()">${angs.map(a => `<option value="${a}" ${a === ang ? 'selected' : ''}>${a === 'ALL' ? 'Semua angkatan' : 'Angkatan ' + a}</option>`).join('')}</select></div>
  <div class="grid g4" style="margin-bottom:20px">${kp('Rata-rata capaian', avg.toFixed(1), 'Ambang ' + amb)}${kp('CPL memenuhi ambang', tc + ' / ' + rows.length, 'Berdasarkan rata-rata & % kohort')}${kp('Mahasiswa di atas ambang', pl.toFixed(1) + '%', 'Rata-rata seluruh CPL')}${kp('Kesenjangan terbesar', gap ? (gap.v >= 0 ? '+' : '') + gap.v.toFixed(1) : '-', gap ? gap.c : '')}</div>
  <div class="grid g2" style="margin-bottom:20px"><div class="cardx"><h4>Peta capaian per CPL</h4><div class="chart"><canvas id="cAnB" role="img" aria-label="Capaian per CPL"></canvas></div></div><div class="cardx"><h4>Jaring capaian holistik</h4><div class="chart"><canvas id="cAnR" role="img" aria-label="Radar CPL"></canvas></div></div></div>
  <div class="cardx" style="margin-bottom:20px"><h4>Heatmap kontribusi MK × CPL</h4><p class="muted">Rata-rata tertimbang nilai CPMK seluruh mahasiswa aktif (hijau ≥ ambang, kuning dekat ambang, merah di bawah).</p>
  <div class="tw"><table><thead><tr><th>Mata kuliah</th>${d.cpl.map(c => `<th style="text-align:center">${esc(c.kode_cpl)}</th>`).join('')}</tr></thead><tbody>${mk.map(m => `<tr><td><b>${esc(m)}</b> ${esc((d.mk.find(x => x.kode_mk === m) || {}).nama || '')}</td>${d.cpl.map(c => hc(val[m + '|' + c.kode_cpl])).join('')}</tr>`).join('') || '<tr><td class="muted">Memuat…</td></tr>'}</tbody></table></div></div>
  <div class="tw"><table><thead><tr><th>CPL</th><th>Capaian pembelajaran</th><th>Rata-rata</th><th>% lulus ambang</th><th>Status</th><th></th></tr></thead><tbody>${rows.map(r => `<tr><td><span class="code">${esc(r.c.kode_cpl)}</span></td><td>${esc(r.c.nama)}</td><td><b>${r.k.rata_rata}</b></td><td>${r.k.persen_lulus_ambang}%</td><td>${bdg(r.k.status)}</td><td><button class="btn-s" onclick="S.dd='${esc(r.c.kode_cpl)}';drawAn()">Telusuri</button></td></tr>`).join('')}</tbody></table></div>
  ${S.dd ? `<div class="cardx" style="margin-top:20px"><div style="display:flex;justify-content:space-between"><h4>Telusur ${esc(S.dd)}: kontribusi CPMK (terendah di atas)</h4><button class="btn-s" onclick="S.dd=null;drawAn()">Tutup</button></div>
  <div class="tw"><table><thead><tr><th>CPMK</th><th>MK</th><th>Bobot ke CPL</th><th>Rata-rata CPMK</th><th>Status</th></tr></thead><tbody>${dd.map(x => `<tr><td>${esc(x.c)}</td><td>${esc(x.m)}</td><td>${x.b}%</td><td><b>${x.a}</b></td><td>${bdg(x.a >= amb ? 'tercapai' : x.a >= amb - 5 ? 'perhatian' : 'belum')}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Belum ada data nilai.</td></tr>'}</tbody></table></div></div>` : ''}`;
  chart('cAnB', { type: 'bar', data: { labels: rows.map(r => r.c.kode_cpl), datasets: [{ label: 'Capaian', data: rows.map(r => r.k.rata_rata), backgroundColor: rows.map(r => COL[r.k.status]), borderRadius: 6 }, { type: 'line', label: 'Ambang', data: rows.map(() => amb), borderColor: '#E5484D', borderDash: [6, 4], pointRadius: 0 }] }, options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, scales: { x: { min: 0, max: 100 } } } });
  chart('cAnR', { type: 'radar', data: { labels: rows.map(r => r.c.kode_cpl), datasets: [{ label: 'Capaian', data: rows.map(r => r.k.rata_rata), backgroundColor: 'rgba(59,109,246,.2)', borderColor: '#3B6DF6' }, { label: 'Ambang', data: rows.map(() => amb), borderColor: '#E5484D', borderDash: [6, 4], pointRadius: 0, fill: false }] }, options: { responsive: true, maintainAspectRatio: false, scales: { r: { min: 0, max: 100 } } } });
}

const SETF = [['nama_universitas', 'Nama universitas'], ['nama_prodi', 'Program studi'], ['fakultas', 'Fakultas'], ['alamat', 'Alamat resmi'], ['email', 'Email resmi'], ['website', 'Situs web'], ['kaprodi', 'Ketua program studi'], ['nip_kaprodi', 'NIP/NIDN Kaprodi'], ['gjm', 'Ketua GJM'], ['nip_gjm', 'NIP/NIDN Ketua GJM']];
function rSet() { $('v-set').innerHTML = '<div class="skel"></div>'.repeat(4); call('getPengaturan').then(r => { S.st = r.data; drawSet(); setExtra(); setHealth(); setLuar(); setDanger(); }).catch(e => toast(e.message, 'e')); }
function drawSet() {
  const p = S.st.prodi, kv = S.st.kv, v = k => esc(k in p ? p[k] : kv[k] || '');
  $('v-set').innerHTML = `<div class="ph"><div><h2>Pengaturan Instansi & Parameter OBE</h2><p>Identitas pada kop laporan PDF serta formula ambang ketercapaian.</p></div><button class="btn-p" style="margin:0" onclick="setSave()"><i class="bi bi-check2"></i> Simpan Pengaturan</button></div>
  <div class="grid g2"><div class="cardx"><h4>Identitas & kop surat</h4>${SETF.map(f => `<label for="st_${f[0]}">${f[1]}</label><input id="st_${f[0]}" value="${v(f[0])}" maxlength="300">`).join('')}</div>
  <div class="cardx" style="align-self:start"><h4>Ambang & formula CPL</h4><label for="st_ambang_cpl">Ambang batas minimum CPL (1–100)</label><input id="st_ambang_cpl" type="number" min="1" max="100" value="${v('ambang_cpl')}">
  <label for="st_ambang_persen_kohort">Target % mahasiswa lulus ambang per kohort</label><input id="st_ambang_persen_kohort" type="number" min="1" max="100" value="${v('ambang_persen_kohort')}">
  <label for="st_aturan_kosong">Aturan nilai kosong</label><select id="st_aturan_kosong"><option value="kecualikan" ${p.aturan_kosong === 'kecualikan' ? 'selected' : ''}>Kecualikan dari perhitungan</option><option value="nol" ${p.aturan_kosong === 'nol' ? 'selected' : ''}>Anggap bernilai 0</option></select>
  <p class="muted">Mengubah ambang atau aturan nilai kosong otomatis menghitung ulang seluruh ketercapaian.</p></div></div>`;
}
async function setSave() {
  const g = k => $('st_' + k).value, kv = {}; SETF.slice(2).forEach(f => kv[f[0]] = g(f[0]));
  const prodi = { nama_universitas: g('nama_universitas'), nama_prodi: g('nama_prodi'), ambang_cpl: g('ambang_cpl'), ambang_persen_kohort: g('ambang_persen_kohort'), aturan_kosong: g('aturan_kosong') };
  try { const r = await call('savePengaturan', { prodi, kv }); toast(r.message, 'o'); await refresh(); $('prodiName').textContent = S.d.prodi.nama_prodi; S.an = null; rSet(); } catch (e) { toast(e.message, 'e'); }
}

function rPL() {
  if (S.pl && JSON.stringify(S.pl) !== S.plb) return drawPL(); // jangan timpa perubahan yang belum disimpan
  call('getPL').then(r => { S.pl = { pl: r.data.pl.map(p => ({ kode_pl: p.kode_pl, nama: p.nama })), m: {} }; r.data.map.forEach(x => S.pl.m[x.kode_cpl + '|' + x.kode_pl] = 1); S.plb = JSON.stringify(S.pl); drawPL(); }).catch(e => toast(e.message, 'e'));
}
function drawPL() {
  const d = S.d, P = S.pl, has = (c, p) => P.m[c + '|' + p];
  const pa = p => { const l = d.cpl.filter(c => has(c.kode_cpl, p.kode_pl)).map(c => khAll(c.kode_cpl)).filter(Boolean); return l.length ? (l.reduce((s, k) => s + k.rata_rata, 0) / l.length).toFixed(1) : '–'; };
  const orf = d.cpl.filter(c => !P.pl.some(p => has(c.kode_cpl, p.kode_pl))), emp = P.pl.filter(p => !d.cpl.some(c => has(c.kode_cpl, p.kode_pl)));
  $('v-pl').innerHTML = `<div class="ph"><div><h2>Pemetaan CPL → Profil Lulusan</h2><p>Centang CPL yang membentuk tiap profil lulusan. Capaian PL = rata-rata CPL terkait.</p></div><div class="tools" style="margin:0"><button class="btn-s" onclick="plAdd()"><i class="bi bi-plus-lg"></i> Tambah PL</button><button class="btn-s" onclick="S.pl=null;rPL()">Batal</button><button class="btn-p" style="margin:0" onclick="plSave()"><i class="bi bi-check2"></i> Simpan</button></div></div>
  ${JSON.stringify(P) !== S.plb ? '<div class="warn" style="margin:0 0 12px">Ada perubahan yang belum disimpan.</div>' : ''}${orf.length ? `<div class="warn" style="margin:0 0 12px">CPL belum terhubung ke PL mana pun: ${orf.map(c => esc(c.kode_cpl)).join(', ')}</div>` : ''}${emp.length ? `<div class="warn" style="margin:0 0 12px">PL tanpa CPL: ${emp.map(p => esc(p.kode_pl)).join(', ')}</div>` : ''}
  <div class="tw"><table><thead><tr><th>CPL</th>${P.pl.map((p, i) => `<th style="min-width:150px">${esc(p.kode_pl)} <button class="btn-s" style="height:24px;min-width:24px;padding:0 6px" onclick="plDel(${i})" aria-label="Hapus ${esc(p.kode_pl)}"><i class="bi bi-x"></i></button><br><input value="${esc(p.nama)}" maxlength="60" aria-label="Nama ${esc(p.kode_pl)}" style="height:30px;text-transform:none;font-weight:400" oninput="S.pl.pl[${i}].nama=this.value"></th>`).join('')}</tr></thead>
  <tbody>${d.cpl.map(c => `<tr><td><span class="code">${esc(c.kode_cpl)}</span> ${esc(c.nama)}</td>${P.pl.map(p => `<td style="text-align:center"><input type="checkbox" style="width:18px;height:18px" ${has(c.kode_cpl, p.kode_pl) ? 'checked' : ''} aria-label="${esc(c.kode_cpl)} ke ${esc(p.kode_pl)}" onchange="plT('${esc(c.kode_cpl)}','${esc(p.kode_pl)}')"></td>`).join('')}</tr>`).join('')}</tbody>
  <tfoot><tr><th>Capaian PL</th>${P.pl.map(p => `<th style="text-align:center">${pa(p)}</th>`).join('')}</tr></tfoot></table></div>`;
}
function plT(c, p) { const k = c + '|' + p; if (S.pl.m[k]) delete S.pl.m[k]; else S.pl.m[k] = 1; drawPL(); }
function plAdd() { const mx = S.pl.pl.reduce((m, p) => Math.max(m, +p.kode_pl.slice(3)), 0); if (mx >= 20) return toast('Maksimal 20 profil lulusan.', 'e'); S.pl.pl.push({ kode_pl: 'PL-' + ('0' + (mx + 1)).slice(-2), nama: 'Profil lulusan baru' }); drawPL(); }
function plDel(i) { const k = S.pl.pl[i].kode_pl; S.pl.pl.splice(i, 1); Object.keys(S.pl.m).forEach(x => { if (x.split('|')[1] === k) delete S.pl.m[x]; }); drawPL(); }
async function plSave() {
  const map = Object.keys(S.pl.m).map(k => { const p = k.split('|'); return { kode_cpl: p[0], kode_pl: p[1] }; });
  try { const r = await call('savePL', S.pl.pl, map); S.plb = JSON.stringify(S.pl); toast(r.message, 'o'); drawPL(); } catch (e) { toast(e.message, 'e'); }
}

/* ── Pengaturan lanjutan: logo, predikat, cadangan; integritas log ── */
function setExtra() {
  const t = S.d.predikat || [85, 70, 55];
  $('v-set').insertAdjacentHTML('beforeend', `<div class="grid g2" style="margin-top:20px">
  <div class="cardx"><h4>Logo kop surat</h4><p class="muted">PNG/JPG maksimal 1 MB. Tampil di kop laporan PDF.</p><div id="lgW" style="min-height:70px"><span class="muted">Memuat…</span></div>
  <div class="tools" style="margin:12px 0 0"><label class="btn-s" style="margin:0;text-transform:none;letter-spacing:0;cursor:pointer"><i class="bi bi-upload"></i> Ganti logo<input type="file" accept="image/png,image/jpeg" hidden onchange="logoUp(this)"></label><button class="btn-s" onclick="logoDel()">Hapus logo</button></div></div>
  <div class="cardx"><h4>Kategori predikat</h4><p class="muted">Batas minimum tiap predikat; di bawah batas Cukup = Kurang. Perubahan menghitung ulang seluruh capaian.</p>
  <label for="pdA">Sangat Baik ≥</label><input id="pdA" type="number" min="1" max="100" value="${t[0]}"><label for="pdB">Baik ≥</label><input id="pdB" type="number" min="1" max="100" value="${t[1]}"><label for="pdC">Cukup ≥</label><input id="pdC" type="number" min="1" max="100" value="${t[2]}"><button class="btn-p" onclick="pdSave()">Simpan Kategori</button></div>
  <div class="cardx" style="grid-column:1/-1"><h4>Cadangan basis data</h4><p class="muted">Salinan spreadsheet disimpan di folder Cadangan pada Drive. Penguncian periode juga membuat cadangan otomatis.</p>
  <button class="btn-p" style="margin:0 0 12px" onclick="bkNow()"><i class="bi bi-cloud-arrow-up"></i> Buat cadangan sekarang</button><div id="bkL"><span class="muted">Memuat…</span></div></div></div>`);
  logoShow(); bkList();
}
function logoShow() { call('getLogo').then(r => { if ($('lgW')) $('lgW').innerHTML = r.data ? `<img src="${esc(r.data)}" alt="Logo kop" style="max-height:70px;max-width:100%">` : '<span class="muted">Belum ada logo.</span>'; }).catch(() => {}); }
function logoUp(inp) {
  const f = inp.files[0]; if (!f) return;
  if (!/^image\/(png|jpeg)$/.test(f.type)) return toast('Gunakan PNG atau JPG.', 'e');
  if (f.size > 1048576) return toast('Ukuran logo maksimal 1 MB.', 'e');
  const rd = new FileReader();
  rd.onload = async e => { try { const r = await call('uploadLogo', e.target.result); toast(r.message, 'o'); logoShow(); } catch (x) { toast(x.message, 'e'); } };
  rd.readAsDataURL(f); inp.value = '';
}
async function logoDel() { try { const r = await call('uploadLogo', ''); toast(r.message, 'o'); logoShow(); } catch (e) { toast(e.message, 'e'); } }
async function pdSave() {
  try { const r = await call('savePredikat', $('pdA').value, $('pdB').value, $('pdC').value); toast(r.message, 'o'); await refresh(); } catch (e) { toast(e.message, 'e'); }
}
const bkDraw = l => { if ($('bkL')) $('bkL').innerHTML = `<div class="tw"><table><thead><tr><th>Berkas</th><th>Dibuat</th><th></th></tr></thead><tbody>${l.map(x => `<tr><td>${esc(x.nama)}</td><td>${esc(String(x.waktu).replace('T', ' ').slice(0, 16))}</td><td><a href="${esc(x.url)}" target="_blank" rel="noopener">Buka</a> <button class="btn-s" style="color:var(--er)" onclick="delArm(this,'delBk','${esc(x.id)}')" aria-label="Hapus cadangan"><i class="bi bi-trash"></i></button></td></tr>`).join('') || '<tr><td colspan="3" class="muted">Belum ada cadangan.</td></tr>'}</tbody></table></div>`; };
function bkList() { call('getCadangan').then(r => bkDraw(r.data)).catch(() => {}); }
async function bkNow() { toast('Membuat cadangan…'); try { const r = await call('cadangSekarang'); toast(r.message, 'o'); bkDraw(r.data); } catch (e) { toast(e.message, 'e'); } }
async function lgChk() {
  const o = $('lgR'); o.textContent = 'Memeriksa…';
  try { const r = (await call('cekIntegritas')).data; o.textContent = (r.rusak ? '✖ ' + r.rusak + ' entri tidak cocok (baris sheet: ' + r.baris.join(', ') + ')' : '✔ Rantai hash utuh') + ' • ' + r.ok + ' entri terverifikasi' + (r.lewat ? ', ' + r.lewat + ' entri lama tidak dapat diverifikasi (format sel)' : '') + ' dari ' + r.total; }
  catch (e) { o.textContent = '✖ ' + e.message; }
}

/* ── Capaian per mata kuliah & kelas (dosen/admin): dihitung di klien dari getNilai ── */
function rMk() {
  const d = S.d;
  if (!d.mk.length) { $('v-mk').innerHTML = '<div class="cardx muted">Belum ada mata kuliah yang diampu pada periode aktif. Hubungi admin prodi.</div>'; return; }
  if (!act()) { $('v-mk').innerHTML = '<div class="cardx muted">Tidak ada periode aktif.</div>'; return; }
  if (!S.cm || !d.mk.some(m => m.kode_mk === S.cm.mk)) S.cm = { mk: d.mk[0].kode_mk, kl: '', pg: 0, q: '' };
  mkLoad(S.cm.mk, S.cm.kl);
}
async function mkLoad(mk, kl) {
  const c = S.cm; c.mk = mk; c.kl = kl || ''; c.pg = 0; c.q = ''; S.cc = S.cc || {};
  const key = mk + '|' + c.kl; c.key = key; c.data = S.cc[key] || null; drawMk(); // tampil instan dari cache, lalu segarkan
  try { const r = await call('getNilai', mk, act().id, kl); S.cc[key] = r.data; if (c.key === key) { c.data = r.data; c.kl = r.data.kl; drawMk(); } } catch (e) { toast(e.message, 'e'); }
}
function drawMk() {
  const d = S.d, c = S.cm, amb = +d.prodi.ambang_cpl, n = c.data, V = $('v-mk');
  const sel = `<div class="ph"><div><h2>Capaian Mata Kuliah & CPMK</h2><p>Nilai dan ketercapaian CPMK per kelas pada periode berjalan.</p></div><div class="tools" style="margin:0"><button class="btn-s" onclick="mkPdf()"><i class="bi bi-file-earmark-pdf"></i> Cetak Portofolio MK</button><select aria-label="Mata kuliah" onchange="mkLoad(this.value)">${d.mk.map(m => `<option value="${esc(m.kode_mk)}" ${m.kode_mk === c.mk ? 'selected' : ''}>${esc(m.kode_mk)} — ${esc(m.nama)}</option>`).join('')}</select>${n && n.kelas.length ? `<select aria-label="Kelas" onchange="mkLoad(S.cm.mk,this.value)">${n.kelas.map(k => `<option ${k === n.kl ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select>` : ''}</div></div>`;
  if (!n) { V.innerHTML = sel + '<div class="skel"></div>'.repeat(4); return; }
  if (!n.mhs.length) { V.innerHTML = sel + '<div class="cardx muted">Belum ada peserta pada kelas ini. Atur peserta di menu Pengampu.</div>'; return; }
  const val = {}; n.nilai.forEach(x => val[x.nim + '|' + x.id_komponen] = +x.nilai);
  const cps = [...new Set(n.kom.map(k => k.kode_cpmk))];
  const sc = m => { const o = { c: {}, t: null }; let s = 0, w = 0;
    cps.forEach(p => { let a = 0, b = 0; n.kom.filter(k => k.kode_cpmk === p).forEach(k => { const v = val[m.nim + '|' + k.id]; if (v !== undefined) { a += v * k.bobot; b += +k.bobot; s += v * k.bobot; w += +k.bobot; } }); if (b) o.c[p] = a / b; });
    if (w) o.t = s / w; return o; };
  const R = n.mhs.map(m => ({ m, s: sc(m) })), done = R.filter(r => r.s.t !== null);
  const avgC = p => { const v = done.filter(r => r.s.c[p] !== undefined).map(r => r.s.c[p]); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const cA = cps.map(p => ({ p, v: avgC(p) })), cv = cA.filter(x => x.v !== null), stt = v => v >= amb ? 'tercapai' : v >= amb - 5 ? 'perhatian' : 'belum';
  const tot = done.length ? done.reduce((a, r) => a + r.s.t, 0) / done.length : null, lulus = done.filter(r => r.s.t >= amb).length;
  const full = R.filter(r => n.kom.every(k => val[r.m.nim + '|' + k.id] !== undefined)).length;
  const dist = { 'Sangat Baik': 0, 'Baik': 0, 'Cukup': 0, 'Kurang': 0 }; done.forEach(r => dist[pred(r.s.t)]++);
  const cplOf = p => [...new Set(d.map.filter(x => x.kode_cpmk === p).map(x => x.kode_cpl))];
  const kp = (l, v, s, p) => `<div class="cardx kpi"><small>${l}</small><div class="v">${v}</div><div class="bar"><i style="width:${Math.min(100, p || 0)}%"></i></div><div class="muted" style="margin-top:6px">${s}</div></div>`;
  const q = c.q.toLowerCase(), li = R.filter(r => !q || r.m.nama.toLowerCase().includes(q) || r.m.nim.includes(q)), pages = Math.max(1, Math.ceil(li.length / 10)); c.pg = Math.min(c.pg, pages - 1);
  const low = cv.length ? cv.reduce((a, b) => b.v < a.v ? b : a) : null;
  V.innerHTML = sel + `<div class="grid g4" style="margin-bottom:20px">
    ${kp('Rata-rata nilai MK', tot === null ? '-' : tot.toFixed(1), 'Kelas ' + esc(n.kl) + ' • ' + done.length + ' mhs bernilai', tot)}
    ${kp('Ketercapaian CPMK', cv.filter(x => x.v >= amb).length + ' / ' + cps.length, 'Ambang ' + amb, cps.length ? cv.filter(x => x.v >= amb).length / cps.length * 100 : 0)}
    ${kp('Mahasiswa lulus ambang', lulus + ' / ' + n.mhs.length, done.length ? (lulus / done.length * 100).toFixed(1) + '% dari yang bernilai' : '-', n.mhs.length ? lulus / n.mhs.length * 100 : 0)}
    ${kp('Kelengkapan input', full === n.mhs.length ? 'Lengkap' : full + ' / ' + n.mhs.length, 'Mahasiswa dengan semua komponen terisi', n.mhs.length ? full / n.mhs.length * 100 : 0)}</div>
  <div class="grid g21" style="margin-bottom:20px"><div class="cardx"><h4>Capaian butir CPMK vs ambang ${amb}</h4>${cA.map(x => x.v === null ? `<p class="muted">${esc(x.p)}: belum ada nilai</p>` : `<div style="margin:14px 0"><div style="display:flex;justify-content:space-between;gap:8px"><span><b>${esc(x.p)}</b> <span class="muted">→ ${cplOf(x.p).map(esc).join(', ') || 'belum dipetakan'}</span></span><span>${bd2(stt(x.v), x.v.toFixed(1))}</span></div>
      <div style="position:relative;margin:8px 0"><div class="bar"><i style="width:${Math.min(100, x.v)}%;background:${COL[stt(x.v)]}"></i></div><span style="position:absolute;left:${amb}%;top:-3px;bottom:-3px;width:2px;background:#E5484D" title="Ambang ${amb}"></span></div></div>`).join('')}</div>
    <div class="cardx"><h4>Distribusi predikat nilai</h4><div class="chart"><canvas id="cMkD" role="img" aria-label="Distribusi predikat kelas"></canvas></div></div></div>
  <div class="cardx" style="margin-bottom:20px;${low && low.v < amb ? 'border-left:3px solid var(--wn)' : ''}"><h4>Rekomendasi perbaikan (CQI)</h4>${low && low.v < amb ? `<p><b>${esc(low.p)}</b> berada di angka <b>${low.v.toFixed(1)}</b> (defisit ${(amb - low.v).toFixed(1)} di bawah ambang ${amb}). Tinjau butir asesmen terkait, tambahkan latihan atau remedial sebelum penilaian berikutnya.</p><button class="btn-p" style="margin:0" onclick="mkRtl('${esc(low.p)}','${low.v.toFixed(1)}')">Buat Usulan Tindak Lanjut</button>` : '<p class="muted">Semua CPMK dengan data nilai memenuhi ambang.</p>'}</div>
  <div class="tools"><input placeholder="Cari NIM atau nama…" aria-label="Cari mahasiswa" value="${esc(c.q)}" oninput="mkQ(this.value)"></div>
  <div class="tw"><table><thead><tr><th>NIM</th><th>Nama</th>${cps.map(p => `<th>${esc(p)}</th>`).join('')}<th>Nilai MK</th><th>Predikat</th><th>Status</th></tr></thead><tbody>${li.slice(c.pg * 10, c.pg * 10 + 10).map(r => `<tr><td>${esc(r.m.nim)}</td><td>${esc(r.m.nama)}</td>${cps.map(p => { const v = r.s.c[p]; return v === undefined ? '<td class="muted">–</td>' : `<td${v < amb ? ' style="background:var(--erb)"' : ''}>${v.toFixed(1)}</td>`; }).join('')}<td><b>${r.s.t === null ? '–' : r.s.t.toFixed(1)}</b></td><td>${r.s.t === null ? '–' : pred(r.s.t)}</td><td>${r.s.t === null ? '<span class="muted">Belum dinilai</span>' : bdg(stt(r.s.t))}</td></tr>`).join('') || '<tr><td colspan="9" class="muted">Tidak ada data.</td></tr>'}</tbody></table>
  <div class="pg"><span class="muted">${li.length} mahasiswa</span><button class="btn-s" onclick="S.cm.pg=Math.max(0,S.cm.pg-1);drawMk()" aria-label="Sebelumnya">‹</button><span>${c.pg + 1}/${pages}</span><button class="btn-s" onclick="S.cm.pg=Math.min(${pages - 1},S.cm.pg+1);drawMk()" aria-label="Berikutnya">›</button></div></div>`;
  chart('cMkD', { type: 'doughnut', data: { labels: Object.keys(dist), datasets: [{ data: Object.values(dist), backgroundColor: ['#22B573', '#3B6DF6', '#F5A524', '#E5484D'] }] }, options: { responsive: true, maintainAspectRatio: false, cutout: '65%' } });
}
const mkQ = deb(v => { S.cm.q = v; S.cm.pg = 0; drawMk(); const e = document.querySelector('#v-mk input[aria-label="Cari mahasiswa"]'); if (e) { e.focus(); e.setSelectionRange(v.length, v.length); } }, 250);
function mkRtl(p, v) { // buka form usulan tindak lanjut dengan isian awal dari temuan kelas
  const c = S.cm; go('rtl'); rtlNew(); const m = S.d.map.find(x => x.kode_cpmk === p);
  if (m) S.rn.kode_cpl = m.kode_cpl; S.rn.kode_mk = c.mk;
  S.rn.judul = 'Perbaikan ' + p + ' (' + c.mk + ' kelas ' + c.kl + ')'; S.rn.temuan = 'Rata-rata ' + p + ' sebesar ' + v + ' berada di bawah ambang ' + S.d.prodi.ambang_cpl + '.'; drawRtl();
}

/* ── Portofolio MK PDF, portal mahasiswa lengkap, kelola kurikulum ── */
async function mkPdf() {
  const c = S.cm; toast('Membuat PDF portofolio…');
  try { const r = await call('generatePortofolio', c.mk, act().id, c.kl); dl(r.data.b64, r.data.name); toast('Dokumen ' + r.data.code + ' diterbitkan.', 'o'); } catch (e) { toast(e.message, 'e'); }
}
function capExtra() {
  $('v-cap').insertAdjacentHTML('beforeend', '<div id="capX"><div class="skel"></div></div>');
  const amb = +S.d.prodi.ambang_cpl, st = v => v >= amb ? 'tercapai' : v >= amb - 5 ? 'perhatian' : 'belum';
  const draw = x => {
    if (!$('capX')) return;
    const d = S.d, u = d.user, cap = d.cap, idx = cap.length ? cap.reduce((a, c) => a + +c.nilai_capaian, 0) / cap.length : 0, ok = d.cap.filter(c => +c.nilai_capaian >= amb).map(c => (d.cpl.find(l => l.kode_cpl === c.kode_cpl) || {}).nama).filter(Boolean);
    $('capX').innerHTML = `<h3 style="margin:20px 0 12px">Rincian kontribusi mata kuliah & CPMK</h3>
    ${x.mk.map(m => `<details class="cardx" style="margin-bottom:10px"><summary style="cursor:pointer;display:flex;justify-content:space-between;gap:8px;align-items:center"><span><b>${esc(m.kode)}</b> ${esc(m.nama)} <span class="muted">${esc(m.sks)} SKS • Smt ${esc(m.smt)}</span></span>${bd2(st(m.skor), m.skor.toFixed(1))}</summary>
      ${m.cpmk.map(p => `<div style="margin:12px 0"><div style="display:flex;justify-content:space-between"><span>${esc(p.kode)} <span class="muted">→ ${p.cpl.map(esc).join(', ') || '-'}</span></span><b>${p.nilai.toFixed(1)}</b></div><div class="bar"><i style="width:${Math.min(100, p.nilai)}%;background:${COL[st(p.nilai)]}"></i></div></div>`).join('')}</details>`).join('') || '<div class="cardx muted">Belum ada nilai mata kuliah yang tercatat.</div>'}
    <div class="grid g2" style="margin-top:20px"><div class="cardx"><h4>Catatan dosen/pembimbing akademik</h4>${x.catatan.map(c => `<div class="warn" style="border-left-color:var(--pri);background:var(--act)"><span class="muted">${esc(c.tanggal)} • ${esc(c.nama)}</span><br><span style="white-space:pre-line">${esc(c.catatan)}</span></div>`).join('') || '<p class="muted">Belum ada catatan.</p>'}</div>
    <div class="cardx"><h4>Pratinjau SKPI</h4><p class="muted">Draf — bukan dokumen resmi kelulusan.</p><p><b>${esc(u.nama)}</b> • NIM ${esc(u.ref)}<br>${esc(d.prodi.nama_universitas)} • ${esc(d.prodi.nama_prodi)}<br>Indeks ketercapaian CPL: <b>${idx.toFixed(1)}</b> (${pred(idx)})</p>
      <b>Kompetensi tercapai (${ok.length}/${cap.length} CPL)</b><ul>${ok.map(n => `<li>${esc(n)}</li>`).join('') || '<li class="muted">Belum ada.</li>'}</ul><button class="btn-p" style="margin:0" onclick="capSkpi()"><i class="bi bi-file-earmark-pdf"></i> Unduh Pratinjau SKPI (PDF)</button></div></div>`;
  };
  if (S.pt) draw(S.pt);
  call('getPortal').then(r => { S.pt = r.data; draw(r.data); }).catch(e => toast(e.message, 'e'));
}
async function capSkpi() { toast('Membuat PDF…'); try { const r = await call('generateSKPI'); dl(r.data.b64, r.data.name); toast('Dokumen ' + r.data.code + ' diterbitkan.', 'o'); } catch (e) { toast(e.message, 'e'); } }
async function catOpen(nim) { // panel catatan (admin) pada halaman Mahasiswa
  try {
    const r = await call('getCatatan', nim), m = ((S.d.mhs || S.bm || []).find(x => x.nim === nim) || {}).nama || nim; if ($('catP')) $('catP').remove();
    document.body.insertAdjacentHTML('beforeend', `<div id="catP" class="cardx" style="position:fixed;right:16px;bottom:16px;width:min(440px,calc(100vw - 32px));max-height:80vh;overflow:auto;z-index:60;box-shadow:0 20px 25px -5px rgba(15,23,42,.2)"><h4>Catatan untuk ${esc(m)}</h4>
    ${r.data.map(c => `<div class="warn" style="border-left-color:var(--pri);background:var(--act)"><span class="muted">${esc(c.tanggal)} • ${esc(c.nama_pa)}</span><br>${esc(c.catatan)}${S.d.user.peran === 'admin' || c.dibuat_oleh === S.d.user.email ? ` <button class="btn-s" style="color:var(--er);height:24px;min-width:24px;padding:0 6px" aria-label="Hapus catatan" onclick="delArm(this,'delCat','${esc(c.id)}','${esc(nim)}')"><i class="bi bi-trash"></i></button>` : ''}</div>`).join('') || '<p class="muted">Belum ada catatan.</p>'}
    <label for="catT">Catatan baru (tampil di portal mahasiswa)</label><textarea id="catT" rows="4" maxlength="1000" ${TA}></textarea><div class="tools" style="margin:8px 0 0"><button class="btn-p" style="margin:0" onclick="catSave('${esc(nim)}')">Simpan</button><button class="btn-s" onclick="$('catP').remove()">Tutup</button></div></div>`);
  } catch (e) { toast(e.message, 'e'); }
}
async function catSave(nim) { try { const r = await call('saveCatatan', nim, $('catT').value); toast(r.message, 'o'); catOpen(nim); } catch (e) { toast(e.message, 'e'); } }

const KF = {
  cpl: { t: 'CPL', key: 'kode_cpl', cols: [['kode_cpl', 'Kode'], ['nama', 'Nama'], ['status', 'Status']], f: [['kode_cpl', 'Kode (CPL-01)'], ['nama', 'Nama'], ['deskripsi', 'Deskripsi'], ['ambang_khusus', 'Ambang khusus (opsional)', 'number'], ['status', 'Status', 'sel:aktif,nonaktif']], def: { status: 'aktif' } },
  mk: { t: 'Mata Kuliah', key: 'kode_mk', cols: [['kode_mk', 'Kode'], ['nama', 'Nama'], ['sks', 'SKS'], ['semester_ke', 'Smt'], ['status', 'Status']], f: [['kode_mk', 'Kode (IF-101)'], ['nama', 'Nama'], ['sks', 'SKS', 'number'], ['semester_ke', 'Semester', 'number'], ['status', 'Status', 'sel:aktif,nonaktif']], def: { status: 'aktif', sks: 3, semester_ke: 1 } },
  cpmk: { t: 'CPMK', key: 'kode_cpmk', cols: [['kode_cpmk', 'Kode'], ['kode_mk', 'MK'], ['deskripsi', 'Deskripsi']], f: [['kode_mk', 'Mata kuliah', 'selmk'], ['kode_cpmk', 'Kode (IF-101.1)'], ['deskripsi', 'Deskripsi']], def: {} }
};
function kurExtra() {
  if (S.d.user.peran === 'admin') kurBox();
  if (kurMulti() && !S.kv && S.d.user.peran === 'admin') { $('v-kur').insertAdjacentHTML('beforeend', '<div id="keBox" style="margin-top:20px">' + kurPilihan('Untuk menambah atau mengubah CPL, mata kuliah, dan CPMK, pilih dahulu kurikulumnya. Data baru otomatis masuk ke kurikulum tersebut.') + '</div>'); return; }
  const j = S.kt || 'cpl', K = KF[j], d = S.d, l = j === 'cpl' ? d.cpl : j === 'mk' ? d.mk : d.cpmk;
  $('v-kur').insertAdjacentHTML('beforeend', `<div id="keBox" class="cardx" style="margin-top:20px"><h4 style="margin-bottom:12px">Kelola data ${kurNow() ? esc(kurNow().nama) : 'kurikulum'}</h4><div class="tools" style="margin:0 0 12px">${Object.keys(KF).map(k => `<button class="btn-s" style="${k === j ? 'background:var(--act);color:var(--pri)' : ''}" onclick="S.kt='${k}';S.ke=null;R.kur()">${KF[k].t}</button>`).join('')}<button class="btn-p" style="margin:0" onclick="keNew()"><i class="bi bi-plus-lg"></i> Tambah ${K.t}</button></div>
  ${S.ke ? keForm() : ''}<div class="tw"><table><thead><tr>${K.cols.map(c => `<th>${c[1]}</th>`).join('')}<th></th></tr></thead><tbody>${l.map(x => `<tr>${K.cols.map(c => `<td>${esc(x[c[0]])}</td>`).join('')}<td style="white-space:nowrap"><button class="btn-s" onclick="keEdit('${esc(x[K.key])}')">Ubah</button> <button class="btn-s" style="color:var(--er)" onclick="delArm(this,'keDel','${j}','${esc(x[K.key])}')"><i class="bi bi-trash"></i> Hapus</button></td></tr>`).join('')}</tbody></table></div></div>`);
}
/* ── Kelola daftar kurikulum (admin): aturan angkatan, tambah (+salin), ubah, hapus, pilih untuk dikelola ── */
function kurIsi() { const c = {}, z = k => c[k] = c[k] || { cpl: 0, mk: 0 }; S.raw.cpl.forEach(x => z(kurOf(x)).cpl++); S.raw.mk.forEach(x => z(kurOf(x)).mk++); return c; }
const kurKe = () => setTimeout(() => { const b = $('keBox'); if (b) b.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 30);
function kurLangkah() { // urutan kerja penyusunan satu kurikulum, dengan status tiap langkah
  const d = S.d, k = kurNow(); if (!k) return '';
  const tot = {}; d.map.forEach(m => tot[m.kode_cpl] = (tot[m.kode_cpl] || 0) + +m.bobot);
  const ok100 = d.cpl.filter(c => Math.abs((tot[c.kode_cpl] || 0) - 100) < .05).length, pet = new Set(d.map.map(m => m.kode_cpmk)), cpOk = d.cpmk.filter(c => pet.has(c.kode_cpmk)).length;
  const L = [['CPL', d.cpl.length + ' CPL', d.cpl.length > 0, "S.kt='cpl';S.ke=null;R.kur();kurKe()"], ['Mata kuliah', d.mk.length + ' MK', d.mk.length > 0, "S.kt='mk';S.ke=null;R.kur();kurKe()"],
    ['CPMK', d.cpmk.length + ' CPMK', d.cpmk.length > 0, "S.kt='cpmk';S.ke=null;R.kur();kurKe()"], ['Pemetaan & bobot', ok100 + '/' + d.cpl.length + ' CPL = 100%', d.cpl.length > 0 && ok100 === d.cpl.length && cpOk === d.cpmk.length, "go('map')"],
    ['Komponen asesmen', 'per mata kuliah', null, "go('komp')"], ['Profil lulusan', 'CPL → PL', null, "go('pl')"]];
  return `<div class="cardx" style="margin-bottom:20px"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center"><h4>Langkah penyusunan ${esc(k.nama)}</h4><span class="muted">${esc(kurRng(k))}</span></div>
  <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin-top:12px">${L.map((x, i) => `<button type="button" class="btn-s" style="height:auto;padding:10px 12px;display:block;text-align:left;white-space:normal" onclick="${x[3]}"><span class="muted">Langkah ${i + 1}</span>${x[2] === null ? '' : x[2] ? ' <i class="bi bi-check-circle-fill" style="color:var(--ok)" aria-label="selesai"></i>' : ' <i class="bi bi-exclamation-circle" style="color:var(--wn)" aria-label="belum lengkap"></i>'}<br><b>${x[0]}</b><br><span class="muted">${x[1]}</span></button>`).join('')}</div></div>`;
}
function kurBox() {
  if (!kurList().length) return; // server lama tanpa daftar kurikulum
  const raw = S.raw, ks = kurList(), first = String(ks[0].id), isi = kurIsi(), multi = ks.length > 1, mc = {}, am = {}, luar = {};
  (raw.mhs || []).forEach(m => { const k = am[m.angkatan] = am[m.angkatan] || kurAngC(m.angkatan, ks); mc[k] = (mc[k] || 0) + 1; if (!ks.some(x => kurCocok(x, Number(m.angkatan)))) luar[m.angkatan] = 1; });
  const ada = id => isi[id] && (isi[id].cpl || isi[id].mk), sumber = ks.filter(k => ada(String(k.id))), e = S.kf, x = S.ks;
  const form = e ? `<div class="cardx" style="margin:12px 0;background:var(--hov)"><h4>${e.baru ? 'Tambah' : 'Ubah'} kurikulum</h4><div class="grid g2">
    <div><label for="kf_nama">Nama (mis. Kurikulum 2025)</label><input id="kf_nama" value="${esc(e.v.nama || '')}" oninput="S.kf.v.nama=this.value"></div>
    <div><label for="kf_tahun">Tahun kurikulum</label><input id="kf_tahun" type="number" inputmode="numeric" value="${esc(e.v.tahun || '')}" oninput="${e.baru ? 'kfTahun(this.value)' : 'S.kf.v.tahun=this.value'}"></div>
    <div><label for="kf_dari">Berlaku mulai angkatan (kosong = sejak awal)</label><input id="kf_dari" type="number" inputmode="numeric" value="${esc(e.v.angkatan_dari == null ? '' : e.v.angkatan_dari)}" oninput="S.kf.v.angkatan_dari=this.value;S.kf.drM=1"></div>
    <div><label for="kf_sampai">Sampai angkatan (kosong = seterusnya)</label><input id="kf_sampai" type="number" inputmode="numeric" value="${esc(e.v.angkatan_sampai == null ? '' : e.v.angkatan_sampai)}" oninput="S.kf.v.angkatan_sampai=this.value"></div>
    <div><label for="kf_st">Status</label><select id="kf_st" onchange="S.kf.v.status=this.value"><option ${e.v.status !== 'nonaktif' ? 'selected' : ''}>aktif</option><option ${e.v.status === 'nonaktif' ? 'selected' : ''}>nonaktif</option></select></div>
    ${e.baru ? `<div><label for="kf_dr">Isi awal</label><select id="kf_dr" onchange="S.kf.dari=this.value;$('kf_ak').disabled=!this.value"><option value="">Kosong (diisi manual)</option>${sumber.map(k => `<option value="${esc(k.id)}" ${String(k.id) === e.dari ? 'selected' : ''}>Salin dari ${esc(k.nama)}</option>`).join('')}</select></div>
    <div><label for="kf_ak">Akhiran kode salinan (CPL-01 → CPL-01-25)</label><input id="kf_ak" maxlength="6" value="${esc(e.ak || '')}" ${e.dari ? '' : 'disabled'} oninput="S.kf.ak=this.value;S.kf.akM=1"></div>` : ''}</div>
    ${e.baru ? `<label style="display:flex;gap:8px;align-items:center;margin:12px 0 0;text-transform:none;letter-spacing:0;font-weight:500"><input type="checkbox" style="width:18px;height:18px;margin:0" ${e.tt ? 'checked' : ''} onchange="S.kf.tt=this.checked"> Batasi otomatis kurikulum lain yang masih berlaku untuk angkatan ini (mis. Kurikulum 2022 menjadi s.d. angkatan 2024)</label>
    <p class="muted" style="margin:8px 0 0">Disarankan menyalin isi kurikulum lama lalu menyesuaikannya: CPL, mata kuliah, CPMK, bobot pemetaan, dan komponen asesmen ikut tersalin. Kurikulum lama tidak berubah.</p>` : '<p class="muted" style="margin:10px 0 0">Mengubah rentang angkatan atau status menghitung ulang capaian mahasiswa; mengganti nama saja tidak.</p>'}
    <div class="tools" style="margin:12px 0 0"><button id="kfB" class="btn-p" style="margin:0" onclick="kfSave()">Simpan</button><button class="btn-s" onclick="S.kf=null;R.kur()">Batal</button></div></div>` : '';
  const cp = x ? `<div class="cardx" style="margin:12px 0 0;background:var(--hov)"><h4>Isi ${esc((ks.find(k => String(k.id) === x.ke) || {}).nama || x.ke)} dari kurikulum lain</h4><div class="grid g2">
    <div><label for="ks_dr">Salin dari</label><select id="ks_dr" onchange="S.ks.dari=this.value">${sumber.filter(k => String(k.id) !== x.ke).map(k => `<option value="${esc(k.id)}" ${String(k.id) === x.dari ? 'selected' : ''}>${esc(k.nama)}</option>`).join('')}</select></div>
    <div><label for="ks_ak">Akhiran kode</label><input id="ks_ak" maxlength="6" value="${esc(x.ak || '')}" oninput="S.ks.ak=this.value"></div></div>
    <p class="muted" style="margin:10px 0 0">CPL, mata kuliah, CPMK, bobot pemetaan, dan komponen asesmen disalin dengan akhiran pada kode (mis. CPL-01 → CPL-01-${esc(x.ak || '25')}). Kurikulum sumber tidak berubah.</p>
    <div class="tools" style="margin:12px 0 0"><button id="ksB" class="btn-p" style="margin:0" onclick="ksGo()">Salin sekarang</button><button class="btn-s" onclick="S.ks=null;R.kur()">Batal</button></div></div>` : '';
  const html = `<div class="cardx" style="margin:${multi ? '0 0 20px' : '20px 0 0'}"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><h4>Daftar kurikulum prodi</h4><button class="btn-p" style="margin:0" onclick="kfNew()"><i class="bi bi-plus-lg"></i> Tambah kurikulum</button></div>
  <p class="muted" style="margin:6px 0 10px">${multi ? 'Pilih <b>Kelola</b> pada kurikulum yang ingin disusun; semua halaman lalu menampilkan data kurikulum itu saja. ' : ''}Setiap angkatan otomatis memakai kurikulum yang rentang angkatannya memuat angkatan tersebut. Prodi dengan satu kurikulum tidak perlu mengubah apa pun.</p>${form}
  ${Object.keys(luar).length ? `<div class="warn" style="margin:0 0 12px">Angkatan ${Object.keys(luar).sort().map(esc).join(', ')} belum tercakup rentang kurikulum mana pun dan sementara memakai ${esc(ks[0].nama)}. Atur rentang angkatannya.</div>` : ''}
  <div class="tw"><table><thead><tr><th>Kurikulum</th><th>Berlaku untuk</th><th>CPL</th><th>MK</th><th>Mhs aktif</th><th>Status</th><th></th></tr></thead><tbody>${ks.map(k => { const id = String(k.id), c = isi[id] || { cpl: 0, mk: 0 }, aktif = multi && id === S.kv;
    return `<tr${aktif ? ' style="background:var(--act)"' : ''}><td><b>${esc(k.nama)}</b><br><span class="muted">${esc(id)}${id === first && multi ? ' • menampung data lama' : ''}</span></td><td>${esc(kurRng(k))}</td><td>${c.cpl}</td><td>${c.mk}</td><td>${mc[id] || 0}</td><td>${esc(k.status || 'aktif')}</td>
    <td style="white-space:nowrap">${multi ? (aktif ? '<span class="muted"><i class="bi bi-check2-circle"></i> Sedang dikelola</span>' : `<button class="btn-p" style="margin:0" onclick="kurPick('${esc(id)}','kur')">Kelola</button>`) : ''} <button class="btn-s" onclick="kfEdit('${esc(id)}')">Ubah</button>${!ada(id) && sumber.some(s2 => String(s2.id) !== id) ? ` <button class="btn-s" onclick="ksOpen('${esc(id)}')">Isi dari kurikulum lain</button>` : ''}${id === first ? '' : ` <button class="btn-s" onclick="delArm(this,'kfDel','${esc(id)}')">Hapus</button>`}</td></tr>`; }).join('')}</tbody></table></div>${cp}</div>`;
  if (multi) $('v-kur').querySelector('.ph').insertAdjacentHTML('afterend', html + kurLangkah());
  else $('v-kur').insertAdjacentHTML('beforeend', html);
}
function kfNew() { const sb = kurList().filter(k => { const c = kurIsi()[String(k.id)]; return c && (c.cpl || c.mk); }); S.ks = null; S.kf = { baru: true, v: { status: 'aktif' }, dari: sb.length ? String(sb[sb.length - 1].id) : '', ak: '', tt: true }; R.kur(); }
function kfEdit(id) { const k = kurList().find(x => String(x.id) === id); S.ks = null; S.kf = { baru: false, v: Object.assign({}, k) }; R.kur(); }
function kfTahun(v) { // tahun mengisi otomatis angkatan awal & akhiran kode selama belum diubah manual
  const e = S.kf; e.v.tahun = v;
  if (!e.akM) { e.ak = String(v).slice(-2); if ($('kf_ak')) $('kf_ak').value = e.ak; }
  if (!e.drM && /^\d{4}$/.test(v)) { e.v.angkatan_dari = v; if ($('kf_dari')) $('kf_dari').value = v; }
}
async function kfSave() {
  const e = S.kf, b = $('kfB'); if (!e || (b && b.disabled)) return;
  const op = e.baru ? { dari: e.dari || '', akhiran: String(e.ak || '').trim().toUpperCase(), tutup: !!e.tt } : null;
  if (op && op.dari && !/^[A-Z0-9]{1,6}$/.test(op.akhiran)) return toast('Akhiran kode 1–6 huruf/angka, mis. 25.', 'e');
  if (b) { b.disabled = true; b.textContent = 'Menyimpan…'; }
  try {
    const r = await call('saveKur', e.v, e.baru, op); toast(r.message, 'o'); S.kf = null; await refresh(); dClr();
    if (e.baru && kurMulti() && r.data && r.data.id) kurPick(r.data.id, 'kur'); else R.kur();
  } catch (er) { toast(er.message, 'e'); if (b) { b.disabled = false; b.textContent = 'Simpan'; } }
}
async function kfDel(id) {
  try { const r = await call('hapusKur', id); toast(r.message, 'o'); if (S.kv === id) { S.kv = ''; LS.s('kv', ''); } await refresh(); dClr(); R.kur(); } catch (e) { toast(e.message, 'e'); }
}
function ksOpen(ke) { const k = kurList().find(x => String(x.id) === ke) || {}, sb = kurList().filter(x => String(x.id) !== ke && (kurIsi()[String(x.id)] || {}).cpl); S.kf = null; S.ks = { ke, dari: sb.length ? String(sb[sb.length - 1].id) : '', ak: kurSfx(ke) || String(k.tahun || '').slice(-2) }; R.kur(); }
async function ksGo() {
  const x = S.ks, b = $('ksB'); if (!x || (b && b.disabled)) return;
  if (!x.dari) return toast('Pilih kurikulum sumber.', 'e');
  if (!/^[A-Z0-9]{1,6}$/i.test(String(x.ak || '').trim())) return toast('Akhiran kode 1–6 huruf/angka, mis. 25.', 'e');
  if (b) { b.disabled = true; b.textContent = 'Menyalin…'; }
  try { const r = await call('salinKur', x.dari, x.ke, String(x.ak).trim().toUpperCase()); toast(r.message, 'o'); S.ks = null; await refresh(); dClr(); R.kur(); } catch (e) { toast(e.message, 'e'); if (b) { b.disabled = false; b.textContent = 'Salin sekarang'; } }
}
function keForm() {
  const K = KF[S.kt || 'cpl'], e = S.ke, v = e.v;
  return `<div class="cardx" style="margin-bottom:12px;background:var(--hov)"><h4>${e.baru ? 'Tambah' : 'Ubah'} ${K.t}</h4>${kurHint(e)}<div class="grid g2">${K.f.map(f => { const k = f[0], ty = f[2] || 'text', dis = !e.baru && (k === K.key || (S.kt === 'cpmk' && k === 'kode_mk')) ? 'disabled' : '';
    const inp = ty.indexOf('sel:') === 0 ? `<select id="ke_${k}" ${dis} onchange="S.ke.v.${k}=this.value">${ty.slice(4).split(',').map(o => `<option ${o === v[k] ? 'selected' : ''}>${o}</option>`).join('')}</select>`
      : ty === 'selmk' ? `<select id="ke_${k}" ${dis} onchange="S.ke.v.${k}=this.value${e.baru ? ';keMk(this.value)' : ''}">${S.d.mk.map(m => `<option value="${esc(m.kode_mk)}" ${m.kode_mk === v[k] ? 'selected' : ''}>${esc(m.kode_mk)} — ${esc(m.nama)}</option>`).join('')}</select>`
      : `<input id="ke_${k}" type="${ty}" value="${esc(v[k] == null ? '' : v[k])}" ${dis} oninput="S.ke.v.${k}=this.value">`;
    return `<div><label for="ke_${k}">${f[1]}</label>${inp}</div>`; }).join('')}</div>
  <div class="tools" style="margin:12px 0 0"><button class="btn-p" style="margin:0" id="keB" onclick="keSave()">Simpan</button><button class="btn-s" onclick="S.ke=null;R.kur()">Batal</button></div></div>`;
}
function keNew() { const j = S.kt || 'cpl'; S.ke = { baru: true, v: Object.assign({}, KF[j].def, keSaran(j), j !== 'cpmk' && S.kv ? { id_kurikulum: S.kv } : {}) }; R.kur(); }
function kurSfx(id) { // akhiran kode yang dipakai kurikulum ini (dari kode yang sudah ada), atau saran dari tahunnya
  const ks = kurList(); if (!id || !ks.length || id === String(ks[0].id)) return '';
  const codes = S.raw.cpl.filter(c => kurOf(c) === id).map(c => c.kode_cpl).concat(S.raw.mk.filter(m => kurOf(m) === id).map(m => m.kode_mk));
  for (const c of codes) { const m = /^(?:CPL-\d{2}|[A-Z]{2,4}-\d{3})-([A-Z0-9]{1,6})$/.exec(c); if (m) return m[1]; }
  const k = ks.find(x => String(x.id) === id); return k && k.tahun ? String(k.tahun).slice(-2) : '';
}
const cpmkNext = mk => mk + '.' + (S.d.cpmk.filter(c => c.kode_mk === mk).reduce((m, c) => Math.max(m, +((/\.(\d+)$/.exec(c.kode_cpmk) || [])[1] || 0)), 0) + 1);
function keSaran(j) { // kode berikutnya yang disarankan (tetap bisa diubah)
  if (j === 'cpl') { const sf = kurSfx(S.kv), n = S.d.cpl.reduce((m, c) => Math.max(m, +((/^CPL-(\d{2})/.exec(c.kode_cpl) || [])[1] || 0)), 0) + 1; return n < 100 ? { kode_cpl: 'CPL-' + ('0' + n).slice(-2) + (sf ? '-' + sf : '') } : {}; }
  if (j === 'cpmk') { const mk = S.d.mk[0] && S.d.mk[0].kode_mk; return mk ? { kode_mk: mk, kode_cpmk: cpmkNext(mk) } : {}; }
  return {};
}
function keMk(mk) { S.ke.v.kode_cpmk = cpmkNext(mk); const i = $('ke_kode_cpmk'); if (i) i.value = S.ke.v.kode_cpmk; }
function kurHint(e) { // menjelaskan ke kurikulum mana data ini masuk
  if (!kurMulti()) return '';
  if (S.kt === 'cpmk') return '<p class="muted" style="margin:4px 0 10px">CPMK mengikuti kurikulum mata kuliahnya.</p>';
  const id = e.baru ? String(e.v.id_kurikulum || kurList()[0].id) : kurOf(e.v), k = kurList().find(x => String(x.id) === id) || {}, sf = kurSfx(id);
  return `<p class="muted" style="margin:4px 0 10px">${e.baru ? 'Akan masuk ke' : 'Milik'} <b>${esc(k.nama || id)}</b>${sf ? ` • kode di kurikulum ini berakhiran <b>-${esc(sf)}</b> (mis. ${S.kt === 'mk' ? 'IF-101-' : 'CPL-01-'}${esc(sf)})` : ''}.</p>`;
}
function keEdit(k) { const j = S.kt || 'cpl', K = KF[j], l = j === 'cpl' ? S.d.cpl : j === 'mk' ? S.d.mk : S.d.cpmk; S.ke = { baru: false, v: Object.assign({}, l.find(x => String(x[K.key]) === k)) }; R.kur(); }
async function keSave() {
  const b = $('keB'); if (b) { if (b.disabled) return; b.disabled = true; b.textContent = 'Menyimpan…'; } // cegah klik ganda
  try { const r = await call('saveKurikulum', S.kt || 'cpl', S.ke.v, S.ke.baru); toast(r.message, 'o'); S.ke = null; await refresh(); S.an = null; S.nc = {}; R.kur(); } catch (e) { toast(e.message, 'e'); if (b) { b.disabled = false; b.textContent = 'Simpan'; } }
}

/* ── Kelola komponen asesmen per mata kuliah (admin) ── */
const kpDirty = () => S.kp && !S.kp.loading && JSON.stringify(S.kp.rows) !== S.kp.base;
function rKomp() {
  if (!S.d.mk.length) { $('v-komp').innerHTML = '<div class="cardx muted">Belum ada mata kuliah. Tambahkan di menu Kurikulum.</div>'; return; }
  if (kpDirty()) return drawKomp(); // jangan timpa perubahan yang belum disimpan
  kpLoad(S.kp ? S.kp.mk : S.d.mk[0].kode_mk);
}
function kpSw(mk) { if (kpDirty()) { toast('Simpan atau batalkan perubahan terlebih dahulu.', 'e'); return drawKomp(); } kpLoad(mk); }
function kpLoad(mk) {
  S.kp = { mk, rows: [], base: '[]', used: {}, loading: true }; drawKomp();
  call(S.d.user.peran === 'admin' ? 'getKomponen' : 'getKompDosen', mk).then(r => {
    if (!S.kp || S.kp.mk !== mk) return;
    S.kp.rows = r.data.kom.map(k => ({ id: k.id, nama_komponen: k.nama_komponen, kode_cpmk: k.kode_cpmk, bobot: +k.bobot })); S.kp.used = r.data.used; S.kp.pend = !!r.data.usulan; S.kp.base = JSON.stringify(S.kp.rows); S.kp.loading = false; drawKomp();
  }).catch(e => toast(e.message, 'e'));
}
function drawKomp() {
  const d = S.d, K = S.kp, cp = d.cpmk.filter(c => c.kode_mk === K.mk);
  const tabel = K.loading ? '<div class="skel"></div>'.repeat(3) : !cp.length ? '<div class="cardx muted">Mata kuliah ini belum memiliki CPMK. Tambahkan CPMK di menu Kurikulum → Kelola data kurikulum, lalu kembali ke sini.</div>' :
    `<div id="kpD" class="warn" style="margin:0 0 12px" hidden>Ada perubahan yang belum disimpan.</div><div id="kpM" class="warn" style="margin:0 0 12px" hidden></div>
    <div class="tw"><table><thead><tr><th>Nama komponen</th><th>CPMK terkait</th><th>Bobot (%)</th><th>Nilai tercatat</th><th></th></tr></thead><tbody>${K.rows.map((r, i) => { const u = K.used[r.id] || 0;
      return `<tr><td><input value="${esc(r.nama_komponen)}" maxlength="60" aria-label="Nama komponen" style="width:100%;min-width:160px;text-align:left" oninput="S.kp.rows[${i}].nama_komponen=this.value;kpUp()"></td>
      <td><select aria-label="CPMK" onchange="S.kp.rows[${i}].kode_cpmk=this.value;kpUp()">${cp.map(c => `<option value="${esc(c.kode_cpmk)}" ${c.kode_cpmk === r.kode_cpmk ? 'selected' : ''}>${esc(c.kode_cpmk)}</option>`).join('')}</select></td>
      <td><input type="number" min="0" max="100" step="0.01" inputmode="decimal" aria-label="Bobot" value="${r.bobot}" oninput="S.kp.rows[${i}].bobot=this.value===''?0:+this.value;kpUp()"></td>
      <td>${u ? bd2('perhatian', u + ' nilai') : '<span class="muted">–</span>'}</td><td><button class="btn-s" ${u ? 'disabled title="Sudah memiliki nilai, tidak dapat dihapus"' : ''} onclick="kpDel(${i})" aria-label="Hapus komponen"><i class="bi bi-trash"></i></button></td></tr>`; }).join('') || '<tr><td colspan="5" class="muted">Belum ada komponen. Klik “Tambah komponen”.</td></tr>'}</tbody>
    <tfoot><tr><th colspan="2">Total bobot (wajib 100%)</th><th id="kpT"></th><th colspan="2"></th></tr></tfoot></table></div>`;
  $('v-komp').innerHTML = `<div class="ph"><div><h2>Komponen Asesmen Mata Kuliah</h2><p>Atur komponen penilaian, CPMK yang diukur, dan bobotnya. Total bobot harus 100%.</p></div>
  <div class="tools" style="margin:0"><select aria-label="Mata kuliah" onchange="kpSw(this.value)">${d.mk.map(m => `<option value="${esc(m.kode_mk)}" ${m.kode_mk === K.mk ? 'selected' : ''}>${esc(m.kode_mk)} — ${esc(m.nama)}</option>`).join('')}</select>
  ${cp.length && !K.loading ? '<button class="btn-s" onclick="kpAdd()"><i class="bi bi-plus-lg"></i> Tambah komponen</button><button class="btn-s" onclick="kpNorm()">Normalisasi ke 100%</button><button class="btn-s" onclick="kpLoad(S.kp.mk)">Batal</button><button class="btn-p" style="margin:0" onclick="kpSave()"><i class="bi bi-check2"></i> ' + (d.user.peran === 'admin' ? 'Simpan' : 'Ajukan perubahan') + '</button>' : ''}</div></div>${tabel}`;
  if (cp.length && !K.loading) kpUp();
  kpPend();
}
function kpUp() {
  const K = S.kp, t = Math.round(K.rows.reduce((s, r) => s + (+r.bobot || 0), 0) * 100) / 100;
  if ($('kpT')) $('kpT').innerHTML = bd2(Math.abs(t - 100) < .01 ? 'tercapai' : 'belum', t + '%');
  if ($('kpD')) $('kpD').hidden = !kpDirty();
  const miss = S.d.cpmk.filter(c => c.kode_mk === K.mk && !K.rows.some(r => r.kode_cpmk === c.kode_cpmk));
  if ($('kpM')) { $('kpM').hidden = !miss.length; $('kpM').textContent = 'CPMK belum memiliki komponen: ' + miss.map(c => c.kode_cpmk).join(', '); }
}
function kpAdd() { const c = S.d.cpmk.find(x => x.kode_mk === S.kp.mk); S.kp.rows.push({ id: '', nama_komponen: '', kode_cpmk: c.kode_cpmk, bobot: 0 }); drawKomp(); }
function kpDel(i) { S.kp.rows.splice(i, 1); drawKomp(); }
function kpNorm() {
  const K = S.kp, t = K.rows.reduce((s, r) => s + (+r.bobot || 0), 0); if (!t) return toast('Isi bobot terlebih dahulu.', 'e');
  K.rows.forEach(r => r.bobot = Math.round(r.bobot / t * 10000) / 100);
  const diff = Math.round((100 - K.rows.reduce((s, r) => s + r.bobot, 0)) * 100) / 100; K.rows[K.rows.length - 1].bobot = Math.round((K.rows[K.rows.length - 1].bobot + diff) * 100) / 100; drawKomp();
}
async function kpSave() {
  try {
    const r = await call(S.d.user.peran === 'admin' ? 'saveKomponen' : 'ajukanKomponen', S.kp.mk, S.kp.rows); toast(r.message, /Peringatan/.test(r.message) ? '' : 'o');
    S.uk = null; S.nc = {}; S.cc = {}; S.an = null; await refresh(); kpLoad(S.kp.mk);
  } catch (e) { toast(e.message, 'e'); }
}

/* ── Usulan komponen dosen, Dosen PA, verifikasi impor nilai ── */
function kpPend() {
  const K = S.kp, adm = S.d.user.peran === 'admin';
  if (!adm && K.pend) $('v-komp').querySelector('.ph').insertAdjacentHTML('afterend', '<div class="warn" style="margin:0 0 12px">Ada usulan perubahan komponen untuk mata kuliah ini yang menunggu keputusan admin.</div>');
  if (!$('kpU')) $('v-komp').insertAdjacentHTML('beforeend', '<div id="kpU" style="margin-top:20px"></div>');
  if (S.uk) drawUk(); else call('getUsulanKomp').then(r => { S.uk = r.data; drawUk(); }).catch(() => {});
}
function drawUk() {
  const el = $('kpU'); if (!el) return; const adm = S.d.user.peran === 'admin', L = S.uk || [], st = { menunggu: 'perhatian', disetujui: 'tercapai', ditolak: 'belum' };
  el.innerHTML = `<h3 style="margin:0 0 12px">Usulan perubahan komponen</h3><div class="tw"><table><thead><tr><th>MK</th><th>Pengaju</th><th>Komponen diusulkan</th><th>Status</th><th></th></tr></thead><tbody>${L.map(u => `<tr><td>${esc(u.kode_mk)}</td><td>${esc(u.nama_pengaju)}<br><span class="muted">${esc(String(u.dibuat_pada).slice(0, 10))}</span></td><td>${u.data.map(r => esc(r.nama_komponen) + ' (' + esc(r.kode_cpmk) + ', ' + esc(r.bobot) + '%)').join('<br>')}</td>
    <td>${bd2(st[u.status], esc(u.status))}${u.catatan ? '<br><span class="muted">' + esc(u.catatan) + '</span>' : ''}</td><td>${adm && u.status === 'menunggu' ? `<input id="uc-${esc(u.id)}" placeholder="Catatan (wajib untuk tolak)" aria-label="Catatan keputusan" style="min-width:180px"> <button class="btn-s" onclick="ukAct('${esc(u.id)}','tolak')">Tolak</button> <button class="btn-p" style="margin:0" onclick="ukAct('${esc(u.id)}','setujui')">Setujui</button>` : (!adm && u.status === 'menunggu' ? `<button class="btn-s" onclick="delArm(this,'delUs','${esc(u.id)}')">Batalkan usulan</button>` : '')}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Belum ada usulan.</td></tr>'}</tbody></table></div>`;
}
async function ukAct(id, aksi) {
  try { const r = await call('putusanKomp', id, aksi, ($('uc-' + id) || {}).value || ''); toast(r.message, 'o'); S.uk = null; S.nc = {}; S.cc = {}; S.an = null; await refresh(); if (!kpDirty()) kpLoad(S.kp.mk); else kpPend(); } catch (e) { toast(e.message, 'e'); }
}

function paBulk() { // penetapan Dosen PA (admin)
  const d = S.d, angs = [...new Set(d.mhs.map(m => String(m.angkatan)))].sort(); if ($('paP')) $('paP').remove();
  document.body.insertAdjacentHTML('beforeend', `<div id="paP" class="cardx" style="position:fixed;right:16px;bottom:16px;width:min(440px,calc(100vw - 32px));max-height:80vh;overflow:auto;z-index:60;box-shadow:0 20px 25px -5px rgba(15,23,42,.2)"><h4>Penetapan Dosen PA</h4>
  <label for="paD">Dosen PA</label><select id="paD">${d.dosen.map(x => `<option value="${esc(x.nip)}">${esc(x.nama)}</option>`).join('')}</select>
  <label for="paA">Seluruh mahasiswa angkatan</label><select id="paA"><option value="">— pilih angkatan —</option>${angs.map(a => `<option>${a}</option>`).join('')}</select>
  <label for="paN">atau daftar NIM (satu per baris; diutamakan bila diisi)</label><textarea id="paN" rows="4" ${TA}></textarea>
  <label class="chk"><input id="paT" type="checkbox"> Ganti PA yang sudah ada</label><div class="tools" style="margin:8px 0 0"><button class="btn-p" style="margin:0" onclick="paSave()">Tetapkan</button><button class="btn-s" onclick="$('paP').remove()">Tutup</button></div></div>`);
}
async function paSave() {
  const n = $('paN').value.split(/\s+/).filter(Boolean), a = $('paA').value, nims = n.length ? n : S.d.mhs.filter(m => String(m.angkatan) === a).map(m => m.nim);
  if (!nims.length) return toast('Pilih angkatan atau isi daftar NIM.', 'e');
  try { const r = await call('setPA', nims, $('paD').value, $('paT').checked); toast(r.message, 'o'); $('paP').remove(); } catch (e) { toast(e.message, 'e'); }
}
function rBim() { $('v-bim').innerHTML = '<div class="skel"></div>'.repeat(3); call('getBimbingan').then(r => { S.bm = r.data; drawBim(); }).catch(e => toast(e.message, 'e')); }
function drawBim() {
  const amb = +S.d.prodi.ambang_cpl, L = S.bm || [];
  $('v-bim').innerHTML = `<div class="ph"><div><h2>Mahasiswa Bimbingan Akademik</h2><p>${L.length} mahasiswa. Catatan Anda tampil di portal mahasiswa yang bersangkutan.</p></div></div><div class="tw"><table><thead><tr><th>NIM</th><th>Nama</th><th>Angkatan</th><th>Rata CPL</th><th>CPL di bawah ambang</th><th></th></tr></thead><tbody>${L.map(m => `<tr><td>${esc(m.nim)}</td><td>${esc(m.nama)}</td><td>${esc(m.angkatan)}</td><td>${m.rata === null ? '–' : bd2(m.rata >= amb ? 'tercapai' : m.rata >= amb - 5 ? 'perhatian' : 'belum', m.rata.toFixed(1))}</td><td>${m.bawah}</td><td><button class="btn-s" onclick="catOpen('${esc(m.nim)}')">Catatan</button></td></tr>`).join('') || '<tr><td colspan="6" class="muted">Belum ada mahasiswa yang ditetapkan kepada Anda. Hubungi admin prodi.</td></tr>'}</tbody></table></div>`;
}

/* ── Impor Excel nilai: verifikasi dulu, terapkan ke tabel, baru simpan ── */
function nlTpl() {
  if (!S.nl) return toast('Pilih mata kuliah dan kelas terlebih dahulu.', 'e'); if (!window.XLSX) return toast('Pustaka Excel belum termuat, coba lagi sebentar.', 'e');
  const ids = S.nl.kom.map(k => k.id), wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['NIM', 'Nama'].concat(ids)].concat(S.nl.mhs.map(m => [m.nim, m.nama].concat(ids.map(() => ''))))), 'Nilai');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Kolom (ID komponen)', 'Nama komponen', 'CPMK', 'Bobot %']].concat(S.nl.kom.map(k => [k.id, k.nama_komponen, k.kode_cpmk, k.bobot]))), 'Panduan');
  XLSX.writeFile(wb, 'Template_Nilai_' + S.nm + '.xlsx');
}
function nlFile(inp) {
  const f = inp.files[0]; if (!f) return; inp.value = '';
  if (!S.nl) return toast('Pilih mata kuliah dan kelas terlebih dahulu.', 'e'); if (!window.XLSX) return toast('Pustaka Excel belum termuat, coba lagi sebentar.', 'e'); if (f.size > 2e6) return toast('Berkas maksimal 2 MB.', 'e');
  const rd = new FileReader();
  rd.onload = e => {
    try {
      const wb = XLSX.read(e.target.result, { type: 'array' }), rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' }), ids = S.nl.kom.map(k => k.id), nims = new Set(S.nl.mhs.map(m => m.nim)), seen = new Set(), okc = [], bad = [];
      const hd = rows.length ? Object.keys(rows[0]) : [], unk = hd.filter(h => h !== 'NIM' && h !== 'Nama' && ids.indexOf(h) < 0);
      if (!hd.length || !ids.some(i => hd.indexOf(i) >= 0)) return toast('Tidak ada kolom komponen yang dikenali. Gunakan template dari tombol Template Excel.', 'e');
      rows.forEach((r, i) => {
        const nim = String(r.NIM != null ? r.NIM : '').trim(); if (!nim) return;
        if (!nims.has(nim)) return bad.push({ n: i + 2, err: 'NIM ' + nim + ' bukan peserta kelas ini' });
        if (seen.has(nim)) return bad.push({ n: i + 2, err: 'NIM ' + nim + ' muncul lebih dari sekali' }); seen.add(nim);
        ids.forEach(id => { const v = r[id]; if (v === '' || v === undefined) return; const x = +String(v).replace(',', '.');
          if (isNaN(x) || x < 0 || x > 100) bad.push({ n: i + 2, err: nim + ' • ' + id + ': nilai "' + v + '" tidak valid (harus 0–100)' }); else okc.push({ k: nim + '|' + id, v: Math.round(x * 100) / 100 }); });
      });
      S.ni = { ok: okc, bad, unk, key: S.nk }; nlPrev();
    } catch (x) { toast('Berkas tidak dapat dibaca.', 'e'); }
  };
  rd.readAsArrayBuffer(f);
}
function nlPrev() {
  const n = S.ni; if (!n || !$('nlImp')) return;
  $('nlImp').innerHTML = `<div class="cardx" style="margin-bottom:16px"><h4>Hasil verifikasi berkas</h4><p>${n.ok.length} nilai valid • ${n.bad.length} masalah${n.unk.length ? ' • kolom diabaikan: ' + n.unk.map(esc).join(', ') : ''}</p>${n.bad.slice(0, 8).map(x => `<div class="warn">Baris ${x.n}: ${esc(x.err)}</div>`).join('')}${n.bad.length > 8 ? `<p class="muted">…dan ${n.bad.length - 8} masalah lain.</p>` : ''}
  <div class="tools" style="margin:12px 0 0"><button class="btn-p" style="margin:0" ${n.ok.length ? '' : 'disabled'} onclick="nlApply()">Terapkan ${n.ok.length} nilai valid ke tabel</button><button class="btn-s" onclick="S.ni=null;$('nlImp').innerHTML=''">Batal</button></div><p class="muted" style="margin:8px 0 0">Nilai baru masuk ke tabel sebagai draf. Periksa, lalu klik “Simpan & Hitung CPL”.</p></div>`;
}
function nlApply() {
  const n = S.ni; if (!n) return; if (n.key !== S.nk) { S.ni = null; $('nlImp').innerHTML = ''; return toast('Kelas berubah; unggah ulang berkas.', 'e'); }
  n.ok.forEach(x => { S.ed[x.k] = x.v; }); S.dirty = true; draft(); S.ni = null; $('nlImp').innerHTML = ''; tblNilai(); toast(n.ok.length + ' nilai diterapkan ke tabel (belum disimpan).', 'o');
}

/* ── Hapus: konfirmasi dua langkah (confirm() diblokir di iframe) ── */
function delArm(b, fn) {
  const a = [].slice.call(arguments, 2);
  if (b.dataset.arm) { delete b.dataset.arm; b.style.background = ''; return window[fn].apply(null, a); }
  const h = b.innerHTML; b.dataset.arm = '1'; b.style.background = 'var(--erb)'; b.innerHTML = '<i class="bi bi-exclamation-triangle"></i> Yakin hapus?';
  setTimeout(() => { if (b.isConnected && b.dataset.arm) { delete b.dataset.arm; b.style.background = ''; b.innerHTML = h; } }, 4000);
}
const dClr = () => { S.an = null; S.nc = {}; S.cc = {}; S.pt = null; };
async function keDel(j, k) { try { const r = await call('hapusKurikulum', j, k); toast(r.message, 'o'); S.ke = null; await refresh(); dClr(); R.kur(); } catch (e) { toast(e.message, 'e'); } }
async function delMhs(n) { try { const r = await call('hapusMahasiswa', n); toast(r.message, 'o'); await refresh(); S.ak = (await call('getAkun')).data; dClr(); drawMhs(); } catch (e) { toast(e.message, 'e'); } }
async function delDsn(em) { try { const r = await call('hapusDosen', em); toast(r.message, 'o'); await refresh(); S.ak = (await call('getAkun')).data; drawDsn(); } catch (e) { toast(e.message, 'e'); } }
async function delPer(id) { try { const r = await call('hapusPeriode', id); toast(r.message, 'o'); await refresh(); perChip(); dClr(); rPer(); } catch (e) { toast(e.message, 'e'); } }
async function delRtl(id) { try { const r = await call('hapusRTL', id); toast(r.message, 'o'); await rtlReload(); } catch (e) { toast(e.message, 'e'); } }
async function delUs(id) { try { const r = await call('hapusUsulanKomp', id); toast(r.message, 'o'); S.uk = null; if (!kpDirty()) kpLoad(S.kp.mk); else kpPend(); } catch (e) { toast(e.message, 'e'); } }
async function delCat(id, nim) { try { const r = await call('hapusCatatan', id); toast(r.message, 'o'); S.pt = null; catOpen(nim); } catch (e) { toast(e.message, 'e'); } }
async function delBk(id) { try { const r = await call('hapusCadangan', id); toast(r.message, 'o'); bkList(); } catch (e) { toast(e.message, 'e'); } }

/* ── Keandalan klien: retry baca, pesan ramah, penangkap galat ── */
let galatN = 0;
function lapor(msg, src) { toast('Terjadi kendala tak terduga. Muat ulang halaman jika tampilan tidak normal.', 'e'); if (S.tok && galatN++ < 3) api('catatGalat', S.tok, String(msg), src).catch(() => {}); }
window.addEventListener('error', e => lapor(e.message, 'error'));
window.addEventListener('unhandledrejection', e => { const r = e.reason; if (r && (r.biz || r.t)) return; lapor(r && r.message || r, 'promise'); });
function setHealth() {
  $('v-set').insertAdjacentHTML('beforeend', '<div class="cardx" style="margin-top:20px"><h4>Kesehatan sistem & pemeliharaan</h4><p class="muted">Diagnosa memeriksa konsistensi data. Pemicu otomatis membuat cadangan tiap Minggu 02.00 dan menghitung ulang capaian tiap hari 03.00.</p><div class="tools" style="margin:0 0 12px"><button class="btn-p" style="margin:0" onclick="diag()"><i class="bi bi-heart-pulse"></i> Jalankan diagnosa</button><button class="btn-s" onclick="pemicu()"><i class="bi bi-clock"></i> Pasang pemicu otomatis</button></div><div id="dgR"></div></div>');
}
async function diag() {
  $('dgR').innerHTML = '<div class="skel"></div>';
  try { const r = await call('diagnosa'); $('dgR').innerHTML = `<div class="tw"><table><tbody>${r.data.map(x => `<tr><td>${x.ok ? bd2('tercapai', 'OK') : bd2('belum', 'Perlu tindakan')}</td><td>${esc(x.n)}</td><td class="muted">${esc(x.d)}</td></tr>`).join('')}</tbody></table></div>`; } catch (e) { $('dgR').innerHTML = ''; toast(e.message, 'e'); }
}
async function pemicu() { try { const r = await call('pasangPemicuWeb'); toast(r.message, 'o'); } catch (e) { toast(e.message, 'e'); } }

/* ── Input nilai: navigasi papan ketik, tempel dari Excel, isi massal ── */
document.addEventListener('keydown', e => {
  const el = e.target; if (!el.matches || !el.matches('#nlBox input[data-k]')) return;
  const up = e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey), dn = e.key === 'ArrowDown' || (e.key === 'Enter' && !e.shiftKey); if (!up && !dn) return;
  e.preventDefault(); const td = el.closest('td'), i = [...td.parentNode.children].indexOf(td), tr = up ? td.parentNode.previousElementSibling : td.parentNode.nextElementSibling, nx = tr && tr.children[i] && tr.children[i].querySelector('input');
  if (nx) { nx.focus(); nx.select(); }
});
document.addEventListener('paste', e => {
  const el = e.target; if (!el.matches || !el.matches('#nlBox input[data-k]')) return;
  const tx = (e.clipboardData || window.clipboardData).getData('text'); if (!/[\t\n]/.test(tx.trim())) return;
  e.preventDefault(); const td = el.closest('td'), c0 = [...td.parentNode.children].indexOf(td); let tr = td.parentNode, n = 0;
  tx.replace(/\r/g, '').replace(/\n+$/, '').split('\n').forEach(line => { if (!tr) return; line.split('\t').forEach((v, j) => { const x = tr.children[c0 + j] && tr.children[c0 + j].querySelector('input'); if (x) { x.value = v.trim().replace(',', '.'); cell(x); n++; } }); tr = tr.nextElementSibling; });
  toast(n + ' sel ditempel dari Excel (belum disimpan).');
});
function nlZero() {
  if (!S.nl) return toast('Pilih mata kuliah dan kelas terlebih dahulu.', 'e'); let n = 0;
  S.nl.mhs.forEach(m => S.nl.kom.forEach(k => { const key = m.nim + '|' + k.id; if (S.ed[key] === undefined || S.ed[key] === '') { S.ed[key] = 0; n++; } }));
  S.dirty = true; draft(); tblNilai(); toast(n + ' sel kosong diisi 0 (draf, belum disimpan).');
}
function nlRevert() { if (!S.nl) return; S.ed = Object.assign({}, S.base); S.dirty = false; LS.r('dr_' + S.nm); tblNilai(); toast('Perubahan yang belum disimpan dibatalkan.'); }

/* ── Tabel: urut kolom, ekspor CSV, kartu di ponsel (otomatis untuk semua tabel) ── */
const CSV = s => '"' + String(s).replace(/"/g, '""') + '"';
function enh() {
  document.querySelectorAll('.tw:not([data-e])').forEach(w => {
    w.dataset.e = '1'; const t = w.querySelector('table'); if (!t || !t.tHead || !t.tBodies[0]) return;
    const hs = [...t.tHead.rows[0].cells].map(h => h.textContent.trim()), inp = !!t.tBodies[0].querySelector('input,select'), pag = !!w.querySelector('.pg');
    [...t.tBodies[0].rows].forEach(r => [...r.cells].forEach((c, i) => { if (hs[i]) c.dataset.l = hs[i]; }));
    if (!inp && !pag && !t.tFoot && !/^(Mata kuliah|CPMK|CPL|Kolom)/i.test(hs[0])) w.classList.add('rc');
    if (!inp && !pag) t.classList.add('srt');
    w.insertAdjacentHTML('beforebegin', '<div class="tbar"><button class="btn-s" data-exp title="Ekspor baris yang tampil ke CSV" aria-label="Ekspor tabel ke CSV"><i class="bi bi-filetype-csv"></i> CSV</button></div>');
  });
}
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-exp]');
  if (b) {
    const t = b.parentNode.nextElementSibling.querySelector('table'), rows = [...t.rows].map(r => [...r.cells].map(c => { const i = c.querySelector('input,select'); return CSV(i ? i.value : c.innerText.replace(/\s+/g, ' ').trim()); }).join(','));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.join('\n')], { type: 'text/csv;charset=utf-8' })); a.download = 'tabel_' + new Date().toISOString().slice(0, 10) + '.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); return;
  }
  const th = e.target.closest && e.target.closest('table.srt thead th');
  if (th) {
    const t = th.closest('table'), i = [...th.parentNode.children].indexOf(th), asc = th.dataset.d !== 'a', rows = [...t.tBodies[0].rows];
    const v = r => { const x = r.cells[i] ? r.cells[i].innerText.trim() : '', n = parseFloat(x.replace(',', '.')); return isNaN(n) ? x.toLowerCase() : n; };
    rows.sort((a, b) => { const x = v(a), y = v(b); return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'id')) * (asc ? 1 : -1); }); rows.forEach(r => t.tBodies[0].appendChild(r));
    [...th.parentNode.children].forEach(h => { delete h.dataset.d; h.removeAttribute('aria-sort'); }); th.dataset.d = asc ? 'a' : 'd'; th.setAttribute('aria-sort', asc ? 'ascending' : 'descending');
  }
});
new MutationObserver(deb(enh, 150)).observe($('app'), { childList: true, subtree: true });

/* ── Dashboard tren per periode ── */
function trendPts() {
  const d = S.d, g = {}; (d.riwayat || []).filter(x => String(x.angkatan) === 'ALL').forEach(x => (g[x.id_periode] = g[x.id_periode] || []).push(+x.rata_rata));
  return Object.keys(g).sort().map(k => { const p = d.periode.find(x => x.id === k) || {}; return { l: p.semester ? p.semester + ' ' + p.tahun_ajaran : k, v: Math.round(g[k].reduce((a, b) => a + b, 0) / g[k].length * 10) / 10 }; });
}
function trendCard() { const p = trendPts(); return p.length ? `<div class="cardx" style="margin-bottom:20px"><h4>Tren capaian rata-rata CPL per periode</h4><div class="chart" style="height:240px"><canvas id="cTr" role="img" aria-label="Tren capaian per periode"></canvas></div>${p.length < 2 ? '<p class="muted" style="margin:6px 0 0">Tren terbentuk seiring bertambahnya periode yang memiliki nilai.</p>' : ''}</div>` : ''; }
function drawTrend() {
  const p = trendPts(), amb = +S.d.prodi.ambang_cpl; if (!p.length) return;
  chart('cTr', { type: 'line', data: { labels: p.map(x => x.l), datasets: [{ label: 'Rata-rata CPL', data: p.map(x => x.v), borderColor: '#3B6DF6', backgroundColor: 'rgba(59,109,246,.12)', fill: true, tension: .3, pointRadius: 4 }, { label: 'Ambang', data: p.map(() => amb), borderColor: '#E5484D', borderDash: [6, 4], pointRadius: 0 }] }, options: { responsive: true, maintainAspectRatio: false, scales: { y: { min: 0, max: 100 } } } });
}

/* ── Pencarian global (Ctrl/⌘ + K) ── */
function gsInit() { if ($('gsB')) return; $('perChip').insertAdjacentHTML('beforebegin', '<button id="gsB" class="ico" onclick="gsOpen()" aria-label="Cari (Ctrl+K)" title="Cari (Ctrl+K)"><i class="bi bi-search"></i></button>'); }
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'k' && S.d && !$('app').hidden) { e.preventDefault(); gsOpen(); } });
function gsClose() { const p = $('gsP'); if (p) p.remove(); }
function gsOpen() {
  if ($('gsP')) return gsClose();
  document.body.insertAdjacentHTML('beforeend', `<div id="gsP" style="position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:90;display:flex;justify-content:center;align-items:flex-start;padding:12vh 16px 16px" onclick="if(event.target.id==='gsP')gsClose()"><div class="cardx" style="width:min(560px,100%);padding:12px;box-shadow:0 20px 25px -5px rgba(15,23,42,.25)" role="dialog" aria-label="Pencarian global"><input id="gsQ" placeholder="Cari halaman, CPL, mata kuliah, dosen, mahasiswa…" aria-label="Cari" oninput="gsF(this.value)" onkeydown="gsKey(event)" autocomplete="off"><div id="gsR" role="listbox" style="max-height:50vh;overflow:auto;margin-top:8px"></div></div></div>`);
  $('gsQ').focus(); gsF('');
}
function gsItems() {
  const d = S.d, u = d.user, it = [], m0 = MENU[u.peran].concat([['pw', 'Ganti Kata Sandi', 'bi-key']]), home = u.peran === 'admin' ? 'kur' : u.peran === 'dosen' ? 'dash' : 'cap';
  m0.forEach(m => it.push({ t: m[1], s: 'Halaman', ic: m[2], a: () => go(m[0]) }));
  d.cpl.forEach(c => it.push({ t: c.kode_cpl + ' — ' + c.nama, s: 'CPL', ic: 'bi-bullseye', a: () => go(home) }));
  d.mk.forEach(m => it.push({ t: m.kode_mk + ' — ' + m.nama, s: 'Mata kuliah', ic: 'bi-book', a: () => { if (u.peran === 'dosen') S.cm = { mk: m.kode_mk, kl: '', pg: 0, q: '' }; go(u.peran === 'dosen' ? 'mk' : home); } }));
  if (u.peran === 'admin') { (d.dosen || []).forEach(x => it.push({ t: x.nama, s: 'Dosen', ic: 'bi-person-workspace', a: () => go('dsn') })); (d.mhs || []).forEach(m => it.push({ t: m.nim + ' — ' + m.nama, s: 'Mahasiswa', ic: 'bi-mortarboard', a: () => { S.mq = m.nim; S.mg = 0; S.mf = 'ALL'; go('mhs'); } })); }
  return it;
}
function gsF(q) {
  q = q.trim().toLowerCase(); const l = gsItems().filter(x => !q || x.t.toLowerCase().includes(q)).slice(0, 30); S.gs = l; S.gi = 0;
  $('gsR').innerHTML = l.map((x, i) => `<div class="nv ${i === 0 ? 'on' : ''}" role="option" onclick="gsGo(${i})" style="height:auto;min-height:40px;padding:8px 12px;cursor:pointer"><i class="bi ${x.ic}"></i><span style="flex:1;white-space:normal">${esc(x.t)}</span><small class="muted">${x.s}</small></div>`).join('') || '<p class="muted" style="padding:8px">Tidak ditemukan.</p>';
}
function gsKey(e) {
  const n = (S.gs || []).length; if (e.key === 'Escape') return gsClose(); if (!n) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); S.gi = (S.gi + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; document.querySelectorAll('#gsR .nv').forEach((r, i) => { r.classList.toggle('on', i === S.gi); if (i === S.gi) r.scrollIntoView({ block: 'nearest' }); }); } else if (e.key === 'Enter') gsGo(S.gi);
}
function gsGo(i) { const x = (S.gs || [])[i]; gsClose(); if (x) x.a(); }

/* ── Halaman masuk: tampil/sembunyi sandi + peringatan Caps Lock ── */
function pwTog(b) { const p = $('pw'), s = p.type === 'password'; p.type = s ? 'text' : 'password'; b.textContent = s ? 'Sembunyikan' : 'Tampilkan'; b.setAttribute('aria-label', s ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'); }
$('pw').addEventListener('keyup', e => { $('capsW').hidden = !(e.getModifierState && e.getModifierState('CapsLock')); });

/* ── Zona berbahaya: reset data ── */
const RST_ = { transaksi: 'Menghapus nilai, capaian, riwayat tren, tindak lanjut, usulan komponen, dan catatan PA. Kurikulum, mahasiswa, dosen, dan akun tetap.', akademik: 'Semua di atas, ditambah mahasiswa, pengampu, peserta kelas, penetapan PA, serta seluruh akun dosen dan mahasiswa. Kurikulum tetap.', semua: 'Semua di atas, ditambah CPL, mata kuliah, CPMK, pemetaan, komponen, dan profil lulusan. Tersisa: akun admin, identitas prodi, periode, log audit, dan riwayat dokumen.' };
function setLuar() { // alamat resmi aplikasi + migrasi data dari spreadsheet lama
  const st = S.st || {}, kini = location.origin + location.pathname;
  $('v-set').insertAdjacentHTML('beforeend', `<div class="cardx" style="margin-top:20px"><h4><i class="bi bi-link-45deg"></i> Alamat aplikasi</h4>
  <p class="muted" style="margin:6px 0 10px">Dipakai untuk QR verifikasi di PDF dan untuk mengarahkan link Apps Script lama ke aplikasi ini.</p>
  <p style="margin:0 0 8px">Tersimpan: <b>${esc(st.frontend || 'belum diatur')}</b></p>
  <div class="tools" style="margin:0"><input id="feU" value="${esc(st.frontend || kini)}" aria-label="Alamat aplikasi" style="flex:1;min-width:220px"><button id="feB" class="btn-p" style="margin:0" onclick="feSave()">Simpan alamat</button></div></div>
  <div class="cardx" style="margin-top:20px"><h4><i class="bi bi-database-up"></i> Migrasi data dari spreadsheet lama</h4>
  <p class="muted" style="margin:6px 0 10px">Spreadsheet lama hanya dibaca. Data yang sudah ada di aplikasi ini tidak ditimpa (kecuali nilai yang lebih baru). Aman diulang kapan saja untuk menyalin data yang masuk belakangan. Spreadsheet harus milik akun Google yang sama dengan pemilik aplikasi.</p>
  <div class="tools" style="margin:0"><input id="mgU" placeholder="URL atau ID spreadsheet lama" aria-label="URL atau ID spreadsheet lama" style="flex:1;min-width:220px"><button id="mgP" class="btn-s" onclick="mgPindai()">Pindai (tanpa menulis)</button><button id="mgJ" class="btn-p" style="margin:0" onclick="mgJalan()" disabled>Impor</button></div><div id="mgR"></div></div>`);
}
async function feSave() { const b = $('feB'); b.disabled = true; try { const r = await call('simpanFrontendUrl', $('feU').value.trim()); toast(r.message, 'o'); S.st.frontend = r.data.url; rSet(); } catch (e) { toast(e.message, 'e'); } finally { b.disabled = false; } }
function mgTabel(L, judul) {
  return `<h4 style="margin:14px 0 8px">${esc(judul)}</h4><div class="tw"><table><thead><tr><th>Tabel</th><th>Di sumber</th><th>Ditambah</th><th>Diperbarui</th><th>Dilewati</th></tr></thead><tbody>${L.map(x => `<tr><td>${esc(x.tabel)}</td><td>${x.ada === false ? '<span class="muted">tidak ada</span>' : (x.sumber == null ? '–' : x.sumber)}</td><td>${x.tambah}</td><td>${x.ubah}</td><td>${x.lewat}</td></tr>`).join('')}</tbody></table></div>`;
}
async function mgPindai() {
  const b = $('mgP'); b.disabled = true; $('mgR').innerHTML = '<div class="skel"></div>';
  try { const r = await call('migrasiPindai', $('mgU').value.trim()); S.mg = { src: $('mgU').value.trim(), L: r.data.tabel };
    const n = r.data.tabel.reduce((s, x) => s + x.tambah + x.ubah, 0);
    $('mgR').innerHTML = mgTabel(r.data.tabel, 'Hasil pindai: ' + r.data.nama + ' (' + n + ' baris akan disalin)'); $('mgJ').disabled = !n; }
  catch (e) { $('mgR').innerHTML = ''; toast(e.message, 'e'); } finally { b.disabled = false; }
}
async function mgJalan() {
  const m = S.mg; if (!m) return; const L = m.L.filter(x => x.tambah + x.ubah > 0), b = $('mgJ'), out = []; b.disabled = true;
  try {
    for (let i = 0; i < L.length; i++) { b.textContent = 'Mengimpor ' + (i + 1) + '/' + L.length + '…'; const r = await call('migrasiJalankan', m.src, L[i].tabel); out.push(r.data); $('mgR').innerHTML = mgTabel(out, 'Hasil impor'); }
    await call('hitungUlang'); await refresh(); dClr(); toast('Migrasi selesai; capaian dihitung ulang.', 'o');
  } catch (e) { toast(e.message, 'e'); } finally { b.textContent = 'Impor'; S.mg = null; }
}
function setDanger() {
  $('v-set').insertAdjacentHTML('beforeend', `<div class="cardx" style="margin-top:20px;border-color:var(--erl);background:var(--erb)"><h4 style="color:var(--er)"><i class="bi bi-exclamation-triangle"></i> Zona berbahaya: reset data</h4><p>Salinan cadangan dibuat otomatis sebelum reset dan tindakan ini dicatat di log audit. Log audit dan riwayat dokumen tidak pernah dihapus.</p>
  <label for="rsC">Cakupan reset</label><select id="rsC" onchange="rstHint()"><option value="transaksi">Hanya data transaksi (nilai, capaian, tindak lanjut)</option><option value="akademik">Data akademik + akun dosen & mahasiswa</option><option value="semua">Semua data, termasuk kurikulum</option></select><p id="rsD" class="muted"></p>
  <label for="rsF">Ketik frasa konfirmasi</label><input id="rsF" autocomplete="off"><label for="rsP">Kata sandi Anda</label><input id="rsP" type="password" autocomplete="current-password">
  <button class="btn-p" style="background:var(--er)" onclick="rstGo()"><i class="bi bi-trash"></i> Reset data</button></div>`);
  rstHint();
}
function rstHint() { const c = $('rsC').value; $('rsD').textContent = RST_[c]; $('rsF').placeholder = 'RESET ' + c.toUpperCase(); }
async function rstGo() {
  try {
    const r = await call('resetData', $('rsC').value, $('rsF').value, $('rsP').value); toast(r.message, 'o'); $('rsF').value = ''; $('rsP').value = '';
    await refresh(); dClr(); S.ak = null; S.uk = null; S.rtl = null; S.pl = null; S.kp = null; S.cm = null; S.cc = {}; S.lg = null; rSet();
  } catch (e) { toast(e.message, 'e'); }
}

/* ── Ganti kata sandi ── */
function rPw() {
  $('v-pw').innerHTML = `<div class="ph"><div><h2>Ganti Kata Sandi</h2><p>${S.must ? 'Anda wajib mengganti kata sandi awal sebelum melanjutkan.' : 'Gunakan minimal 8 karakter.'}</p></div></div>
  <form class="cardx" style="max-width:440px;display:flex;flex-direction:column;gap:8px" onsubmit="savePw(event)">
    <label for="p0">Kata sandi lama</label><input id="p0" type="password" required autocomplete="current-password">
    <label for="p1">Kata sandi baru</label><input id="p1" type="password" minlength="8" required autocomplete="new-password">
    <label for="p2">Ulangi kata sandi baru</label><input id="p2" type="password" minlength="8" required autocomplete="new-password">
    <button class="btn-p" type="submit">Simpan Kata Sandi</button></form>
  <form class="cardx" style="max-width:440px;display:flex;flex-direction:column;gap:8px;margin-top:14px" onsubmit="saveNama(event)">
    <h3 style="margin:0">Nama Tampilan</h3><p class="muted" style="margin:0">Nama yang muncul di aplikasi dan pada laporan yang Anda terbitkan.</p>
    <label for="pn">Nama lengkap</label><input id="pn" value="${esc(S.d.user.nama || '')}" minlength="2" maxlength="80" required autocomplete="name">
    <button class="btn-s" type="submit">Simpan Nama</button></form>`;
}
async function saveNama(ev) {
  ev.preventDefault();
  try { const r = await call('ubahNama', $('pn').value); if (r.data && r.data.token) { S.tok = r.data.token; if (LS.g('tok')) LS.s('tok', S.tok); bootSimpan(); } S.d.user.nama = $('pn').value.trim(); $('whoN').textContent = S.d.user.nama; $('av').textContent = S.d.user.nama.trim()[0]; toast(r.message, 'o'); }
  catch (e) { toast(e.message, 'e'); }
}
async function savePw(ev) {
  ev.preventDefault(); if ($('p1').value !== $('p2').value) return toast('Konfirmasi kata sandi tidak sama.', 'e');
  try { const r = await call('gantiSandi', $('p0').value, $('p1').value); S.must = false; toast(r.message, 'o'); go(MENU[S.d.user.peran][0][0]); }
  catch (e) { toast(e.message, 'e'); }
}
