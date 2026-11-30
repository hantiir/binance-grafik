"use strict";

/**
 * Dayanıklı güncelleme indiricisi.
 * - HTTP Range ile kaldığı yerden devam eder (kopan bağlantıda baştan indirmez)
 * - Yönlendirmeleri izler, sha512 doğrular, bozuksa yeniden dener
 */

const fs = require("fs");
const path = require("path");
const https = require("https");
const crypto = require("crypto");

const MAX_STALLED_RETRIES = 300;

function httpsGet(url, headers, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 8) return reject(new Error("Çok fazla yönlendirme"));
    const req = https.get(url, { headers, timeout: 60000 }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode)) {
        const next = res.headers.location;
        res.resume();
        if (!next) return reject(new Error("Yönlendirme adresi yok"));
        httpsGet(new URL(next, url).toString(), headers, redirects + 1).then(resolve, reject);
        return;
      }
      resolve(res);
    });
    req.on("timeout", () => req.destroy(new Error("Zaman aşımı")));
    req.on("error", reject);
  });
}

const sha512 = (file) =>
  new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha512");
    fs.createReadStream(file)
      .on("data", (c) => hash.update(c))
      .on("error", reject)
      .on("end", () => resolve(hash.digest("base64")));
  });

async function download(url, dest, size, sha512Base64, onProgress) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (fs.existsSync(dest) && size && fs.statSync(dest).size > size) fs.rmSync(dest);

  let stalled = 0;
  while (stalled <= MAX_STALLED_RETRIES) {
    const have = fs.existsSync(dest) ? fs.statSync(dest).size : 0;
    if (size && have >= size) break;

    try {
      const res = await httpsGet(url, have > 0 ? { Range: `bytes=${have}-` } : {});
      if (res.statusCode === 416) {
        res.resume();
        break;
      }
      if (res.statusCode !== 200 && res.statusCode !== 206) {
        res.resume();
        throw new Error(`HTTP ${res.statusCode}`);
      }
      const append = res.statusCode === 206 && have > 0;
      if (res.statusCode === 200 && have > 0) {
        // Sunucu Range desteklemedi: baştan yaz
        fs.rmSync(dest, { force: true });
      }
      const wsOut = fs.createWriteStream(dest, { flags: append ? "a" : "w" });
      let total = have;
      let ended = false;
      await new Promise((resolve, reject) => {
        res.on("data", (chunk) => {
          total += chunk.length;
          onProgress?.(size ? Math.min(100, Math.round((total / size) * 100)) : 0);
        });
        res.on("aborted", () => reject(new Error("aborted")));
        res.on("error", reject);
        wsOut.on("error", reject);
        res.on("end", () => {
          ended = true;
          wsOut.end(() => (res.complete ? resolve() : reject(new Error("incomplete"))));
        });
        res.pipe(wsOut, { end: false });
      });
      if (ended) {
        const finalSize = fs.existsSync(dest) ? fs.statSync(dest).size : 0;
        if (size && finalSize >= size) break;
        stalled = 0;
      }
    } catch {
      stalled++;
      await new Promise((r) => setTimeout(r, Math.min(10000, 600 + stalled * 700)));
    }
  }

  const finalSize = fs.existsSync(dest) ? fs.statSync(dest).size : 0;
  if (size && finalSize < size) throw new Error(`Eksik indirme (${finalSize}/${size})`);
  if (sha512Base64) {
    const digest = await sha512(dest);
    if (digest !== sha512Base64) {
      fs.rmSync(dest, { force: true });
      throw new Error("Bütünlük doğrulaması başarısız");
    }
  }
  return dest;
}

module.exports = { download };
