/**
 * Binance Grafik – Electron main process
 * Çalışma modu:
 *   dev  → npm run electron:dev  (Vite dev sunucusu + Electron, API Vite middleware'den)
 *   prod → paketlenmiş .exe      (dist/ statik, API bu dosyadaki yerleşik sunucudan)
 */
"use strict";

const { app, BrowserWindow, shell, ipcMain } = require("electron");
const { autoUpdater } = require("electron-updater");
const path = require("path");
const fs = require("fs");
const http = require("http");
const crypto = require("crypto");
const { spawn } = require("child_process");
const { download } = require("./updateDownloader.cjs");

const isDev = !app.isPackaged;

// ─── Yollar ───────────────────────────────────────────────────────────────────
// Paketlenmiş hâlde userData (AppData/Roaming/BinanceGrafik) altına koy
// Dev hâlde proje kökünde local-notes/ oluşsun (Vite ile aynı davranış)
const dataRoot = isDev
  ? path.join(__dirname, "..")
  : app.getPath("userData");

const notesDir   = path.join(dataRoot, "local-notes");
const imagesDir  = path.join(notesDir, "images");
const dbPath     = path.join(notesDir, "notes.json");
const foldersPath = path.join(notesDir, "folders.json");

function ensureDirs() {
  fs.mkdirSync(imagesDir, { recursive: true });
}

// ─── Notes helpers ────────────────────────────────────────────────────────────
function readNotes() {
  try { return JSON.parse(fs.readFileSync(dbPath, "utf8")); } catch { return []; }
}
function writeNotes(notes) {
  ensureDirs();
  fs.writeFileSync(dbPath, JSON.stringify(notes, null, 2), "utf8");
}
function readFolders() {
  try {
    const list = JSON.parse(fs.readFileSync(foldersPath, "utf8"));
    return Array.isArray(list) ? (list.includes("Genel") ? list : ["Genel", ...list]) : ["Genel"];
  } catch { return ["Genel"]; }
}
function writeFolders(folders) {
  ensureDirs();
  const unique = [...new Set(["Genel", ...folders.map(f => f.trim()).filter(Boolean)])];
  fs.writeFileSync(foldersPath, JSON.stringify(unique, null, 2), "utf8");
  return unique;
}

// ─── Windows Toast ────────────────────────────────────────────────────────────
function xmlEscape(s) {
  return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")
          .replace(/"/g,"&quot;").replace(/'/g,"&apos;");
}
function showToast(title, body) {
  if (process.platform !== "win32") return;
  const appId = "BinanceGrafik";
  const ps = [
    "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null",
    "[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null",
    "$xml = New-Object Windows.Data.Xml.Dom.XmlDocument",
    `$xml.LoadXml('<toast><visual><binding template="ToastGeneric"><text>${xmlEscape(title)}</text><text>${xmlEscape(body)}</text></binding></visual></toast>')`,
    "$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)",
    `[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('${appId}').Show($toast)`,
  ].join("; ");
  const encoded = Buffer.from(ps, "utf16le").toString("base64");
  const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], {
    stdio: "ignore", windowsHide: true,
  });
  child.unref();
}

// ─── Yerleşik HTTP API Sunucusu (sadece prod'da kullanılır, dev'de Vite yapar) ─
const API_PORT = 37391;

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", c => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}
function sendJson(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(JSON.stringify(data));
}

