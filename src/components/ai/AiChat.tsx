"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Send, Sparkles, ShieldCheck, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { RichText } from "@/components/ai/RichText";

type Msg = { role: "user" | "assistant"; content: string; error?: boolean; at?: number };

const EXAMPLES = [
  "Project mana saja yang kritis, dan apa penyebabnya?",
  "Project yang tertinggal lebih dari 10% dari target",
  "Sertifikasi personil yang habis dalam 60 hari",
  "Alat yang kalibrasinya habis bulan ini",
  "Tugas Keuangan yang mendesak",
];

/*
 * Riwayat percakapan disimpan di browser pengguna (localStorage), terpisah per akun,
 * maksimal 60 pesan dan 30 hari. Tidak disimpan di server. Halaman Asisten AI dan
 * tombol AI melayang memakai riwayat yang sama.
 */
const MAX_MSGS = 60;
const MAX_AGE = 30 * 86_400_000;
const EVENT = "simpro-ai-history";
const storeKey = (userId: string) => `simpro-ai-chat:${userId}`;

function load(userId: string): Msg[] {
  try {
    const raw = localStorage.getItem(storeKey(userId));
    const list = raw ? (JSON.parse(raw) as Msg[]) : [];
    const cutoff = Date.now() - MAX_AGE;
    return Array.isArray(list) ? list.filter((m) => m && typeof m.content === "string" && (m.at ?? Date.now()) >= cutoff).slice(-MAX_MSGS) : [];
  } catch {
    return [];
  }
}

function save(userId: string, msgs: Msg[]) {
  try {
    if (msgs.length) localStorage.setItem(storeKey(userId), JSON.stringify(msgs.slice(-MAX_MSGS)));
    else localStorage.removeItem(storeKey(userId));
  } catch {
    /* penyimpanan browser tidak tersedia: riwayat hanya selama halaman terbuka */
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: userId }));
}

/** Riwayat bersama untuk semua tampilan chat di tab ini dan tab lain. */
function useHistory(userId: string) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  useEffect(() => {
    setMsgs(load(userId));
    const sync = () => setMsgs(load(userId));
    const onStorage = (e: StorageEvent) => e.key === storeKey(userId) && sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, [userId]);
  const update = useCallback(
    (next: Msg[]) => {
      setMsgs(next);
      save(userId, next);
    },
    [userId]
  );
  return [msgs, update] as const;
}

