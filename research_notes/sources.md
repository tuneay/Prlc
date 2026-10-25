# Yeni kaynaklar: araştırma ve seçim

Amaç: Product Hunt, Show HN ve YC dışında, kendi alan adı olan çok sayıda gerçek girişime ulaşmak.
Kontrol tarihi: 25 Ekim 2026. Her kaynak için robots.txt, kullanım şartları, bot koruması ve
ürün sayfasının ürünün kendi sitesine link verip vermediği elle kontrol edildi.

Kural: bot korumasının (Cloudflare challenge vb.) ya da girişin arkasındaki kaynaklar atlandı;
aşmaya çalışılmadı. Şartları otomatik erişimi ya da ticari kullanımı açıkça yasaklayanlar
kurulmadı, karar kullanıcıya bırakıldı.

## Özet tablo

"Gerçek alan adı" = kaydın, `skipReason()` kurallarına göre (GitHub, *.vercel.app, sosyal medya vb. değil)
kendi sitesi olan bir ürüne bağlanma oranı. Kurulanlarda ölçülen değer, diğerlerinde örnekten tahmin.

| Kaynak | Erişim yolu | Aylık | Toplam | Gerçek alan adı | Şartlar / robots | Karar |
|---|---|---|---|---|---|---|
| **HN "Who is hiring?"** | HN Algolia API (`author_whoishiring` + `/items/{id}`); resmi HN API'si de var | ~210 siteli ilan, ~65 yeni şirket | 184 aylık başlık (2011–), 93.381 ilan, 19.655 şirket | ilanların %81'inde şirketin kendi sitesi bulundu; bulunanların %100'ü gerçek alan adı | API herkese açık, PrLc zaten kullanıyor | **Kuruldu** (`hnhiring`) |
| **TinyLaunch** | Haftalık arşiv sayfaları (`/launch-archive/YYYY/MM/DD`), sayfa içi veri; sitemap'te listeli | ~1.100 | 16.121 lansman (sitemap'teki diğer ~3.500 sayfa ileri tarihli planlı lansman) | %97,9 | robots `/launch-archive` ve `/launch` serbest, `/api` yasak. Şartlarda kazıma/otomasyon yasağı yok | **Kuruldu** (`tinylaunch`) |
| **Fazier** | `/launches/sitemap.xml` + lansman sayfası ("Visit" linki, `launch_date`) | ~310 | 8.741 | %97,0 | robots `/launches/` serbest (`/launch/` yasak). Şartlar: "kullanıcı verisini izinsiz toplama" yasak → yapıcı adı alınmıyor, sadece ürün bilgisi | **Kuruldu** (`fazier`) |
| **DevHunt** | `/sitemaps/tools.xml` + araç sayfası (JSON-LD `sameAs`, `launch_date`) | ~210 | 6.494 | %96,0 (elenenler çoğunlukla GitHub reposu ve ücretsiz alt alan adı) | robots `/tool/` serbest, `/api/` yasak. Şartlar sayfası yok; proje açık kaynak (MIT) | **Kuruldu** (`devhunt`) |
| **Antler portföyü** | `/portfolio?0b933bfd_page=N` (22 sayfa, kartlarda site linki) | ~30 | 1.092 şirket (sitede "1.800+" yazıyor, listede bu kadar) | %99,8 | robots `/portfolio` serbest, `/portfolio/company/` yasak, `Crawl-delay: 10` uygulanıyor. Kullanım şartları sayfası yok | **Kuruldu** (`antler`) |
| Launch HN | HN Algolia (`tags=launch_hn`) | ~15 | ~1.200 | yüksek | API serbest | Atlandı: neredeyse hepsi YC şirketi, `yc` kaynağında zaten var. İstenirse tek sorguyla eklenir |
| Show HN (daha eski) | Mevcut toplayıcı, `--days` | — | 2008'den bu yana ~150 bin gönderi | ~%55 | API serbest | Kod gerekmiyor: `collect --only showhn --days 3650` |
| BetaList | Atom feed (`feeds.feedburner.com/BetaList`, ~25 kayıt) + `/startups/{slug}/visit` yönlendirmesi; geçmiş için `/?page=N` | ~600 | ~190 bin kimlik, sayfalarda on binlerce | yüksek | robots boş (serbest). Şartlar: "yalnızca kişisel, ticari olmayan geçici görüntüleme; materyalleri kopyalama, ticari kullanma, yansıtma" | **Kullanıcı kararı**: şartlar ticari kullanımı kısıtlıyor |
| Microlaunch | `server-sitemap.xml` (18.700 ürün) + ürün sayfası | ~500? | ~18.700 | yüksek | robots serbest. Şartlar BetaList ile aynı kalıp: kişisel, ticari olmayan görüntüleme | **Kullanıcı kararı**: şartlar ticari kullanımı kısıtlıyor |
| Firsto | sitemap (`/projects/`, ~6.300) | ? | ~6.300 | ? | robots `/api` yasak. Şartlarda kazıma yasağı yok | Sıradaki aday (kurulmadı) |
| Dang.ai | sitemap (`/tool/`, ~7.600 yapay zekâ aracı) | ? | ~7.600 | ? | robots `/api` yasak; şartlarda kazıma yasağı bulunmadı | Sıradaki aday (kurulmadı) |
| LaunchIgniter | sitemap (`/product/`, ~2.800; haftalık sayfalar) | ? | ~2.800 | ? | Şartlarda kazıma yasağı yok | Sıradaki aday (küçük) |
| OpenHunts | sitemap (`/projects/`, ~3.800) | ? | ~3.800 | ? | Şartlar sayfası yok | Sıradaki aday (küçük) |
| Startup Fame | sitemap (`/s/`, ~2.400) | ? | ~2.400 | ? | Şartlarda kazıma yasağı yok | Sıradaki aday (küçük) |
| Uneed | sitemap (`/tool/`, 11.300) + sayfa içi JSON-LD | ~600–850 | ~11.300 | yüksek | robots serbest, ama şartlar "sistemin her türlü otomatik kullanımını" yasaklıyor | Atlandı: şartlar otomatik kullanımı yasaklıyor |
| Peerlist Launchpad | — | — | — | — | Cloudflare challenge (403) | Atlandı: bot koruması |
| Indie Hackers ürünleri | — | — | — | — | Cloudflare challenge (403) | Atlandı: bot koruması |
| Launching Next | — | — | — | — | "One moment, please..." bot kontrol sayfası (robots.txt bile) | Atlandı: bot koruması |
| There's An AI For That | — | — | — | — | Cloudflare challenge (403) | Atlandı: bot koruması |
| Toolify, AlternativeTo | — | — | — | — | Cloudflare challenge (403) | Atlandı: bot koruması |
| Futurepedia | `sitemap_tools.xml` (~1.300) | az | ~1.300 | yüksek | Şartlar (HubSpot): içeriği ticari kullanma yasağı; çoğu tanınmış AI aracı | Atlandı: az ve ticari kullanım yasağı |
| SaaSHub | sitemap (14 × 50 bin URL; ürün sayfası doğrudan siteye link veriyor), ücretli API | — | yüz binlerce (çoğu yerleşik yazılım) | yüksek | Şartlarda kazıma yasağı yok; alternatif listeleri CC BY-SA 4.0 | Atlandı (şimdilik): çoğu yeni girişim değil, büyük/eski yazılımlar; istenirse `/latest` ve `/startups` bölümleri değerlendirilebilir |
| Startup Stash | Yoast sitemap | az | birkaç bin | yüksek | Şartlar BetaList kalıbı (ticari olmayan); seçilmiş tanınmış araçlar | Atlandı |
| Techstars | Portföy sayfası istemci tarafında Typesense ile yükleniyor | — | ~4.000+ | yüksek | Şartlar bot, spider, kazıma ve "data mine"ı açıkça yasaklıyor | Atlandı: şartlar yasaklıyor |
| 500 Global | `/portfolio` istemci tarafında yükleniyor, HTML'de liste yok | — | ~2.800 | — | Herkese açık liste yok, sadece iç API | Atlandı |
| Entrepreneur First | `company-sitemap.xml` (523 şirket sayfası), WP REST API kapalı (401) | ~5 | ~520 | yüksek | robots serbest, `Crawl-delay: 10` | Sonraya: az, sayfa başına 10 sn (~1,5 saat) |
| Pioneer | — | 0 | ~150 | — | 2024'te yatırımı bıraktı, liste yok | Atlandı |
| Crunchbase, Wellfound | — | — | — | — | Şartlar kazımayı yasaklıyor; API ücretli / bot koruması | Atlandı |
| Reddit (r/SideProject, r/SaaS) | Resmi Data API (OAuth uygulama kaydı gerekli) | yüzlerce gönderi | — | düşük–orta (çoğu metin gönderisi) | Data API şartları ticari kullanım için ayrı anlaşma istiyor | **Seçenek**: kimlik bilgisi ve ticari kullanım onayı gerekiyor, kurulmadı |

