# Binance Grafik

TradingView benzeri, tek sayfalık canlı Binance spot + vadeli (perpetual) grafiği. Kişisel kullanım için.

## Çalıştırma

```bash
npm install
npm run dev
```

Açılan adres: http://127.0.0.1:5173

Üretim derlemesi: `npm run build` → `dist/` (herhangi bir statik sunucuda yayınlanabilir).

## Neler var

- Canlı fiyat: Binance public WebSocket kline akışı (gerçek zamanlı, API anahtarı gerekmez).
- **Spot / Vadeli geçişi**: USDT-M perpetual sembolleri, vadeli kline ve ticker akışı, mark fiyat, fonlama oranı + geri sayım, açık pozisyon.
- 7 zaman aralığı: 1dk, 5dk, 15dk, 1sa, 4sa, 1G, 1H.
- Sembol arama (spot: USDT/TRY/FDUSD/USDC/BTC, vadeli: USDT/USDC), izleme listesi ve "Hareketliler" sekmesi.
- 19 çizim aracı: trend/ışın/yatay/dikey, paralel kanal, Fibonacci (düzeltme, uzantı, yelpaze), şekiller, fırça, metin, dalga sayımı, Gann kutusu, ölçüm. Araç seçili kalır, çizim bitince veya Esc ile iptal edilince kapanır.
- 27 indikatör: MA, EMA, SMA, BOLL, SAR, BBI (fiyat üstü) + VOL, MACD, RSI, KDJ, WR, CCI, DMI, OBV, TRIX, PSY, ROC, MTM, AO, DMA, CR, BRAR, EMV, VR, PVT, AVP, BIAS (ayrı panel).
- Çizimler ve indikatörler piyasa + sembol + zaman aralığı bazında localStorage'da saklanır (spot `BTCUSDT|15m`, vadeli `fut:BTCUSDT|15m`).
- Grafik görüntüsü indirme, koyu TradingView teması.

## Mimari

- `src/lib/binance.ts` — REST (semboller, 24s istatistik, kline geçmişi) + WebSocket akışı.
- `src/components/ChartPanel.tsx` — KLineChart çizim motoru, veri yükleyici, çizim/indikatör yönetimi, kalıcılık.
- `src/components/*` — araç çubuğu, izleme listesi, sembol arama, indikatör menüsü.
- `src/lib/chartStyles.ts` — tema.

## Bilinen sınırlar

- Veri Binance global API'sinden gelir (spot `api.binance.com`, vadeli `fapi.binance.com`). Bölgesel engel olursa `src/lib/binance.ts` içindeki `REST_SPOT`/`WS_SPOT`/`REST_FUT`/`WS_FUT` sabitlerini alternatifleriyle değiştir.
- Binance public API'leri resmî olarak "best effort"tir; yoğun kullanımda 429/418 gelebilir.
- Emir iletimi yok; vadeli taraf piyasa verisi (fiyat, fonlama, açık pozisyon) sağlar, hesap/pozisyon işlemi yapmaz.
- İndikatör parametreleri şu an varsayılan; periyot düzenleme arayüzü yok.
- Alarm, replay, backtest ve volume profile henüz yok.
