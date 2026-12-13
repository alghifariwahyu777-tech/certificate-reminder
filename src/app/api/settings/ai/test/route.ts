import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getAiSettings, AI_PROVIDER_LABEL } from "@/lib/ai/config";
import { AiError, activeGeminiModel, callAi, textOf } from "@/lib/ai/client";

export const maxDuration = 60;

/** Tes koneksi ke penyedia AI (Administrator). Tidak mengirim data SIMPRO dan tidak dihitung kuota. */
export async function POST() {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const s = await getAiSettings();
  const who = `${AI_PROVIDER_LABEL[s.provider]}, model ${s.model}`;
  if (s.provider === "none") return NextResponse.json({ ok: false, message: "Penyedia AI belum dipasang di server (variabel AI_PROVIDER dan kuncinya)." });
  const started = Date.now();
  try {
    const res = await callAi({ system: "Jawab dengan satu kata saja.", messages: [{ role: "user", content: "Balas dengan kata: SIAP" }], maxTokens: 50 });
    const reply = textOf(res).slice(0, 80);
    const used = s.provider === "gemini" ? activeGeminiModel() ?? s.model : s.model;
    const who = `${AI_PROVIDER_LABEL[s.provider]}, model ${used}`;
    return NextResponse.json({ ok: true, message: `Terhubung ke ${who} dalam ${((Date.now() - started) / 1000).toFixed(1)} detik. Balasan: "${reply || "(kosong)"}".` });
  } catch (e) {
    return NextResponse.json({ ok: false, message: `${who}: ${e instanceof AiError ? e.message : "gagal dihubungi."}` });
  }
}
