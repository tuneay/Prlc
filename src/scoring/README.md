# Öncelik skoru

Her ürüne, kurucusuna ne kadar erken yazılması gerektiğini gösteren bir puan verir.

- `products.priority_score`: 0–100 arası, yüksek olana önce yazılır.
- `products.priority_reasons`: panelde olduğu gibi gösterilen en fazla 4 kısa Türkçe gerekçe, etkisi büyükten küçüğe.

```bash
npx tsx --env-file=.env.local scripts/score-products.ts                 # hepsini puanla, rapor bas
npx tsx --env-file=.env.local scripts/score-products.ts --only-changed  # worker döngüsü sonrası
```

Koddan: `scoreProducts({ limit?, onlyChanged?, dryRun?, log? })` (`src/scoring/index.ts`).

## Nasıl çalışır

1. Tek bir SQL sorgusu her ürünün sinyallerini toplar: lansmanlar, iletişim bilgileri, outreach durumu, engelli adresler.
2. `formula.ts` içindeki saf `scoreProduct()` bunları puana ve gerekçelere çevirir.
3. Sadece puanı ya da gerekçeleri değişen satırlar yazılır. Yeniden çalıştırmak güvenlidir.

80 bin ürünün tamamı yaklaşık 2 saniyede puanlanır. `onlyChanged` son çalıştırmadan beri değişen ürünleri (yeni lansman, iletişim bilgisi, outreach, engel, ürün güncellemesi) ve son 120 günde lansman yapanları alır, çünkü onların tazelik puanı her gün değişir. Son tam çalıştırma 24 saatten eskiyse kendiliğinden tam çalıştırmaya döner. Çalıştırmalar `runs` tablosuna `job = 'score'` olarak yazılır.

## Formül

```
puan = tazelik (35) + ulaşılabilirlik (30) + kurucu ve büyüklük (en fazla 15, eksiye inebilir)
     + aktivite (en fazla 20) + cezalar          → 0–100 arasına kırpılır
```

Ağırlıkların sırası hedefin kendisinden geliyor: yeni lansman yapmış (tazelik), yazılabilen (ulaşılabilirlik), küçük bir ekibin kurucusu (kurucu ve büyüklük). Aktivite bu üçü eşitken sıralamayı belirler.

### Tazelik: 35

En son lansmandan bu yana geçen gün sayısı. Sadece lansman platformları sayılır: Product Hunt, Show HN, TinyLaunch, Fazier, DevHunt.

| Lansmandan sonra | Ağırlık | Gerekçe |
|---|---|---|
| 0–6 gün | 0,85 | Son 7 günde lansman |
| 7–21 gün | 1,00 | Lansmandan 1–3 hafta sonra |
| 22–45 gün | 1,00 → 0,70 | Son 30 günde / Son 3 ayda lansman |
| 45–90 gün | 0,70 → 0,45 | Son 3 ayda lansman |
| 90–365 gün | 0,45 → 0,15 | Son 1 yılda lansman |
| 1–4 yıl | 0,15 → 0 | "2024 lansmanı" |

Neden: `reports/Kurucuların cold email yanıt psikolojisi.md`'ye göre en iyi zaman lansmandan 1–3 hafta sonrası. İlk 24–72 saat oy satıcıları ve dizin spam'iyle dolu geçiyor. Bir hafta sonra grafik düzleşiyor ve kurucu "şimdi ne olacak?" diye düşünmeye başlıyor. İlk hafta yine de yüksek tutuluyor, çünkü birkaç gün sonra zaten en iyi aralığa giriyor.

Diğer kaynaklar daha zayıf bir tarih veriyor:

- **YC:** Dizindeki tarih sadece son 18 aydaki dönemler için lansman sayılır ("Yeni YC şirketi (Fall 2026)"). Eski şirketlerde bu tarih profil düzenlendikçe değişiyor.
- **HN "Who is hiring?":** İlan bir lansman değil, şirketin hâlâ yaşadığını gösterir. Bu yüzden en fazla ağırlığın dörtte biri kadar sayılır.
- **Antler:** Sadece yatırım yılı var. O yılsa 0,30, bir önceki yılsa 0,15.
- **Lansmanı yaklaşan ürünler** (60 gün içinde, DevHunt): 0,55.

### Ulaşılabilirlik: 30

Yazılacak adres `pickEmail()` ile seçilir (`email.ts`). Bu en iyi adrestir: engelli olmayan, demo ya da bozuk olmayan. Panel ve mail kodu da aynı fonksiyonu kullanabilir.