## Neden bu beşi

1. **HN "Who is hiring?"**: Tek API, 187 başlık, her üst seviye yorum genelde bir şirket ve sitesi.
   Yeni kurulmuş değil ama gerçek, ekip kuran girişimler; ilanı yazan kişi (`author`) çoğu zaman kurucu
   veya işe alımdan sorumlu kişi. En çok tekil alan adını getiren kaynak.
2. **TinyLaunch**: Haftalık arşiv sayfası o haftanın tüm lansmanlarını adı, sloganı, sitesi, tarihi ve
   yapıcısıyla birlikte veriyor. Tüm geçmiş ~140 istekle iniyor.
3. **Fazier**: Son iki yılın indie lansmanları, her sayfada ürünün kendi linki ve lansman tarihi.
4. **DevHunt**: Geliştirici araçları; sayfada yapılandırılmış veri (JSON-LD) ve lansman tarihi var.
5. **Antler**: Yatırım almış erken aşama girişimler, 23 sayfada bitiyor, neredeyse hepsinin kendi sitesi var.

## Nasıl okunuyor (kurulanlar)

- **hnhiring** (`src/collectors/hnhiring.ts`): `whoishiring` hesabının "Who is hiring?" başlıkları
  bulunur, her başlığın yorum ağacı `/api/v1/items/{id}` ile tek istekte alınır. Her üst seviye yorum bir
  şirketin ilanıdır. Site olarak önce ilk alandaki adla eşleşen alan adı alınır ("Acme | Engineer" →
  acme.com), yoksa yazının başında adı geçen alan adı (eski ilanlar şehirle başlıyor: "Houston, TX - ...
  Pariveda Solutions is hiring"), o da yoksa başlık satırında tek başına duran link. İş ilanı siteleri
  (Lever, Greenhouse, Ashby…), e-posta sağlayıcıları, haber siteleri ve devlet/üniversite siteleri elenir;
  `jobs.acme.com` gibi alt alan adları `acme.com`'a indirgenir. Her ilan bir lansman satırıdır; ürünün
  "ilk lansman" tarihi şirketin HN'de ilk ilan verdiği ay olur. 45 günden eski, alınmış başlıklar tekrar
  indirilmez; varsayılan çalıştırma son 2 ayı okur, tüm geçmiş `--months 200` ile.
- **tinylaunch**: sitemap'teki arşiv günleri (ilk gün eski lansmanların hepsini içeriyor, sonra haftada
  bir gün). Sayfadaki `initialLaunches` verisi okunur. Alınmış günler atlanır, en yeni iki gün her
  çalıştırmada yenilenir. Tarihi gelecekte olan (planlı) lansmanlar kaydedilmez, günü gelince arşivden gelir.
