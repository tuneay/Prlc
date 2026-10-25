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

Posta göndereceksen `.env.local`'deki `PRLC_SECRET_KEY=` satırını `openssl rand -base64 32` çıktısıyla doldur (bkz. [Posta](#posta-kendi-posta-kutundan-e-posta-gönderme)).

## Komutlar

```bash
npm run prlc -- collect                # canlı kaynakları oku, linkleri çöz, ürünleri birleştir
npm run prlc -- collect --only hnhiring --months 200   # tüm "Who is hiring?" geçmişini al
npm run prlc -- collect --only fazier,devhunt --pages 10000   # Fazier ve DevHunt geçmişini tek seferde al (saatler sürer)
npm run prlc -- backfill --from 2024   # Product Hunt arşivini içeri al
npm run prlc -- enrich --limit 1000    # taranmamış ürünlerin iletişim bilgilerini bul
npm run prlc -- worker --every 6       # collect + enrich 6 saatte bir; yanında posta döngüsü (aşağıda)
npm run prlc -- stats                  # sayılar
npm run dev                            # arayüz: http://localhost:3000
```

Veritabanını görmek için Supabase Studio: http://127.0.0.1:54323

## Posta: kendi posta kutundan e-posta gönderme

PrLc'ye bağladığın posta kutusu (SMTP + IMAP) iki iş görür. **Posta** sayfası (`/mail`) bir e-posta istemcisidir: tüm gelen ve giden postanı okur, her e-postayı yazarsın. **Outreach** sekmesi (`/mail/outreach`) kampanya e-postalarını yönetir: taslak, onay, sıra ve outreach'e gelen yanıtlar.

### Gelen kutusu

- **Klasörler.** Gelen kutusu, Gönderilenler, Taslaklar, Arşiv, Spam, Çöp kutusu ve sunucudaki diğer klasörler okunmamış sayılarıyla listelenir. Birden çok posta kutusu bağlıysa "Tüm posta kutuları" görünümü hepsinin postasını tarihe göre birleştirir.
- **Liste.** Sayfa başına 50 e-posta gösterilir. Kişi, konu ya da metinle arama yapılabilir (IMAP SEARCH). Okunmamışlar kalın görünür.
- **Okuma.** Her şey sunucudan anlık okunur; postanın kopyası veritabanına alınmaz.
- **Okundu işareti.** Bir e-postayı açınca okundu işaretlenir, diğer e-posta istemcilerinde olduğu gibi.
- **HTML e-postalar.** Temizlenmiş halleri betik çalıştıramayan yalıtılmış bir çerçevede gösterilir.
- **Uzak resimler.** Göndericiye e-postayı açtığını bildiren takip pikselleri bu resimlerdir. Bu yüzden varsayılan olarak engellenir; "Resimleri göster" ile o e-posta için açılır. "Düz metin" görünümü de var.
- **Ekler.** Listelenir ve indirilir. Ekler her zaman dosya olarak iner, sayfada açılmaz.
- **İşlemler.** Yanıtla, tümünü yanıtla, ilet (orijinal eklerle), okunmadı yap, arşivle, çöpe at ve başka klasöre taşı. Arşiv ya da Çöp klasörü yoksa oluşturulur. Gmail'de arşivlemek "Tüm Postalar"a taşımaktır. PrLc hiçbir e-postayı kalıcı olarak silmez.
- **Yazma.** "Yeni e-posta" ile bağlı herhangi bir posta kutusundan istediğin adrese düz metin e-posta yazarsın. Bilgi (Cc), gizli (Bcc) ve ek eklenebilir (toplam 20 MB).
- **Konuşmalar.** Yanıtlar ve iletmeler `In-Reply-To`/`References` ile aynı konuşmada kalır. Engelli listesindeki bir adrese yazarken PrLc önce uyarır.
- **Gönderilenler klasörü.** Gmail ve Microsoft 365 SMTP'den gidenleri kendisi oraya koyar. Hostinger, cPanel, Zoho ve Fastmail gibi sunucularda PrLc gönderdiği her e-postanın kopyasını IMAP ile Gönderilenler'e ekler (posta kutusu ayarı; outreach e-postaları dahil).
- **Girişimlerle bağ.** Gönderen ya da alıcı bir girişimin iletişim adresiyse, ya da ürünün kendi alan adındaysa, e-postanın yanında o ürün ve kampanyadaki durumu görünür. Gmail gibi ortak sağlayıcılar ve kendi alan adların alan adıyla eşleştirilmez.
- **Outreach'e kayıt.** Outreach'e gelen bir yanıta buradan cevap verirsen, cevabın o girişimin outreach yazışmasına da eklenir. Outreach'e gelen yanıtlar eskisi gibi kendiliğinden yazışmaya düşer.

### Outreach e-postaları

Hiçbir kampanya e-postası sen görmeden gitmez:

1. **Yaz.** Bir girişimin e-posta sayfasında (`/mail/<outreach id>`, ürün sayfasından da açılır) posta kutusunu ve kampanya şablonunu seç. `{{first_name}}`, `{{product}}`, `{{note}}`, `{{sender_name}}`, `{{campaign}}` doldurulur. Alıcının göreceği e-postayı olduğu gibi görür, istediğin yeri düzeltirsin. Doldurulamayan bir `{{alan}}` ya da şablondaki `[elle doldurulacak]` bir yer kaldıysa gönderilmez.
2. **Gönder ya da taslak bırak.** "Şimdi gönder" tek e-postayı hemen yollar. Taslaklar **Posta → Outreach** sayfasında (`/mail/outreach`) tam metinleriyle listelenir; okuduklarını işaretleyip toplu onaylarsın. Onaylananlar her posta kutusundan birkaç dakika arayla ve günlük limit içinde gider.
3. **Takip.** İlk e-postadan en az 3 gün sonra, yanıt gelmediyse kampanyanın 2. adım şablonundan bir takip taslağı hazırlanır, 3. adım da aynı şekilde. Takipler ilk e-postayla aynı konuşmada (`Re:` konu, `In-Reply-To`/`References`) gider. Kişi başına en fazla 3 e-posta gider ve takipler de onayını bekler.
4. **Yanıtlar.** Worker gelen kutusunu outreach için salt okunur tarar; bu taramada hiçbir şey okundu işaretlenmez ya da taşınmaz. Yanıt gelince girişim "Yanıt geldi" olur ve bekleyen takipler silinir. Otomatik yanıtlar (izin, ofis dışında) yanıt sayılmaz. "No thanks", "unsubscribe" gibi açık bir ret gelirse PrLc adresi engellemeyi önerir, sen onaylarsın. Geri dönen e-postalarda (bounce) adres kendiliğinden engellenir.

Her gönderimden önce şunlar yeniden kontrol edilir: engelli adres listesi, posta kutusunun duraklatılmış olup olmadığı ve son 24 saatteki limiti, girişimin durumu, o adımın daha önce gönderilip gönderilmediği, takipler için 3 günlük ara ve adres başına 3 e-posta sınırı.

E-postalar yalnızca düz metin gider: HTML, açılma takibi pikseli ya da link yönlendirmesi yok. Doğru bir `Message-ID` ve `List-Unsubscribe` (mailto) başlığı eklenir.

### Posta kutusu bağlama