| Durum | Puan | Gerekçe |
|---|---|---|
| Kurucunun HN/GitHub profilindeki adresi | 30 | Kurucunun kendi e-postası |
| Kendi domaininde kişiye ait adres (`jane@`, `founders@`, `ceo@`) | 30 | Kişiye özel e-posta |
| Kendi domaininde ortak kutu (`hello@`, `contact@`, `team@`, `info@`) | 26 | Kendi domaininde e-posta |
| Kendi domaininde destek (`support@`, `help@`) | 22 | Destek e-postası |
| Sitede yayınlanmış Gmail, iCloud, Proton vb. | 22 | Kişisel e-posta (Gmail vb.) |
| Başka bir şirket domaini (ana şirket, ajans) | 16 | Başka domainde e-posta |
| App Store / Chrome Web Store sayfasından okunan adres | 14 | Mağaza sayfasında e-posta |
| Sadece `legal@`, `privacy@`, `billing@`… | 9 | Sadece hukuki/fatura e-postası |
| Henüz taranmadı | 14 | İletişim henüz taranmadı |
| Site taramayı engelliyor (403/429, bot duvarı) | 10 | Site taramayı engelliyor |
| E-posta yok, X var (sitede ya da lansman sayfasında) | 9 | Sadece sosyal medya (X) |
| E-posta yok, LinkedIn var / başka sosyal hesap var | 7 / 4 | Sadece sosyal medya |
| Hiçbir şey yok | 0 | İletişim bilgisi yok |

Neden: Kişiye giden bir adres okunur; ortak kutuyu küçük bir ekipte genelde kurucu okur; destek kutusunu ise o gün sırada kim varsa. "Taranmadı" puanı bir beklenti değeri: taranan sitelerin yaklaşık 3/4'ünde adres çıkıyor. Yine de aynı tazelikteki, adresi bilinen bir ürünün altında kalıyor. Worker yeni ürünleri taradıkça bu puan gerçek değerle değişir.

Elenen adresler: `example@`, `you@yourdomain.com`, `*@yourname.clova.email` gibi demolar ve çıkarıcının profil metnine yapıştırdığı adresler (`site.comjane@site.com`).

### Kurucu ve büyüklük: en fazla 15

Kurucuya işaret eden en güçlü ipucu alınır (toplanmaz):

| İpucu | Puan | Gerekçe |
|---|---|---|
| YC, ekip ≤ 3 / ≤ 10 | 15 / 13 | Küçük ekip (YC, 4 kişi) |
| YC, son bir yılın dönemi, ekip bilinmiyor | 13 | Erken aşama (YC) |
| Antler, bu yıl ya da geçen yıl | 13 | Erken aşama (Antler) |
| Product Hunt lansmanı | 12 | Product Hunt lansmanı |
| Show HN, başlıkta "I built/made…" | 12 | Solo kurucu (Show HN) |
| Show HN | 10 | Kurucu Show HN'de paylaştı |
| HN ilanında pre-seed/seed, founding engineer | 10 | Erken aşama (seed) |
| TinyLaunch, Fazier, DevHunt | 9 | (yok, çok yaygın) |
| YC, ekip 11–30 / bilinmiyor (eski dönem) | 6 / 8 | YC şirketi |

Neden: Show HN'i ürünün yapımcısı paylaşır. TinyLaunch, Fazier ve DevHunt'a ürünü yapımcısı kendisi ekler. Rapora göre 0–10 kişilik şirketler ve kurucular cold email'e en çok yanıt veren kesim. Product Hunt bir puan önde, çünkü PrLc'nin asıl hedefi PH'de lansman yapan kurucular ve Upvera da 22 Ekim 2026'da PH'de lansman yaptı. "Biz de PH'de lansman yaptık" gerçek ve belirgin bir benzerlik cümlesi.

Büyüklük cezalarından sadece en ağırı uygulanır:

| Durum | Puan | Gerekçe |
|---|---|---|
| Bilinen büyük ya da halka açık şirket (`big-companies.ts`, alt alan adları dahil) | −60 | Büyük şirket |
| YC ekip > 100 | −25 | Büyük şirket (YC, 300 kişi) |
| HN'de ≥ 12 aylık ilan | −25 | Büyük şirket (HN'de 30 ilan) |
| HN ilanında Series B+, borsa, yüzlerce çalışan | −15 | Büyük şirket (Series B+ / halka açık) |
| HN'de 5–11 ilan | −12 | Yerleşik şirket (HN'de 8 ilan) |
| YC ekip 31–100 (Growth aşamasındaysa −12) | −8 | Orta ölçek (YC, 60 kişi) |
| HN'de 2–4 ilan | −6 | İşe alım yapıyor (HN) |
| İlk görülme 5+ yıl önce | −6 | İlk görülme 2019 |
| Alt alan adında araç (`notes.jane.dev`; `app.`, `get.` vb. hariç) | −4 | Alt alan adında proje |

Neden: Sürekli işe alım yapan bir şirkette kurucuyla aranızda çalışanlar ve bir işe alım yöneticisi var. Sadece "Who is hiring?" kaynağından gelen şirketlerin çoğu yerleşik şirket (ortalama puanları 6). Ağır bir büyüklük cezası varken "küçük ekip" gerekçesi gösterilmez, çünkü ikisi çelişir.

