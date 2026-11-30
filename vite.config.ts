import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import type { IncomingMessage, ServerResponse } from "node:http";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

type StoredNote = {
  id: string;
  text: string;
  image?: string;
  folder?: string;
  symbol?: string;
  market?: string;
  interval?: string;
  createdAt: number;
};

function readBody(req: IncomingMessage, maxBytes = 15 * 1024 * 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function sendJson(res: ServerResponse, status: number, data: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(data));
}

function createNotesMiddleware(rootDir: string) {
  const notesDir = path.join(rootDir, "local-notes");
  const imagesDir = path.join(notesDir, "images");
  const dbPath = path.join(notesDir, "notes.json");
  const foldersPath = path.join(notesDir, "folders.json");

  const ensureDirs = () => {
    fs.mkdirSync(imagesDir, { recursive: true });
  };

  const readNotes = (): StoredNote[] => {
    try {
      const raw = fs.readFileSync(dbPath, "utf8");
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const writeNotes = (notes: StoredNote[]) => {
    ensureDirs();
    fs.writeFileSync(dbPath, JSON.stringify(notes, null, 2), "utf8");
  };

  const readFolders = (): string[] => {
    try {
      const raw = fs.readFileSync(foldersPath, "utf8");
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string" && x.trim()) : [];
      return list.includes("Genel") ? list : ["Genel", ...list];
    } catch {
      return ["Genel"];
    }
  };

  const writeFolders = (folders: string[]) => {
    ensureDirs();
    const unique = Array.from(new Set(["Genel", ...folders.map((f) => f.trim()).filter(Boolean)]));
    fs.writeFileSync(foldersPath, JSON.stringify(unique, null, 2), "utf8");
    return unique;
  };

  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = (req.url ?? "").split("?")[0];
    if (!url.startsWith("/api/notes")) {
      next();
      return;
    }

    if (req.method === "GET" && url.startsWith("/api/notes/images/")) {
      const file = path.basename(decodeURIComponent(url.slice("/api/notes/images/".length)));
      const full = path.join(imagesDir, file);
      if (!fs.existsSync(full)) {
        res.statusCode = 404;
        res.end("Not found");
        return;
      }
      const ext = path.extname(file).toLowerCase();
      const mime =
        ext === ".jpg" || ext === ".jpeg"
          ? "image/jpeg"
          : ext === ".webp"
            ? "image/webp"
            : ext === ".gif"
              ? "image/gif"
              : "image/png";
      res.setHeader("Content-Type", mime);
      fs.createReadStream(full).pipe(res);
      return;
    }

    if (req.method === "GET" && url === "/api/notes/folders") {
      sendJson(res, 200, readFolders());
      return;
    }

    if (req.method === "POST" && url === "/api/notes/folders") {
      try {
        const body = JSON.parse(await readBody(req, 16 * 1024));
        const name = typeof body.name === "string" ? body.name.trim().slice(0, 40) : "";
        if (!name) {
          sendJson(res, 400, { error: "Klasör adı boş olamaz" });
          return;
        }
        const next = writeFolders([...readFolders(), name]);
        sendJson(res, 201, next);
      } catch (e: any) {
        sendJson(res, 500, { error: e?.message ?? "Klasör eklenemedi" });
      }
      return;
    }

    if (req.method === "DELETE" && url.startsWith("/api/notes/folders/")) {
      const name = decodeURIComponent(url.slice("/api/notes/folders/".length));
      if (!name || name === "Genel") {
        sendJson(res, 400, { error: "Genel klasörü silinemez" });
        return;
      }
      const next = writeFolders(readFolders().filter((f) => f !== name));
      const notes = readNotes().map((n) => (n.folder === name ? { ...n, folder: "Genel" } : n));
      writeNotes(notes);
      sendJson(res, 200, next);
      return;
    }

    if (req.method === "GET" && url === "/api/notes") {
      sendJson(res, 200, readNotes());
      return;
    }

    if (req.method === "POST" && url === "/api/notes") {
      try {
        const body = JSON.parse(await readBody(req));
        const text = typeof body.text === "string" ? body.text.trim() : "";
        const imageDataUrl = typeof body.imageDataUrl === "string" ? body.imageDataUrl : "";
        if (!text && !imageDataUrl) {
          sendJson(res, 400, { error: "Empty note" });
          return;
        }
        ensureDirs();
        const id = crypto.randomUUID();
        let image: string | undefined;
        if (imageDataUrl.startsWith("data:image/")) {
          const match = imageDataUrl.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,(.+)$/i);
          if (match) {
            const ext = match[1].toLowerCase() === "jpeg" ? "jpg" : match[1].toLowerCase();
            const filename = `${id}.${ext}`;
            fs.writeFileSync(path.join(imagesDir, filename), Buffer.from(match[2], "base64"));
            image = filename;
          }
        }
        const folder = typeof body.folder === "string" && body.folder.trim() ? body.folder.trim() : "Genel";
        writeFolders([...readFolders(), folder]);
        const note: StoredNote = {
          id,
          text,
          image,
          folder,
          symbol: typeof body.symbol === "string" ? body.symbol : undefined,
          market: typeof body.market === "string" ? body.market : undefined,
          interval: typeof body.interval === "string" ? body.interval : undefined,
          createdAt: Date.now(),
        };
        const notes = [...readNotes(), note];
        writeNotes(notes);
        sendJson(res, 201, note);
      } catch (e: any) {
        sendJson(res, 500, { error: e?.message ?? "Save failed" });
      }
      return;
    }

    if (req.method === "DELETE" && url.startsWith("/api/notes/")) {
      const id = decodeURIComponent(url.slice("/api/notes/".length));
      const notes = readNotes();
      const target = notes.find((n) => n.id === id);
      if (!target) {
        sendJson(res, 404, { error: "Not found" });
        return;
      }
      if (target.image) {
        const imgPath = path.join(imagesDir, path.basename(target.image));
        if (fs.existsSync(imgPath)) fs.unlinkSync(imgPath);
      }
      writeNotes(notes.filter((n) => n.id !== id));
      sendJson(res, 200, { ok: true });
      return;
    }

    sendJson(res, 405, { error: "Method not allowed" });
  };
}

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function showWindowsToast(title: string, body: string) {
  if (process.platform !== "win32") return;
  const safeTitle = xmlEscape(title);
  const safeBody = xmlEscape(body);
  const ps = [
    "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null",
    "[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null",
    "$xml = New-Object Windows.Data.Xml.Dom.XmlDocument",
    `$xml.LoadXml('<toast><visual><binding template="ToastGeneric"><text>${safeTitle}</text><text>${safeBody}</text></binding></visual></toast>')`,
    "$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)",
    "[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe').Show($toast)",
  ].join("; ");
  const encoded = Buffer.from(ps, "utf16le").toString("base64");
  const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], {
    stdio: "ignore",
    windowsHide: true,
  });
  child.unref();
}

function createNotifyMiddleware() {
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = (req.url ?? "").split("?")[0];
    if (req.method === "POST" && url === "/api/notify") {
      try {
        const body = JSON.parse(await readBody(req, 64 * 1024));
        const title = typeof body.title === "string" ? body.title : "Binance Grafik";
        const msg = typeof body.body === "string" ? body.body : "";
        showWindowsToast(title, msg);
        sendJson(res, 200, { ok: true });
      } catch {
        sendJson(res, 400, { error: "Bad request" });
      }
      return;
    }
    next();
  };
}

function localNotesPlugin(): Plugin {
  return {
    name: "local-notes-api",
    configureServer(server) {
      server.middlewares.use(createNotesMiddleware(server.config.root));
      server.middlewares.use(createNotifyMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(createNotesMiddleware(server.config.root));
      server.middlewares.use(createNotifyMiddleware());
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  // Electron prod'da index.html file:// ile açıldığı için asset yolları göreli olmalı
  base: "./",
  plugins: [react(), localNotesPlugin()],
});
