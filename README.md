# Nano Metal Viewer (IFC / STEP / IGES)

Tarayıcıda tamamen yerel olarak çalışan, Türkçe dosya/klasör adlarıyla ve büyük koordinatlı mühendislik modelleriyle sorunsuz çalışan 3B görüntüleyici, ölçüm aracı ve Blender `.glb` dönüştürücü.

**Canlı Uygulama (Web & iOS/Android PWA):** https://autopyloter.github.io/nano-metal-viewer/  
**Android APK (Doğrudan İndir):** [NanoMetalViewer.apk](https://github.com/AutoPyloter/nano-metal-viewer/releases/latest/download/NanoMetalViewer.apk)

## Desteklenen Formatlar
- **IFC (`.ifc`)** — `web-ifc` (WASM) motoru ile BIM yapı ağacı, renk/şeffaflık ve özellik setleri (Psets)
- **STEP (`.step`, `.stp`)** — `occt-import-js` (OpenCASCADE WASM) motoru ile B-Rep katı/yüzeyler ve parça hiyerarşisi
- **IGES (`.iges`, `.igs`) & BREP (`.brep`)** — OpenCASCADE WASM motoru ile yüzey ve katılar

## Öne Çıkan Özellikler
- **Otomatik Ortalama ve Kamera Sığdırma:** Orijinden yüzlerce metre/kilometre uzakta kaydedilmiş şantiye/CAD modelleri otomatik merkeze alınır ve her zaman görünür.
- **Türkçe Karakter Sorunu Yok:** Dosyalar doğrudan bellekten okunduğu için `Masaüstü`, `ö, ü, ş, ğ, ç, İ` gibi karakterlerde hata vermez.
- **Gelişmiş 3B Ölçü Alma (`M`) & CAD OSNAP (`S`):**
  - **İkonlu & Ayarlanabilir OSNAP:** Her biri ayrı açılıp kapatılabilen ve 3B üzerinde kendi CAD sembolüyle görünen yakalama modları: **Köşe** (Yeşil Kare `□`), **Orta Nokta** (Sarı Üçgen `△`), **Daire/Delik & Yüzey Merkezi** (Mor `⊕`), **En Yakın Gerçek CAD Kenarı** (Mavi `⧖`), **90° Dik İzdüşüm** (Mercan `⊥`) ve **Serbest Yüzey** (`✕`) + ayarlanabilir yakalama hassasiyeti (`8–36 px`) ve `X / Y / Z` eksen kilidi.
  - **4 Ölçüm Modu:** Mesafe (`ΔX / ΔY / ΔZ` dik eksen izdüşümleriyle), Açı (3 nokta + 3B açı yayı), Alan / Hat (çoklu nokta ile `m²`/`cm²`/`mm²` ve çevre), Nokta Koordinatı (`X, Y, Z` ve Kot).
  - **3B Yüzen Ölçü Etiketleri, Çoklu Ölçüm Listesi, Birim Seçimi (`Oto / mm / cm / m`) ve Panoya Kopyalama.**
- **Parça Ağacı & Filtreleme:** Parça arama, gizleme/gösterme, izole etme ve odaklanma.
- **Görünüm & Kesit Araçları:** Katı, Kenarlı, Tel Kafes, X-Ray ve X/Y/Z kesit alma (clipping).
- **Blender İçin `.GLB` İndir:** Görüntülediğiniz modeli merkeze alınmış ve gerçek metre ölçeğinde tek tıkla `.glb` olarak indirip Blender’da `File > Import > glTF 2.0` ile anında açabilirsiniz.

## Nasıl Çalıştırılır?

### Android Uygulaması (APK — Mağazasız & Çevrimdışı)
1. [NanoMetalViewer.apk](https://github.com/AutoPyloter/nano-metal-viewer/releases/latest/download/NanoMetalViewer.apk) dosyasını Android telefonunuza indirin.
2. İndirilen `.apk` dosyasına dokunup kurulumu onaylayın.
3. Tam ekran ve %100 çevrimdışı çalışır; açtığınız CAD/BIM dosyaları cihazınızdan dışarı çıkmaz.

### Mobil & Çevrimdışı Kullanım (PWA — iPhone & Android)
1. Telefon tarayıcısında https://autopyloter.github.io/nano-metal-viewer/ adresini açın.
2. **iPhone (Safari):** **Paylaş (↑)** → **Ana Ekrana Ekle**'ye dokunun.  
   **Android (Chrome):** Üst bardaki **Kur** butonuna (veya menü → **Ana ekrana ekle**) dokunun.
3. İlk açılıştan sonra uygulama ve 3B WASM motorları cihazda önbelleğe alınır; internetsiz (uçak modunda) çalışır ve dosyalarınız cihazınızdan dışarı çıkmaz.

### Masaüstü (Yerel)
1. Klasördeki **`baslat.bat`** dosyasına çift tıklayın.
2. Tarayıcınız otomatik olarak `http://127.0.0.1:4173` adresinde açılır.
3. `.ifc`, `.step`, `.stp`, `.iges` veya `.igs` dosyanızı pencereye sürükleyip bırakın ya da **Dosya Aç** butonuna tıklayın.

## Geliştirici / Künye
- GitHub: [AutoPyloter](https://github.com/AutoPyloter)