/** Tanya-jawab data. `compact` dipakai di panel melayang. */
export function AiChat({ userId, dailyLimit, compact = false }: { userId: string; dailyLimit: number; compact?: boolean }) {
  const [msgs, setMsgs] = useHistory(userId);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  // teks jawaban yang sedang ditulis AI (belum masuk riwayat)
  const [pending, setPending] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs, busy, pending]);

  useEffect(() => {
    if (compact) inputRef.current?.focus();
  }, [compact]);

  async function ask(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    const next: Msg[] = [...msgs, { role: "user", content: question, at: Date.now() }];
    setMsgs(next);
    setQ("");
    setBusy(true);
    try {
      const r = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next.filter((m) => !m.error).map(({ role, content }) => ({ role, content })) }),
      });
      const isStream = (r.headers.get("content-type") || "").includes("ndjson");
      if (!r.ok || !isStream || !r.body) {
        const d = await r.json().catch(() => ({}));
        const fallback =
          r.status === 504
            ? "Asisten AI terlalu lama berpikir dan waktunya habis. Coba pertanyaan yang lebih spesifik."
            : `Asisten AI gagal menjawab (kode ${r.status}). Coba lagi sebentar lagi.`;
        setMsgs([...next, { role: "assistant", content: d.message || d.answer || fallback, error: !r.ok, at: Date.now() }]);
        return;
      }
      // jawaban bertahap: tampilkan teks sambil AI menulis
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let text = "";
      let error: string | null = null;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i: number;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i);
          buf = buf.slice(i + 1);
          if (!line.trim()) continue;
          try {
            const ev = JSON.parse(line) as { t: string; text?: string; message?: string; remaining?: number | null };
            if (ev.t === "delta" && ev.text) {
              text += ev.text;
              setPending(text);
            } else if (ev.t === "done" && typeof ev.remaining === "number") setRemaining(ev.remaining);
            else if (ev.t === "error") error = ev.message || "Asisten AI gagal menjawab.";
          } catch {
            /* baris tidak lengkap */
          }
        }
      }
      if (error && !text) setMsgs([...next, { role: "assistant", content: error, error: true, at: Date.now() }]);
      else setMsgs([...next, { role: "assistant", content: text || error || "Asisten AI tidak memberi jawaban. Coba lagi.", error: !text, at: Date.now() }]);
    } catch {
      setMsgs([...next, { role: "assistant", content: "Koneksi terputus sebelum jawaban selesai. Coba lagi.", error: true, at: Date.now() }]);
    } finally {
      setPending(null);
      setBusy(false);
    }
  }

  const limitText = dailyLimit > 0 ? `Batas ${dailyLimit} pertanyaan per hari${remaining !== null ? `, sisa ${Math.max(0, remaining)} hari ini` : ""}.` : "Tanpa batas harian.";

  const body = (
    <>
      <div className={cn("flex-1 space-y-4 overflow-y-auto", compact ? "p-4" : "p-5")}>
        {msgs.length === 0 && (
          <div className={cn("text-center", compact ? "py-3" : "py-6")}>
            <Sparkles className="mx-auto h-8 w-8 text-accent" />
            <p className="mt-2 text-sm font-medium text-ink dark:text-slate-100">Tanyakan sesuatu tentang data SIMPRO</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {EXAMPLES.map((e) => (
                <button key={e} type="button" onClick={() => ask(e)} className="rounded-full border border-line px-3 py-1.5 text-[13px] text-slate-600 hover:border-accent hover:text-accent dark:border-slate-700 dark:text-slate-300">
                  {e}
                </button>
              ))}
            </div>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
            <div
              className={cn(
                "max-w-[90%] break-words rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
                m.role === "user" && "whitespace-pre-wrap",
                m.role === "user"
                  ? "bg-brand-blueDark text-white"
                  : m.error
                    ? "border border-signal-expiredBorder bg-signal-expiredBg text-signal-expired"
                    : "border border-line bg-slate-50 text-ink dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              )}
            >
              {m.role === "assistant" && !m.error ? <RichText text={m.content} /> : m.content}
            </div>
          </div>
        ))}
        {busy && pending && (
          <div className="flex justify-start">
            <div className="max-w-[90%] break-words rounded-2xl border border-line bg-slate-50 px-4 py-2.5 text-sm leading-relaxed text-ink dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
              <RichText text={pending} />
              <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse rounded-sm bg-accent align-middle" aria-hidden />
            </div>
          </div>
        )}
        {busy && !pending && (
          <p className="flex items-center gap-2 text-sm text-slate-500">
            <span className="inline-flex gap-1" aria-hidden>
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent [animation-delay:-0.3s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent [animation-delay:-0.15s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent" />
            </span>
            Asisten sedang membaca data...
          </p>
        )}
        <div ref={endRef} />
      </div>
      {msgs.length > 0 && (
        // pertanyaan cepat tetap tersedia setelah percakapan dimulai
        <div className="flex gap-2 overflow-x-auto border-t border-line px-3 pt-2.5 pb-0.5 [scrollbar-width:thin] dark:border-slate-700" aria-label="Pertanyaan cepat">
          {EXAMPLES.map((e) => (
            <button
              key={e}
              type="button"
              disabled={busy}
              onClick={() => ask(e)}
              className="shrink-0 whitespace-nowrap rounded-full border border-line px-3 py-1 text-[12.5px] text-slate-600 hover:border-accent hover:text-accent disabled:opacity-50 dark:border-slate-700 dark:text-slate-300"
            >
              {e}
            </button>
          ))}
        </div>
      )}
      <form
        className={cn("flex items-end gap-2 p-3", msgs.length === 0 && "border-t border-line dark:border-slate-700")}
        onSubmit={(e) => {
          e.preventDefault();
          ask(q);
        }}
      >
        <textarea
          ref={inputRef}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              ask(q);
            }
          }}
          rows={2}
          maxLength={2000}
          placeholder={compact ? "Tulis pertanyaan..." : "Tulis pertanyaan. Enter untuk kirim, Shift+Enter untuk baris baru."}
          className="min-h-[44px] flex-1 resize-none rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
        <Button type="submit" disabled={busy || !q.trim()} aria-label="Kirim">
          <Send className="h-4 w-4" />
          {!compact && "Kirim"}
        </Button>
      </form>
    </>
  );

  const clearBtn = msgs.length > 0 && (
    <button
      type="button"
      onClick={() => setMsgs([])}
      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-signal-expired dark:hover:bg-slate-800"
      title="Hapus riwayat percakapan di browser ini"
    >
      <Trash2 className="h-3.5 w-3.5" />
      Hapus riwayat
    </button>
  );

  if (compact)
    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2 text-[11.5px] text-slate-500 dark:border-slate-700">
          <span className="min-w-0">Hanya membaca data. {limitText}</span>
          {clearBtn}
        </div>
        {body}
      </div>
    );

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-xl border border-line bg-white p-4 text-[13px] text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
        <p>
          Asisten hanya <strong>membaca</strong> data yang boleh Anda lihat (sesuai peran dan cabang) dan tidak dapat mengubah apa pun. Gaji, NPWP, NIK, rekening, telepon,
          dan email tidak dikirim ke AI. Jawaban AI bisa keliru, jadi periksa kembali angka penting di halaman terkait. {limitText} Riwayat percakapan disimpan di browser
          ini saja (bukan di server), paling lama 30 hari.
        </p>
      </div>

      <Card className="flex min-h-[420px] flex-col">
        {msgs.length > 0 && <div className="flex justify-end border-b border-line px-3 py-1.5 dark:border-slate-700">{clearBtn}</div>}
        {body}
      </Card>
    </div>
  );
}