- **fazier**, **devhunt**: sitemap'ten lansman/araç adresleri, sonra sadece veritabanında olmayanların
  sayfası; istekler tek tek ve en az 1 sn arayla. Çalıştırma başına `--pages` (varsayılan 200) yeni sayfa,
  kaldığı yerden devam eder. Fazier sunucusu sayfa başına 3–5 sn harcadığı için tüm geçmiş ~8 saat sürüyor.
  Fazier'de yapıcı (maker) bilgisi şartlar gereği alınmıyor.
- **antler**: portföy sayfaları sırayla, istekler arası 10 sn (robots.txt `Crawl-delay`). Antler sadece
  yatırım yılını veriyor; uydurma bir tarih yerine `launched_at` boş, yıl `raw.year`'da.

## Ölçülen sonuçlar (25 Ekim 2026)

| Kaynak | Lansman satırı | Siteli | Ürüne bağlanan | Elenen (`skip_reason`) | Ürün | Eski kaynaklarda (PH, Show HN, YC) olmayan ürün |
|---|---|---|---|---|---|---|
| HN "Who is hiring?" | 75.460 | 75.460 | 75.460 | 0 | 19.655 | 18.938 |
| TinyLaunch | 16.121 | 16.121 | 15.775 | 346 (çoğu *.vercel.app vb.) | 15.324 | 13.241 |
| Fazier | 8.741 | 8.741 | 8.482 | 259 | 8.021 | 7.172 |
| DevHunt | 6.499 | 6.499 | 6.236 | 263 (GitHub reposu, ücretsiz alt alan adı) | 5.852 | 5.104 |
| Antler | 1.092 | 1.082 | 1.080 | 2 | 1.079 | 1.044 |

Toplam: yeni kaynaklar eski kaynaklarda olmayan **42.058 ürün** ekledi; veritabanındaki ürün sayısı
82.307 oldu. Bir ürün birden fazla yeni kaynakta olabildiği için satırların toplamı daha büyük. HN ilanlarında ürünü olan şirketlerin sayısı ilan sayısından
az, çünkü aynı şirket her ay yeniden ilan veriyor.

Bilinen sınırlar:
- HN ilanlarının %19'unda şirketin kendi sitesi yok (sadece Lever/Greenhouse linki ya da hiç link); bunlar
  alınmadı. İş ilanı sitesindeki şirket adından alan adı tahmin edilmiyor.
- Birkaç eski HN ilanında ad hâlâ şehir ya da pozisyon olabilir (ilanların çoğunda doğru ad olduğundan
  ürün adı, ilanların en sık kullandığı ad olarak düzeltildi).
- Büyük şirketler de (Amazon, Netflix…) HN ilanlarıyla listeye giriyor; durum alanıyla atlanabilir.