### Aktivite: en fazla 20

| Sinyal | Puan | Gerekçe |
|---|---|---|
| 3+ / 2 lansman platformunda | 8 / 5 | 3 platformda lansman |
| Kaynağı içindeki puan yüzdeliği ≥ %97 / %90 / %75 / %50 | 7 / 5 / 3 / 1 | HN'de 120 puan, TinyLaunch'ta öne çıktı |
| Fiyatlandırma sayfası / ödeme linki ya da Fazier'de Paid/Freemium | 3 | Ücretli plan var |
| Site çalışıyor, logo ve açıklama var (taranmadıysa 2) | 0–5 | (yok) |

Neden: Birden fazla yerde lansman yapan kurucu dağıtımla uğraşıyor, yani Upvera'nın derdine yakın. Oylar kaynaklar arasında karşılaştırılamıyor, bu yüzden her kaynağın kendi içindeki yüzdeliği kullanılıyor. Para alan bir ürün hafta sonu projesi değil, iş olarak yürütülüyor.

`has_pricing`, iletişim taraması sırasında ana sayfadan okunur (`src/enrich/contacts.ts`: `/pricing`, `/plans`, "Pricing" linki ya da Stripe, Gumroad, Lemon Squeezy, Paddle ödeme linki). Daha önce taranmış ürünler için `scripts/backfill-pricing.ts` sadece ana sayfayı okur.

### Cezalar

| Durum | Etki | Gerekçe |
|---|---|---|
| Outreach'te `not_interested` / `skip` | puan en fazla 0 | İlgilenmedi / Atlandı |
| `contacted` / `replied` | puan en fazla 5 | Daha önce yazıldı / Zaten yanıt verdi |
| `bounced` | puan en fazla 10 | E-posta geri döndü |
| Bir kampanyada `new` / `queued` | −40 | Bir kampanyaya eklendi / Kampanyada sırada |
| Site 404/5xx/DNS hatası veriyor | −25 | Site yanıt vermiyor |
| Adreslerin hepsi `suppressions`'da | −10 (+ adres puanı yok) | E-posta engelli listesinde |

Outreach durumu herhangi bir kampanyadan gelir ve en kötü durum geçerlidir. Eski `products.status` alanı da aynı şekilde sayılır. Yazılmış bir ürün başka ne olursa olsun en alta iner. Sadece bir kampanyaya eklenmiş olan ise başka bir kampanya için yeniden seçilmeyecek kadar puan kaybeder.

## Gerekçelerin sırası

Her sinyal bir "belirginlik" değeri taşır. Gerekçeler bu değere göre sıralanır ve ilk 4'ü alınır. Pozitif sinyallerde bu değer puanın kendisi. Eski bir lansmanda kaçırılan puan da gösterilir ("2021 lansmanı"), çünkü iyi bir ürünün neden aşağıda kaldığını açıklar. Kampanya durumu her zaman başa yazılır. Her ürünün en az bir gerekçesi vardır.

## Kalibrasyon (2026-10-25, 81 bin ürün)

Üst 50, rastgele 50 ve alt 50 elle incelendi; üst 50'deki sitelerin başlıkları açılıp bakıldı. İlk sürümde görülüp düzeltilenler:

- Demo adresler (`example@elevenlabs.io`, `chase@yourname.clova.email`) ve HN profilinden yapışık okunan adresler en üstteydi. Artık eleniyor.
- `word@`, `legacy@`, `hola@` gibi adresler "kişiye özel" sayılıyordu. Rol kelimeleri listesi genişletildi.
- Chrome Web Store sayfasındaki adresler başka eklentilere aitti. Artık mağaza adresi olarak düşük puan alıyor.
- ElevenLabs, fal.ai, Base44, Jotform, AssemblyAI gibi büyük şirketler üstteydi. Büyük şirket listesi genişletildi ve HN'de 2+ ilan ceza alıyor.
- YC'nin yeni dönem şirketlerinde ekip büyüklüğü yok. Bunlar artık "Erken aşama (YC)".

Sonuçta üst sıralar yeni lansman yapmış ve adresi bilinen ürünlerden oluşuyor: bağımsız SaaS'lar, AI ve geliştirici araçları, YC Fall 2026 şirketleri. Bilinen büyük şirketler 0 puanda.

## Sınırlar

- Ürünlerin ~%96'sı henüz taranmadı. Adres puanı onlar için bir tahmin. Worker'ın taramayı `priority_score desc` sırasıyla yapması en iyi adayların önce taranmasını sağlar.
- Büyük şirket tespiti elle tutulan bir listeye ve HN ilan sayısına dayanıyor. Listede olmayan orta ölçekli şirketler (ör. Directus) üst sıralara çıkabilir.
- "Kişiye özel" ile "ortak kutu" ayrımı bir isim listesi olmadan yapılıyor. Arada 4 puan fark var; hata payı küçük.