function startApiServer() {
  const server = http.createServer(async (req, res) => {
    const url = (req.url || "").split("?")[0];

    // CORS preflight
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      });
      res.end();
      return;
    }

    // ── /api/notify ────────────────────────────────────────────────────────
    if (req.method === "POST" && url === "/api/notify") {
      try {
        const body = JSON.parse(await readBody(req));
        showToast(body.title || "Binance Grafik", body.body || "");
        sendJson(res, 200, { ok: true });
      } catch { sendJson(res, 400, { error: "Bad request" }); }
      return;
    }

    // ── /api/notes/images/* ────────────────────────────────────────────────
    if (req.method === "GET" && url.startsWith("/api/notes/images/")) {
      const file = path.basename(decodeURIComponent(url.slice("/api/notes/images/".length)));
      const full = path.join(imagesDir, file);
      if (!fs.existsSync(full)) { res.writeHead(404); res.end("Not found"); return; }
      const ext = path.extname(file).toLowerCase();
      const mime = ext === ".jpg" || ext === ".jpeg" ? "image/jpeg"
                 : ext === ".webp" ? "image/webp"
                 : ext === ".gif"  ? "image/gif" : "image/png";
      res.writeHead(200, { "Content-Type": mime, "Access-Control-Allow-Origin": "*" });
      fs.createReadStream(full).pipe(res);
      return;
    }

    // ── /api/notes/folders ────────────────────────────────────────────────
    if (req.method === "GET" && url === "/api/notes/folders") {
      sendJson(res, 200, readFolders()); return;
    }
    if (req.method === "POST" && url === "/api/notes/folders") {
      try {
        const body = JSON.parse(await readBody(req));
        const name = (body.name || "").trim().slice(0, 40);
        if (!name) { sendJson(res, 400, { error: "Klasör adı boş" }); return; }
        sendJson(res, 201, writeFolders([...readFolders(), name]));
      } catch (e) { sendJson(res, 500, { error: e.message }); }
      return;
    }
    if (req.method === "DELETE" && url.startsWith("/api/notes/folders/")) {
      const name = decodeURIComponent(url.slice("/api/notes/folders/".length));
      if (!name || name === "Genel") { sendJson(res, 400, { error: "Genel silinemez" }); return; }
      const next = writeFolders(readFolders().filter(f => f !== name));
      writeNotes(readNotes().map(n => n.folder === name ? { ...n, folder: "Genel" } : n));
      sendJson(res, 200, next); return;
    }

    // ── /api/notes ────────────────────────────────────────────────────────
    if (req.method === "GET" && url === "/api/notes") {
      sendJson(res, 200, readNotes()); return;
    }
    if (req.method === "POST" && url === "/api/notes") {
      try {
        const body = JSON.parse(await readBody(req));
        const text = (body.text || "").trim();
        const imgDataUrl = body.imageDataUrl || "";
        if (!text && !imgDataUrl) { sendJson(res, 400, { error: "Boş not" }); return; }
        ensureDirs();
        const id = crypto.randomUUID();
        let image;
        if (imgDataUrl.startsWith("data:image/")) {
          const m = imgDataUrl.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,(.+)$/i);
          if (m) {
            const ext = m[1].toLowerCase() === "jpeg" ? "jpg" : m[1].toLowerCase();
            const fname = `${id}.${ext}`;
            fs.writeFileSync(path.join(imagesDir, fname), Buffer.from(m[2], "base64"));
            image = fname;
          }
        }
        const folder = (body.folder || "Genel").trim() || "Genel";
        writeFolders([...readFolders(), folder]);
        const note = {
          id, text, image, folder,
          symbol: body.symbol || undefined,
          market: body.market || undefined,
          interval: body.interval || undefined,
          createdAt: Date.now(),
        };
        writeNotes([...readNotes(), note]);
        sendJson(res, 201, note);
      } catch (e) { sendJson(res, 500, { error: e.message }); }
      return;
    }
    if (req.method === "DELETE" && url.startsWith("/api/notes/")) {
      const id = decodeURIComponent(url.slice("/api/notes/".length));
      const notes = readNotes();
      const target = notes.find(n => n.id === id);
      if (!target) { sendJson(res, 404, { error: "Bulunamadı" }); return; }
      if (target.image) {
        const p = path.join(imagesDir, path.basename(target.image));
        if (fs.existsSync(p)) fs.unlinkSync(p);
      }
      writeNotes(notes.filter(n => n.id !== id));
      sendJson(res, 200, { ok: true }); return;
    }

    res.writeHead(404); res.end("Not found");
  });

  server.listen(API_PORT, "127.0.0.1", () => {
    console.log(`[API] Dinleniyor: http://127.0.0.1:${API_PORT}`);
  });
  // Aynı portu tutan başka bir instance varsa çökme; o sunucu kullanılmaya devam eder
  server.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      console.warn(`[API] Port ${API_PORT} kullanımda, mevcut sunucu kullanılacak`);
      apiServer = null;
      return;
    }
    console.error("[API] Sunucu hatası:", err);
  });
  return server;
}