1. `.env.local`'de `PRLC_SECRET_KEY` olmalı. Yoksa `openssl rand -base64 32` çıktısını `PRLC_SECRET_KEY=` olarak ekle ve `npm run dev`'i yeniden başlat. Şifreler veritabanında bu anahtarla AES-256-GCM şifreli durur ve tarayıcıya hiç gönderilmez. Anahtar kaybolursa ya da değişirse posta kutularını yeniden bağlaman gerekir.
2. Şifreyi hazırla.
   - **Hostinger** (upvera.co'nun e-postası burada; MX kayıtları `mx1/mx2.hostinger.com`): uygulama şifresi gerekmez, hPanel → E-postalar'da o posta kutusu için belirlediğin normal şifreyi kullan. Sunucular `smtp.hostinger.com` 465 SSL ve `imap.hostinger.com` 993 SSL, kullanıcı adı e-posta adresinin tamamı. Kendi alan adındaki cPanel, Plesk ve benzeri barındırmalı posta kutularının çoğu da normal şifreyle çalışır; sunucu adları çoğunlukla `mail.alanadın.com`.
   - Büyük sağlayıcılarda bir **uygulama şifresi** gerekir, hesap şifren çalışmaz:
   - **Gmail / Google Workspace:** hesapta 2 adımlı doğrulama açık olmalı. Sonra [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords)'tan 16 harfli bir şifre al. Workspace'te yönetici uygulama şifrelerini kapatmış olabilir.
   - **Zoho:** önce Mail ayarlarından IMAP erişimini aç, sonra My Account → Security → App Passwords. Hesabın AB'deyse sunucular `smtp.zoho.eu` ve `imap.zoho.eu`.
   - **Fastmail:** Settings → Privacy & Security → App passwords ("Mail" erişimi).
   - **iCloud:** account.apple.com → Uygulamaya özel parolalar.
   - **Microsoft 365 / Outlook:** Microsoft çoğu hesapta şifreyle SMTP/IMAP girişini kapattı. Yönetici SMTP AUTH'u açmadıysa OAuth gerekir (aşağıda).
3. Panelde **Posta kutuları** sayfasını (`/settings/mailboxes`) aç ve sağlayıcıyı seç; sunucular kendiliğinden dolar. Gönderen adını, adresi ve şifreyi girip **Test et ve kaydet**'e bas. SMTP ve IMAP girişi çalışmazsa hiçbir şey kaydedilmez, sunucunun cevabı gösterilir.
4. Günlük limiti küçük başlat (aşağıya bak). Aynı sayfadan posta kutusunu duraklatabilir, limiti değiştirebilir, bağlantıyı yeniden test edebilir ve şifreyi güncelleyebilirsin.
5. Gelen kutusunu okumak ve e-posta yazmak için worker gerekmez; panel sunucuya doğrudan bağlanır. Onaylanan outreach e-postalarını göndermek ve yanıtları outreach'e işlemek worker'ın işi: `npm run prlc -- worker` ya da yalnızca posta için `npm run prlc -- mail run`. Outreach sekmesindeki "Yanıtları şimdi kontrol et" bunu elle yapar.

```bash
npm run prlc -- mail run         # posta döngüsü: onaylananları dakikada bir gönder, gelen kutularını 5 dakikada bir oku
npm run prlc -- mail sync        # gelen kutularını bir kez oku (yanıt, otomatik yanıt, ret, bounce)
npm run prlc -- mail followups   # zamanı gelen takipleri taslak olarak hazırla
npm run prlc -- mail send        # zamanı gelen onaylı e-postaları gönder (her kutudan bir tane)
npm run prlc -- mail test        # bağlı posta kutularına SMTP + IMAP ile giriş dene
```

**OAuth (isteğe bağlı, yapılmadı):** Gmail ve Microsoft şifre yerine OAuth ile de bağlanabilir. Bunun için Google Cloud'da ya da Azure'da kendi OAuth uygulamanı açman gerekir. Gmail'in `https://mail.google.com/` kapsamı "restricted" sayıldığından uygulama doğrulanmadan yalnızca test kullanıcılarıyla çalışır ve yenileme anahtarı 7 günde bir düşer. Şema buna hazır: `mailboxes.auth_type` `oauth_google` / `oauth_microsoft` olabilir ve `secret_enc` yenileme anahtarını tutar. Nodemailer ve ImapFlow `XOAUTH2`'yi destekler. Eksik olan onay ekranı ve geri dönüş adresi. Uygulama şifresi bu kurulum için yeterli olduğundan eklenmedi.

### Teslim edilebilirlik

- **Ayrı bir gönderim alan adı kullan.** Ana alan adına benzeyen ikinci bir alan adı al (ör. `upvera.co` için `tryupvera.com` ya da `upvera.io`), ana siteye yönlendir ve posta kutusunu orada aç. Soğuk e-postadan gelen şikâyetler ana alan adının itibarını etkilemez. Ücretsiz adresler (gmail.com) yerine kendi alan adın daha çok yanıt alır.
- **SPF, DKIM ve DMARC.** Google ve Yahoo bunlar olmadan gelen e-postayı spam'e atıyor ya da reddediyor. Sağlayıcının DNS adımlarını izle. Gmail/Workspace'te: SPF için `v=spf1 include:_spf.google.com ~all`, DKIM için Yönetici konsolu → Gmail → E-postanın kimliğini doğrulama, DMARC için `_dmarc` TXT kaydı olarak `v=DMARC1; p=none; rua=mailto:<adresin>` ile başla. Kontrol için kendine gönderdiğin bir e-postada "Orijinali göster" → SPF/DKIM/DMARC `PASS` olmalı.
- **Yavaş başla.** Yeni bir posta kutusu ya da alan adıyla günde birkaç düzine (20–30) e-postayla başla. Birkaç hafta yanıt ve şikâyet oranına bakarak artır. Google'ın spam şikâyeti sınırı %0,3: birkaç şikâyet bile alan adını yakabilir.
- **İçerik.** Düz metin, kısa (50–80 kelime), ilk e-postada en fazla bir link, açık bir çıkış yolu ("istemiyorsan 'no' yaz"). PrLc takip pikseli ya da link takibi eklemez; araştırma bunların yanıtı düşürdüğünü gösteriyor (`reports/`).

### Geliştirme: yerel test posta sunucusu

Gerçek bir adrese hiç gönderme ve gerçek posta kutunu testte kullanma. GreenMail tek konteynerde SMTP ve IMAP sağlar. Gelen her şeyi kendi kutularında tutar, dışarıya hiçbir şey iletmez:

```bash
docker run -d --name prlc-mailtest -p 127.0.0.1:3025:3025 -p 127.0.0.1:3143:3143 \
  -e GREENMAIL_OPTS="-Dgreenmail.setup.test.all -Dgreenmail.hostname=0.0.0.0 -Dgreenmail.users.login=email -Dgreenmail.users=sender:sender-pass@prlc.test,founder:founder-pass@founder.test" \
  greenmail/standalone:2.1.5
```

Panelde "Diğer sunucu" seç: adres `sender@prlc.test`, şifre `sender-pass`, SMTP `127.0.0.1:3025`, IMAP `127.0.0.1:3143`, ikisi de STARTTLS. Şifresiz bağlantıya yalnızca bu bilgisayardaki sunucular için izin verilir. Kurucunun yanıtını `founder@founder.test` / `founder-pass` ile aynı sunucudan gönderebilirsin. Konteyneri yeniden başlatınca kutular boşalır.

## Buluta taşıma

Veriler şu an yerel Supabase'de (Docker). Bir Supabase projesine taşımak için:

```bash
supabase link --project-ref <proje-ref>
supabase db push
```

Ardından `.env.local` içindeki `DATABASE_URL`'i projenin bağlantı adresiyle değiştir. Arayüzde giriş kontrolü yok; internete açmadan önce eklenmeli. Panel bağlı posta kutularını okuyup onlardan e-posta gönderebildiği için bu şart.
