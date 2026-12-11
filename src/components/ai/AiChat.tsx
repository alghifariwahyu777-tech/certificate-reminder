"use client";

import { useEffect, useRef, useState } from "react";
import { Send, Sparkles, ShieldCheck, RotateCcw } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

type Msg = { role: "user" | "assistant"; content: string; error?: boolean };

const EXAMPLES = [
  "Project mana saja yang kritis, dan apa penyebabnya?",
  "Project yang tertinggal lebih dari 10% dari target",
  "Sertifikasi personil yang habis dalam 60 hari",
  "Alat yang kalibrasinya habis bulan ini",
  "Tugas Keuangan yang mendesak",
];

/** Tanya-jawab data. Riwayat hanya ada di halaman ini; tertutup saat halaman ditinggalkan. */
export function AiChat({ dailyLimit }: { dailyLimit: number }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs, busy]);

  async function ask(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    const next: Msg[] = [...msgs, { role: "user", content: question }];
    setMsgs(next);
    setQ("");
    setBusy(true);
    try {
      const r = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next.filter((m) => !m.error).map(({ role, content }) => ({ role, content })) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setMsgs([...next, { role: "assistant", content: d.message || "Asisten AI gagal menjawab.", error: true }]);
      else {
        setMsgs([...next, { role: "assistant", content: d.answer }]);
        if (typeof d.remaining === "number") setRemaining(d.remaining);
      }
    } catch {
      setMsgs([...next, { role: "assistant", content: "Tidak dapat terhubung ke server.", error: true }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-xl border border-line bg-white p-4 text-[13px] text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
        <p>
          Asisten hanya <strong>membaca</strong> data yang boleh Anda lihat (sesuai peran dan cabang) dan tidak dapat mengubah apa pun. Gaji, NPWP, NIK, rekening, telepon,
          dan email tidak dikirim ke AI. Jawaban AI bisa keliru, jadi periksa kembali angka penting di halaman terkait. {dailyLimit > 0 ? (
            <>
              Batas {dailyLimit} pertanyaan per hari{remaining !== null ? `, sisa ${Math.max(0, remaining)} hari ini` : ""}.
            </>
          ) : (
            "Tanpa batas harian."
          )}
        </p>
      </div>

      <Card className="flex min-h-[420px] flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {msgs.length === 0 && (
            <div className="py-6 text-center">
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
                  "max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
                  m.role === "user"
                    ? "bg-brand-blueDark text-white"
                    : m.error
                      ? "border border-signal-expiredBorder bg-signal-expiredBg text-signal-expired"
                      : "border border-line bg-slate-50 text-ink dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                )}
              >
                {m.content}
              </div>
            </div>
          ))}
          {busy && <p className="text-sm text-slate-500">Asisten sedang membaca data...</p>}
          <div ref={endRef} />
        </div>
        <form
          className="flex items-end gap-2 border-t border-line p-3 dark:border-slate-700"
          onSubmit={(e) => {
            e.preventDefault();
            ask(q);
          }}
        >
          <textarea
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
            placeholder="Tulis pertanyaan. Enter untuk kirim, Shift+Enter untuk baris baru."
            className="min-h-[44px] flex-1 resize-none rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          {msgs.length > 0 && (
            <Button type="button" variant="ghost" onClick={() => setMsgs([])} title="Mulai percakapan baru" aria-label="Mulai percakapan baru">
              <RotateCcw className="h-4 w-4" />
            </Button>
          )}
          <Button type="submit" disabled={busy || !q.trim()}>
            <Send className="h-4 w-4" />
            Kirim
          </Button>
        </form>
      </Card>
    </div>
  );
}
