// Server settings for the common hosts. No server code here, so the mailbox form can import it.
// secure = implicit TLS (465 / 993). secure = false means STARTTLS, which PrLc requires unless the host is local.

export type ServerSettings = { host: string; port: number; secure: boolean };

export type MailPreset = {
  key: string;
  label: string;
  smtp: ServerSettings;
  imap: ServerSettings;
  /** Whether PrLc should copy sent mail into Sent; Gmail and Microsoft 365 file SMTP sends themselves. */
  appendSent: boolean;
  /** Where to create the app password, and anything else needed first. */
  help: string;
  url?: string;
};

export const MAIL_PRESETS: MailPreset[] = [
  {
    key: "hostinger",
    label: "Hostinger (kendi alan adın)",
    smtp: { host: "smtp.hostinger.com", port: 465, secure: true },
    imap: { host: "imap.hostinger.com", port: 993, secure: true },
    appendSent: true,
    help: "Uygulama şifresi gerekmez: hPanel → E-postalar'da bu posta kutusu için belirlediğin normal şifreyi kullan. Kullanıcı adı e-posta adresinin tamamı.",
    url: "https://hpanel.hostinger.com/emails",
  },
  {
    key: "gmail",
    label: "Gmail / Google Workspace",
    smtp: { host: "smtp.gmail.com", port: 465, secure: true },
    imap: { host: "imap.gmail.com", port: 993, secure: true },
    appendSent: false,
    help: "Hesapta 2 adımlı doğrulama açık olmalı. Sonra Google Hesabı → Güvenlik → Uygulama şifreleri'nden 16 haneli bir şifre oluştur. Workspace'te yönetici uygulama şifrelerini kapatmış olabilir.",
    url: "https://myaccount.google.com/apppasswords",
  },
  {
    key: "zoho",
    label: "Zoho Mail",
    smtp: { host: "smtp.zoho.com", port: 465, secure: true },
    imap: { host: "imap.zoho.com", port: 993, secure: true },
    appendSent: true,
    help: "Zoho Mail ayarlarından IMAP erişimini aç, sonra My Account → Security → App Passwords. Hesabın AB veri merkezindeyse sunucular smtp.zoho.eu ve imap.zoho.eu.",
    url: "https://accounts.zoho.com/home#security/app_password",
  },
  {
    key: "fastmail",
    label: "Fastmail",
    smtp: { host: "smtp.fastmail.com", port: 465, secure: true },
    imap: { host: "imap.fastmail.com", port: 993, secure: true },
    appendSent: true,
    help: "Settings → Privacy & Security → Manage app passwords. Erişim olarak \"Mail (IMAP/POP/SMTP)\" seç.",
    url: "https://app.fastmail.com/settings/security/apppasswords",
  },
  {
    key: "icloud",
    label: "iCloud Mail",
    smtp: { host: "smtp.mail.me.com", port: 587, secure: false },
    imap: { host: "imap.mail.me.com", port: 993, secure: true },
    appendSent: true,
    help: "account.apple.com → Oturum Açma ve Güvenlik → Uygulamaya özel parolalar. Kullanıcı adı iCloud adresin.",
    url: "https://account.apple.com/account/manage",
  },
  {
    key: "outlook",
    label: "Microsoft 365 / Outlook",
    smtp: { host: "smtp.office365.com", port: 587, secure: false },
    imap: { host: "outlook.office365.com", port: 993, secure: true },
    appendSent: false,
    help: "Microsoft çoğu hesapta şifreyle SMTP/IMAP girişini kapattı. Yöneticin hesabında SMTP AUTH'u açmadıysa bağlantı testi geçmez; o durumda OAuth gerekir (README).",
  },
  {
    key: "custom",
    label: "Diğer sunucu (cPanel, Plesk, kendi alan adın…)",
    smtp: { host: "", port: 465, secure: true },
    imap: { host: "", port: 993, secure: true },
    appendSent: true,
    help: "Sunucu adlarını e-posta sağlayıcının \"IMAP/SMTP ayarları\" sayfasından al (cPanel'de çoğunlukla mail.alanadın.com). Kendi alan adındaki posta kutularında genellikle normal şifre çalışır. 465 ve 993 doğrudan TLS, 587 STARTTLS.",
  },
];
