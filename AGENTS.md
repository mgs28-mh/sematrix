# AGENTS.md

Untuk agen AI apa pun yang bekerja di repo ini:

1. Baca [CLAUDE.md](CLAUDE.md): prinsip yang tidak boleh dilanggar, stack, dan perintah dev. Aturan itu berlaku untuk
   semua agen, bukan hanya Claude.
2. Baca [docs/20-status-dan-workflow.md](docs/20-status-dan-workflow.md), **mulai dari §0**: kondisi terakhir, regresi
   yang memblokir commit, urutan kerja, keputusan yang menunggu pemilik proyek, dan masalah yang diketahui.
3. Baca [docs/17-handoff-agen.md](docs/17-handoff-agen.md) §2-5: pola kerja per fitur, checklist sebelum selesai, dan jebakan.
4. **Jangan menulis ke drive C** (dot-source `scripts\dev-env.ps1` dulu) dan **jangan menyentuh git** tanpa izin pemilik
   proyek. Repo git berakar di `D:\project\sem` dan bisa berisi pekerjaan yang belum di-commit.
