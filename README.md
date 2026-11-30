# OBE CPL Tracker — Frontend (GitHub Pages)

Frontend statis yang memanggil backend Google Apps Script (REST API JSON).

```
index.html
css/style.css
js/config.js   ← satu-satunya pengaturan: GAS_URL (URL Web App berakhiran /exec)
js/app.js
```

1. Isi `GAS_URL` di `js/config.js` dengan URL Web App dari Apps Script (Deploy → Manage deployments).
2. Unggah folder ini ke repository GitHub lewat terminal (`git add . && git commit -m "..." && git push`), bukan lewat "Upload files" di web.
3. Aktifkan GitHub Pages: Settings → Pages → Deploy from a branch → `main` / `(root)`.

Jangan menaruh token, sandi, atau kunci API di berkas mana pun di folder ini; semuanya publik.
