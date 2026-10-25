# PrLc

Lansman yapmış girişimleri toplar, sitelerinden herkese açık iletişim bilgilerini bulur ve hepsini filtrelenebilir bir listede gösterir.

## Kaynaklar

| Kaynak | Nereden | Ne kadar |
|---|---|---|
| Product Hunt | `producthunt.com/feed` ve ~250 kategori feed'i | Her çalıştırmada son lansmanlar (ilk deneme ~2.000) |
| Product Hunt arşivi | archive.org'daki feed kayıtları | 2014'ten bugüne, varsayılan 2024 ve sonrası |
| Show HN | Hacker News Algolia API | Varsayılan son 90 gün (~11.000 gönderi) |
| YC | yc-oss şirket listesi | Aktif ve sitesi olan ~4.400 şirket |
| HN "Who is hiring?" | Hacker News Algolia API, aylık başlıkların yorumları | Varsayılan son 2 ay; tamamı (2011–) `--months 200` ile, ~67.000 ilan |
| TinyLaunch | Haftalık lansman arşivi sayfaları | Tüm geçmiş ~140 istekte, ~16.000 lansman |
| Fazier | Lansman sitemap'i, sayfa sayfa | ~8.700 lansman, çalıştırma başına `--pages` kadar yeni sayfa |
| DevHunt | Araç sitemap'i, sayfa sayfa | ~6.500 araç, çalıştırma başına `--pages` kadar yeni sayfa |
| Antler | Portföy sayfaları (robots.txt gereği istekler arası 10 sn) | ~1.100 şirket |

Hangi kaynakların neden seçildiği, hangilerinin neden atlandığı: [research_notes/sources.md](research_notes/sources.md).

Product Hunt lansmanlarının sitesi `/r/p/{id}` yönlendirmesinden okunur (robots.txt buna izin veriyor). Product Hunt hızlı isteklere birkaç dakikalık kısıtlama koyduğu için bu adım yavaş çalışır ve kaldığı yerden devam eder.

## İletişim bilgisi nasıl bulunur

- Sitenin ana sayfası ve iletişim, hakkında, künye, gizlilik gibi sayfaları taranır.
- Sadece sitenin kendi alan adındaki adresler ve `mailto:` linkleri alınır. Ekran görüntülerindeki demo adresler elenir.
- App Store uygulamalarında geliştiricinin sitesine, GitHub projelerinde sahibin herkese açık profiline, Show HN'de gönderenin HN profiline bakılır.
- Her bilginin yanında nerede bulunduğu saklanır.

## Kurulum

Docker Desktop ve Supabase CLI gerekir.

```bash
npm install
supabase start
cp .env.example .env.local
```

## Komutlar

```bash
npm run prlc -- collect                # canlı kaynakları oku, linkleri çöz, ürünleri birleştir
npm run prlc -- collect --only hnhiring --months 200   # tüm "Who is hiring?" geçmişini al
npm run prlc -- collect --only fazier,devhunt --pages 10000   # Fazier ve DevHunt geçmişini tek seferde al (saatler sürer)
npm run prlc -- backfill --from 2024   # Product Hunt arşivini içeri al
npm run prlc -- enrich --limit 1000    # taranmamış ürünlerin iletişim bilgilerini bul
npm run prlc -- worker --every 6       # collect + enrich, 6 saatte bir
npm run prlc -- stats                  # sayılar
npm run dev                            # arayüz: http://localhost:3000
```

Veritabanını görmek için Supabase Studio: http://127.0.0.1:54323

## Buluta taşıma

Veriler şu an yerel Supabase'de (Docker). Bir Supabase projesine taşımak için:

```bash
supabase link --project-ref <proje-ref>
supabase db push
```

Ardından `.env.local` içindeki `DATABASE_URL`'i projenin bağlantı adresiyle değiştir. Arayüzde giriş kontrolü yok; internete açmadan önce eklenmeli.
