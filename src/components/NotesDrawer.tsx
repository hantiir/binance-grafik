import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, Folder, FolderPlus, ImagePlus, MessageSquare, Send, Trash2, X } from "lucide-react";
import type { Market } from "../lib/binance";
import {
  createFolder,
  createNote,
  deleteFolder,
  deleteNote,
  listFolders,
  listNotes,
  noteImageUrl,
  type NoteItem,
} from "../lib/notesApi";

type Props = {
  open: boolean;
  onToggle: () => void;
  symbol: string;
  market: Market;
  interval: string;
  onCaptureChart: () => string | null;
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function NotesDrawer({ open, onToggle, symbol, market, interval, onCaptureChart }: Props) {
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [folders, setFolders] = useState<string[]>(["Genel"]);
  const [activeFolder, setActiveFolder] = useState("Genel");
  const [addingFolder, setAddingFolder] = useState(false);
  const [folderInput, setFolderInput] = useState("");
  const [text, setText] = useState("");
  const [pendingImg, setPendingImg] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<"all" | "symbol">("all");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    Promise.all([listNotes(), listFolders()])
      .then(([n, f]) => {
        setNotes(n);
        setFolders(f);
      })
      .catch(() => setErr("Yerel not sunucusuna bağlanılamadı"));
  }, []);

  const visibleNotes = useMemo(() => {
    return notes.filter((n) => {
      const folder = n.folder || "Genel";
      if (folder !== activeFolder) return false;
      if (filterMode === "symbol" && n.symbol !== symbol) return false;
      return true;
    });
  }, [notes, activeFolder, filterMode, symbol]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [open, visibleNotes.length, activeFolder]);

  const submitFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = folderInput.trim();
    if (!name) return;
    setErr(null);
    try {
      const next = await createFolder(name);
      setFolders(next);
      setActiveFolder(name);
      setFolderInput("");
      setAddingFolder(false);
    } catch (ex: any) {
      setErr(ex?.message ?? "Klasör oluşturulamadı");
    }
  };

  const removeFolder = async (name: string) => {
    if (name === "Genel") return;
    setErr(null);
    try {
      const next = await deleteFolder(name);
      setFolders(next);
      setNotes((prev) => prev.map((n) => (n.folder === name ? { ...n, folder: "Genel" } : n)));
      if (activeFolder === name) setActiveFolder("Genel");
    } catch (ex: any) {
      setErr(ex?.message ?? "Klasör silinemedi");
    }
  };

  const send = async () => {
    if (saving) return;
    const trimmed = text.trim();
    if (!trimmed && !pendingImg) return;
    setSaving(true);
    setErr(null);
    try {
      const created = await createNote({
        text: trimmed,
        imageDataUrl: pendingImg ?? undefined,
        folder: activeFolder,
        symbol,
        market: market === "futures" ? "Vadeli" : "Spot",
        interval,
      });
      setNotes((prev) => [...prev, created]);
      setText("");
      setPendingImg(null);
    } catch (e: any) {
      setErr(e?.message ?? "Kaydedilemedi");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await deleteNote(id);
      setNotes((prev) => prev.filter((n) => n.id !== id));
    } catch (e: any) {
      setErr(e?.message ?? "Silinemedi");
    }
  };

  const handleFiles = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file || !file.type.startsWith("image/")) return;
    const dataUrl = await readFileAsDataUrl(file);
    setPendingImg(dataUrl);
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData.items);
    const imgItem = items.find((it) => it.type.startsWith("image/"));
    if (!imgItem) return;
    const file = imgItem.getAsFile();
    if (!file) return;
    e.preventDefault();
    const dataUrl = await readFileAsDataUrl(file);
    setPendingImg(dataUrl);
  };

  const captureFromChart = () => {
    const url = onCaptureChart();
    if (url) setPendingImg(url);
  };

  return (
    <>
      {!open && (
        <button className="notes-fab" onClick={onToggle} title="Notlar ve ekran görüntüleri">
          <MessageSquare size={16} />
          <span>Notlar</span>
          {notes.length > 0 && <span className="notes-badge">{notes.length}</span>}
        </button>
      )}

      {open && (
        <section
          className="notes-drawer"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleFiles(e.dataTransfer.files);
          }}
        >
          <header className="notes-head">
            <div className="notes-title">
              <MessageSquare size={15} />
              <b>İşlem Günlüğü</b>
            </div>
            <div className="notes-filter">
              <button
                className={filterMode === "all" ? "on" : ""}
                onClick={() => setFilterMode("all")}
              >
                Tümü
              </button>
              <button
                className={filterMode === "symbol" ? "on" : ""}
                onClick={() => setFilterMode("symbol")}
              >
                {symbol}
              </button>
            </div>
            <button className="icon-btn" onClick={onToggle} title="Kapat">
              <X size={15} />
            </button>
          </header>

          <div className="folder-bar">
            <div className="folder-tabs">
              {folders.map((f) => (
                <div key={f} className={"folder-pill" + (activeFolder === f ? " on" : "")}>
                  <button type="button" onClick={() => setActiveFolder(f)}>
                    <Folder size={11} />
                    <span>{f}</span>
                  </button>
                  {f !== "Genel" && (
                    <button
                      type="button"
                      className="folder-del"
                      title="Klasörü sil (notlar Genel'e taşınır)"
                      onClick={() => removeFolder(f)}
                    >
                      <X size={10} />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button
              type="button"
              className="icon-btn"
              title="Yeni klasör ekle"
              onClick={() => setAddingFolder((v) => !v)}
            >
              <FolderPlus size={14} />
            </button>
          </div>

          {addingFolder && (
            <form className="folder-form" onSubmit={submitFolder}>
              <input
                autoFocus
                placeholder="Yeni klasör adı (örn. BTC Setup)"
                value={folderInput}
                onChange={(e) => setFolderInput(e.target.value)}
              />
              <button type="submit" className="btn">
                Ekle
              </button>
            </form>
          )}

          {err && <div className="notes-err">{err}</div>}

          <div className="notes-body" ref={listRef}>
            {visibleNotes.map((n) => (
              <div key={n.id} className="note-bubble">
                <div className="note-meta">
                  <span className="note-tags">
                    {n.symbol && <b>{n.symbol}</b>}
                    {n.market && <span>{n.market}</span>}
                    {n.interval && <span>{n.interval}</span>}
                  </span>
                  <span className="note-time">
                    {new Date(n.createdAt).toLocaleString("tr-TR", {
                      day: "2-digit",
                      month: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                  <button className="note-del" title="Sil (diskten kaldır)" onClick={() => remove(n.id)}>
                    <Trash2 size={12} />
                  </button>
                </div>
                {n.image && (
                  <img
                    className="note-img"
                    src={noteImageUrl(n.image)}
                    alt="Ekran görüntüsü"
                    onClick={() => setPreviewUrl(noteImageUrl(n.image!))}
                  />
                )}
                {n.text && <p className="note-text">{n.text}</p>}
              </div>
            ))}
            {visibleNotes.length === 0 && (
              <div className="empty">
                &quot;{activeFolder}&quot; klasöründe not yok. Metin yazın, Ctrl+V ile SS yapıştırın veya grafikten görüntü ekleyin.
              </div>
            )}
          </div>

          {pendingImg && (
            <div className="notes-pending">
              <img src={pendingImg} alt="Önizleme" />
              <button className="icon-btn" onClick={() => setPendingImg(null)} title="Görseli kaldır">
                <X size={14} />
              </button>
            </div>
          )}

          <div className="notes-input">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                handleFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <button className="icon-btn" title="Grafikten SS al ve ekle" onClick={captureFromChart}>
              <Camera size={15} />
            </button>
            <button className="icon-btn" title="Görsel seç" onClick={() => fileRef.current?.click()}>
              <ImagePlus size={15} />
            </button>
            <textarea
              rows={2}
              placeholder={`${activeFolder} klasörüne not yaz veya Ctrl+V ile SS yapıştır...`}
              value={text}
              onPaste={handlePaste}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
            />
            <button
              className="btn notes-send"
              disabled={saving || (!text.trim() && !pendingImg)}
              onClick={send}
              title="Gönder"
            >
              <Send size={14} />
            </button>
          </div>
        </section>
      )}

      {previewUrl && (
        <div className="modal-backdrop" onClick={() => setPreviewUrl(null)}>
          <div className="lightbox" onClick={(e) => e.stopPropagation()}>
            <button className="lightbox-close" onClick={() => setPreviewUrl(null)}>
              <X size={18} />
            </button>
            <img src={previewUrl} alt="Tam boyut" />
          </div>
        </div>
      )}
    </>
  );
}
