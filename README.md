# Invoice Generator

Aplikasi pembuat invoice single-tenant untuk usaha di Indonesia: kelola kontak, susun invoice dengan live preview, hitung PPN (termasuk DPP nilai lain 11/12), terbitkan dengan nomor berurutan, dan simpan PDF-nya. Berjalan di Cloudflare Workers.

Detail produk dan arsitektur ada di [`docs/# Invoice Generator — Blueprint Teknis & Produk.md`](docs/). Aturan kerja untuk AI agent ada di [`AGENTS.md`](AGENTS.md).

## Fitur

Sudah tersedia:

- **Kontak**: CRUD pengirim dan klien, filter, arsip (`/contacts`).
- **Draft invoice**: editor dengan line items, diskon, live preview, dan autosave (`/invoices/[id]/edit`).
- **Kalkulasi**: mesin kalkulasi pure berbasis BigInt dengan pembulatan half-up dan PPN default 12% atas DPP 11/12 (`src/lib/calc/invoice.ts`).
- **Terbitkan invoice**: penomoran otomatis, PDF dirender via Cloudflare Browser Rendering lalu disimpan di R2, halaman detail, dan void (`/invoices/[id]`).
- **Auth**: Cloudflare Access (verifikasi JWT di server).

Belum tersedia (placeholder di UI): template kustom, log aktivitas, pengaturan, pembayaran, email, dan export.

## Stack

| Bagian | Teknologi |
| --- | --- |
| Framework | Next.js 16 (App Router), React 19, TypeScript strict |
| Styling | Tailwind CSS 4, `lucide-react` |
| Form & validasi | `react-hook-form`, Zod 4 |
| Database | Cloudflare D1 + Drizzle ORM |
| Storage | Cloudflare R2 (PDF, aset) |
| PDF | Cloudflare Browser Rendering |
| Auth | Cloudflare Access |
| Deploy | Cloudflare Workers via OpenNext (`@opennextjs/cloudflare`) |
| Test | Vitest |

## Menjalankan secara lokal

Prasyarat: Node.js 24 dan npm.

1. Install dependency:

   ```bash
   npm install
   ```

2. Buat `.dev.vars` di root project berisi secret yang dibutuhkan (file ini sudah di-ignore):

   ```
   ACCESS_SERVICE_CLIENT_SECRET=<secret Access service token>
   ```

3. Terapkan migrasi ke D1 lokal (`.wrangler/state`):

   ```bash
   npx wrangler d1 migrations apply invoice-generator-db --local
   ```

4. Seed baris organisasi. ID harus sama dengan `ORG_ID` di `src/lib/config.ts`:

   ```bash
   npx wrangler d1 execute invoice-generator-db --local --command \
     "INSERT INTO organizations (id, name, created_at) VALUES ('<ORG_ID>', 'Nama Usaha', '2026-01-01T00:00:00.000Z')"
   ```

5. Jalankan dev server lalu buka <http://localhost:3000>:

   ```bash
   npm run dev
   ```

Di `next dev`, Cloudflare Access dilewati dan semua aksi tercatat atas nama `dev@localhost`. Cek koneksi D1 di `GET /api/health`.

> Binding Browser Rendering lokal tidak mendukung pembuatan PDF. Uji fitur PDF di lingkungan yang sudah di-deploy.

## Scripts

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Dev server Next.js (D1 lokal) |
| `npm run build` | Production build Next.js |
| `npm run lint` | ESLint |
| `npm test` | Unit + integration test (Vitest) |
| `npm run preview` | Build OpenNext lalu jalankan di runtime Workers lokal |
| `npm run deploy` | Build OpenNext lalu deploy ke Cloudflare |
| `npm run cf-typegen` | Generate ulang `cloudflare-env.d.ts` setelah `wrangler.jsonc` berubah |

## Struktur project

```
src/
  app/
    (dashboard)/     Halaman utama: dashboard, contacts, invoices, templates, logs, settings
    (print)/         Halaman cetak invoice yang dibuka Browser Rendering untuk PDF
    api/             Route handler: health check, PDF invoice
  features/          Modul per domain (actions, queries, components)
  lib/
    auth/            Verifikasi Cloudflare Access
    calc/            Kalkulasi invoice dan PPN (pure)
    db/              Skema Drizzle dan akses D1
    format/          Formatter IDR, tanggal, nomor invoice
    logger/          Activity log dan redaksi data sensitif
    validation/      Skema Zod
    config.ts        Konstanta aplikasi
  components/        Komponen UI reusable
migrations/          Migrasi SQL D1 (hasil drizzle-kit)
tests/integration/   Test yang memakai D1 asli via wrangler
docs/                Blueprint teknis dan produk
```

Alias `@/*` mengarah ke `src/*`.

## Database dan migrasi

- Skema didefinisikan di `src/lib/db/schema.ts`. Setelah mengubahnya, generate migrasi:

  ```bash
  npx drizzle-kit generate --name <deskripsi>
  ```

- Terapkan migrasi selalu lewat `wrangler d1 migrations apply` (`--local` atau `--remote`). Jangan paste SQL di console dashboard D1, karena tabel `d1_migrations` tidak ikut terisi dan migrasi berikutnya akan gagal.
- Uang disimpan sebagai integer rupiah, tanggal sebagai ISO 8601 UTC. Konversi ke WITA (`Asia/Makassar`) hanya di layer tampilan.

## Testing

```bash
npm test             # semua test
npx tsc --noEmit     # type check
npm run lint
```

Unit test berada di samping kodenya (`src/**/*.test.ts`). Integration test di `tests/integration/` memakai D1 in-memory dari `getPlatformProxy` milik wrangler.

## CI

GitHub Actions (`.github/workflows/ci.yml`) berjalan di setiap pull request dan push ke `master`: cek lockfile terhadap npm build Cloudflare, lint, type check, test, dan `next build`. CI tidak melakukan deploy.

## Deploy

Deploy berjalan lewat Cloudflare Workers Builds:

- Build command: `npx opennextjs-cloudflare build`
- Deploy command: `npx opennextjs-cloudflare deploy`

Binding yang dipakai (lihat `wrangler.jsonc`): `DB` (D1), `R2` (bucket file), `BROWSER` (Browser Rendering), dan variabel Cloudflare Access. Secret `ACCESS_SERVICE_CLIENT_SECRET` diset dengan `npx wrangler secret put ACCESS_SERVICE_CLIENT_SECRET`.

Sebelum push, jalankan `npx next build` lokal; error prerender tidak tertangkap oleh `tsc`.

## Catatan pengembangan di Windows

- Jika Vitest gagal dengan "Cannot find native binding", install binding rolldown untuk Windows: `npm install --no-save @rolldown/binding-win32-x64-msvc@<versi rolldown>`.
- Setiap kali `package-lock.json` berubah, pastikan lockfile tetap valid untuk build Cloudflare (Linux): `npx npm@10.9.2 ci --dry-run --ignore-scripts`. Detailnya ada di `AGENTS.md`.