// ─── Otomatik güncelleme ──────────────────────────────────────────────────────
const updateState = { status: "idle", version: null, percent: 0, error: null };

function pushUpdate() {
  if (win && !win.isDestroyed()) win.webContents.send("update-status", updateState);
}

function setupUpdater() {
  // İndirmeyi kendi dayanıklı indiricimiz yapar (kaldığı yerden devam eder)
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.on("checking-for-update", () => {
    updateState.status = "checking";
    pushUpdate();
  });
  autoUpdater.on("update-available", async (info) => {
    updateState.status = "available";
    updateState.version = info.version;
    updateState.percent = 0;
    pushUpdate();
    showToast("Güncelleme bulundu", `${info.version} indiriliyor…`);
    await startDownload(info);
  });
  autoUpdater.on("update-not-available", () => {
    updateState.status = "current";
    pushUpdate();
  });
  autoUpdater.on("update-downloaded", (info) => {
    updateState.status = "ready";
    updateState.version = info.version;
    pushUpdate();
  });
  autoUpdater.on("error", (err) => {
    updateState.error = String(err?.message ?? err);
    updateState.status = "error";
    pushUpdate();
  });
}

let downloadedFile = null;

async function startDownload(info) {
  const file = info?.files?.[0];
  if (!file) return;
  const url = `https://github.com/hantiir/binance-grafik/releases/download/v${info.version}/${file.url}`;
  const dest = path.join(app.getPath("userData"), "updates", `${info.version}-${file.url}`);
  updateState.status = "downloading";
  pushUpdate();
  try {
    await download(url, dest, file.size, file.sha512 ?? info.sha512, (percent) => {
      if (percent !== updateState.percent) {
        updateState.percent = percent;
        pushUpdate();
      }
    });
    downloadedFile = dest;
    updateState.status = "ready";
    updateState.percent = 100;
    pushUpdate();
    showToast("Güncelleme hazır", `${info.version} — yeniden başlatınca kurulacak`);
  } catch (err) {
    updateState.status = "error";
    updateState.error = String(err?.message ?? err);
    pushUpdate();
  }
}

ipcMain.handle("update:get", () => updateState);
ipcMain.handle("update:check", () => {
  updateState.error = null;
  return autoUpdater.checkForUpdates().catch(() => updateState);
});
ipcMain.handle("update:install", () => {
  if (!downloadedFile || !fs.existsSync(downloadedFile)) return false;
  try {
    const child = spawn(downloadedFile, ["/S"], { detached: true, stdio: "ignore" });
    child.unref();
    setTimeout(() => app.quit(), 1500);
    return true;
  } catch (err) {
    updateState.error = String(err?.message ?? err);
    return false;
  }
});

// ─── Ana pencere ──────────────────────────────────────────────────────────────
let win = null;
let apiServer = null;

app.setAppUserModelId("BinanceGrafik");

function createWindow() {
  win = new BrowserWindow({
    width: 1400,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    title: "Binance Grafik",
    backgroundColor: "#131722",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, "preload.cjs"),
    },
    icon: path.join(__dirname, "icon.ico"),
  });

  if (isDev) {
    // Dev: Vite sunucusunu yükle (API Vite middleware'den geliyor)
    win.loadURL("http://127.0.0.1:5173");
    win.webContents.openDevTools({ mode: "detach" });
  } else {
    // Prod: dist/index.html yükle, API yerleşik sunucudan
    win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }

  // Harici linkleri tarayıcıda aç
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  win.on("closed", () => { win = null; });
}

// Tek instance: API portu çakışmasını ve ikinci boş pencereyi önler
const gotTheLock = app.requestSingleInstanceLock();

app.on("second-instance", () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

if (!gotTheLock) {
  app.quit();
} else {
  app.whenReady().then(() => {
    if (!isDev) {
      apiServer = startApiServer();
      setupUpdater();
      setTimeout(() => autoUpdater.checkForUpdates().catch(() => {}), 8000);
    }
    createWindow();
  });
}

app.on("window-all-closed", () => {
  if (apiServer) apiServer.close();
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (win === null) createWindow();
});
