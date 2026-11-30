"use strict";

/**
 * Dayanıklı güncelleme indiricisi.
 * Dosya 8 MB'lık aralıklarla indirilir, her aralık kaldığı bayttan devam eder,
 * parçalar ayrı geçici dosyalara yazılır ve sonunda sırayla birleştirilir.
 * Böylece konum kayması olmaz. sha512 ile bütünlük doğrulanır.
 */

const fs = require("fs");
const path = require("path");
const https = require("https");
const crypto = require("crypto");

const CHUNK = 8 * 1024 * 1024;
const MAX_TRIES = 240;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

/** Tek bir aralığı kaldığı bayttan devam ederek geçici dosyaya yazar */
async function fetchChunk(url, partPath, start, end, onBytes) {
  fs.rmSync(partPath, { force: true });
  let pos = start;
  let tries = 0;

  while (pos <= end) {
    try {
      const res = await httpsGet(url, { Range: `bytes=${pos}-${end}` });
      if (res.statusCode === 200) {
        // Aralık yok sayıldı: gelen tüm veriyi start'tan itibaren yaz
        const handle = await fs.promises.open(partPath, "w");
        let off = 0;
        try {
          for await (const chunk of res) {
            if (chunk.length > end - start + 1 - off) break;
            await handle.write(chunk, 0, chunk.length, off);
            off += chunk.length;
            pos = start + off;
            onBytes(chunk.length);
          }
        } finally {
          await handle.close();
        }
        if (pos > end) return;
        continue;
      }
      if (res.statusCode !== 206) {
        res.resume();
        throw new Error(`HTTP ${res.statusCode}`);
      }
      const handle = await fs.promises.open(partPath, "a");
      try {
        for await (const chunk of res) {
          await handle.write(chunk);
          pos += chunk.length;
          onBytes(chunk.length);
        }
      } finally {
        await handle.close();
      }
    } catch {
      tries++;
      if (tries > MAX_TRIES) throw new Error(`Aralık indirilemedi (${start}-${end})`);
      await sleep(Math.min(8000, 400 + tries * 350));
    }
  }
}

async function download(url, dest, size, sha512Base64, onProgress) {
  if (!size) throw new Error("Dosya boyutu bilinmiyor");
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.rmSync(dest, { force: true });
  const partsDir = `${dest}.parts`;
  fs.rmSync(partsDir, { recursive: true, force: true });
  fs.mkdirSync(partsDir, { recursive: true });

  let done = 0;
  const ranges = [];
  for (let start = 0; start < size; start += CHUNK) {
    ranges.push([start, Math.min(start + CHUNK, size) - 1]);
  }

  try {
    for (let n = 0; n < ranges.length; n++) {
      const [start, end] = ranges[n];
      await fetchChunk(url, path.join(partsDir, `${String(n).padStart(4, "0")}.part`), start, end, (len) => {
        done += len;
        onProgress?.(Math.min(100, Math.round((done / size) * 100)));
      });
    }

    await new Promise((resolve, reject) => {
      const out = fs.createWriteStream(dest);
      out.on("error", reject);
      out.on("finish", resolve);
      let i = 0;
      const next = () => {
        if (i >= ranges.length) {
          out.end();
          return;
        }
        const part = path.join(partsDir, `${String(i++).padStart(4, "0")}.part`);
        const rs = fs.createReadStream(part);
        rs.on("error", reject);
        rs.on("end", next);
        rs.pipe(out, { end: false });
      };
      next();
    });
  } finally {
    fs.rmSync(partsDir, { recursive: true, force: true });
  }

  const finalSize = fs.statSync(dest).size;
  if (finalSize !== size) {
    fs.rmSync(dest, { force: true });
    throw new Error(`Eksik dosya (${finalSize}/${size})`);
  }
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
