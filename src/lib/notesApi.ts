// Electron prod'da dist/index.html file:// olarak yüklenir.
// Bu durumda Vite middleware yok; API yerleşik sunucudan (port 37391) gelir.
const API_BASE = window.location.protocol === "file:"
  ? "http://127.0.0.1:37391"
  : "";

export type NoteItem = {
  id: string;
  text: string;
  image?: string;
  folder?: string;
  symbol?: string;
  market?: string;
  interval?: string;
  createdAt: number;
};

export async function listNotes(): Promise<NoteItem[]> {
  const res = await fetch(`${API_BASE}/api/notes`);
  if (!res.ok) throw new Error("Notlar alınamadı");
  return res.json();
}

export async function createNote(payload: {
  text: string;
  imageDataUrl?: string;
  folder?: string;
  symbol?: string;
  market?: string;
  interval?: string;
}): Promise<NoteItem> {
  const res = await fetch(`${API_BASE}/api/notes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error("Not kaydedilemedi");
  return res.json();
}

export async function deleteNote(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/notes/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!res.ok) throw new Error("Not silinemedi");
}

export async function listFolders(): Promise<string[]> {
  const res = await fetch(`${API_BASE}/api/notes/folders`);
  if (!res.ok) throw new Error("Klasörler alınamadı");
  return res.json();
}

export async function createFolder(name: string): Promise<string[]> {
  const res = await fetch(`${API_BASE}/api/notes/folders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  if (!res.ok) throw new Error("Klasör oluşturulamadı");
  return res.json();
}

export async function deleteFolder(name: string): Promise<string[]> {
  const res = await fetch(`${API_BASE}/api/notes/folders/${encodeURIComponent(name)}`, { method: "DELETE" });
  if (!res.ok) throw new Error("Klasör silinemedi");
  return res.json();
}

export const noteImageUrl = (filename: string) =>
  `${API_BASE}/api/notes/images/${encodeURIComponent(filename)}`;

export async function sendWindowsNotification(title: string, body: string): Promise<void> {
  await fetch(`${API_BASE}/api/notify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, body }),
  }).catch(() => {});
}
