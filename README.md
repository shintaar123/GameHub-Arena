# GameHub Arena (Wonder Arena)

Game arena multiplayer berbasis **gRPC**. Pemain mendaftar, membuat atau bergabung ke lobby, lalu bertanding dengan papan skor yang diperbarui secara real-time. Ada mode penonton, chat di dalam game, dan panel admin.

Tugas mata kuliah Integrasi Sistem, Departemen Teknologi Informasi, FTEIC ITS.

## Arsitektur

```
Browser (web/public)  ⇄  Socket.IO  ⇄  web/server.js  ⇄  gRPC  ⇄  server/ (port 50051)
Klien terminal (client/*.js)  ───────────────────────────  gRPC  ⇄
```

Semua komunikasi antar-layanan didefinisikan di `proto/gamehub.proto`, dengan empat layanan:

| Layanan | Isi | Pola gRPC yang dipakai |
| --- | --- | --- |
| AuthService | daftar, login, profil, leaderboard, avatar | unary |
| LobbyService | buat, gabung, daftar, pantau lobby | unary dan server streaming |
| GameService | mulai game, papan skor, chat, log, power-up, skill, reconnect, menonton | unary, server streaming, client streaming, bidirectional streaming |
| AdminService | statistik server, pantau semua game, kick pemain | unary dan server streaming |

## Menjalankan

```bash
npm install
node server/index.js     # server gRPC di port 50051
node web/server.js       # web di http://localhost:3000
```

Klien terminal untuk uji coba ada di folder `client/` (bot, penonton, papan skor, chat, admin).

## Catatan

- Data pemain disimpan di memori server dan hilang saat server dimatikan.
- Password disimpan tanpa hash dan token admin (`gamehub-admin-2024`) ditulis langsung di kode. Keduanya sengaja dibuat sederhana untuk keperluan demo tugas, bukan untuk dipakai di produksi.

## Tim

- Shinta Alya Ramadani
- (tambahkan nama anggota kelompok lain)
