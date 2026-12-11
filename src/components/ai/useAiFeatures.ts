"use client";

import { useEffect, useState } from "react";

export type AiFeatures = { DOC_READ: boolean; SUMMARY: boolean; CHAT: boolean };

let cache: Promise<AiFeatures> | null = null;

/** Fitur AI yang aktif untuk pengguna ini; tombol AI hanya tampil bila fiturnya aktif. */
export function useAiFeatures(): AiFeatures {
  const [f, setF] = useState<AiFeatures>({ DOC_READ: false, SUMMARY: false, CHAT: false });
  useEffect(() => {
    cache ??= fetch("/api/ai/status")
      .then((r) => (r.ok ? r.json() : { features: null }))
      .then((d) => d.features ?? { DOC_READ: false, SUMMARY: false, CHAT: false })
      .catch(() => ({ DOC_READ: false, SUMMARY: false, CHAT: false }));
    cache.then(setF);
  }, []);
  return f;
}
