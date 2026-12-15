"use client";

import { useEffect } from "react";

/**
 * Memberi label kolom pada sel tabel daftar (class "m-cards") agar di ponsel
 * setiap baris tampil sebagai kartu: "Klien ........ PT Contoh". Label diambil
 * dari judul kolom; kolom pertama berisi teks menjadi judul kartu, kolom kotak
 * centang dan kolom aksi tidak diberi label.
 */
export function MobileTableLabels() {
  useEffect(() => {
    let frame = 0;
    const apply = () => {
      frame = 0;
      document.querySelectorAll<HTMLTableElement>("table.m-cards").forEach((table) => {
        const heads = [...table.querySelectorAll<HTMLTableCellElement>("thead tr:first-child th")];
        if (!heads.length) return;
        const kinds = heads.map((th) => {
          if (th.querySelector("input[type=checkbox]")) return "check";
          const text = (th.textContent || "").replace(/\s+/g, " ").trim();
          if (!text || /^aksi$/i.test(text)) return "actions";
          return text;
        });
        const titleIdx = kinds.findIndex((k) => k !== "check" && k !== "actions");
        table.querySelectorAll<HTMLTableRowElement>("tbody tr").forEach((tr) => {
          const cells = [...tr.children] as HTMLTableCellElement[];
          if (cells.length === 1 && cells[0].colSpan > 1) {
            cells[0].classList.add("m-empty");
          } else {
            cells.forEach((td, i) => {
              const k = kinds[i];
              td.classList.remove("m-labeled", "m-title", "m-check", "m-actions");
              if (k === undefined) return;
              if (k === "check") td.classList.add("m-check");
              else if (k === "actions") td.classList.add("m-actions");
              else if (i === titleIdx) td.classList.add("m-title");
              else if ((td.textContent || "").trim() || td.querySelector("svg,span,img,input:not([type=checkbox]),select,textarea")) {
                td.dataset.label = k;
                td.classList.add("m-labeled");
              }
            });
          }
        });
      });
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(apply);
    };
    apply();
    const obs = new MutationObserver(schedule);
    obs.observe(document.body, { childList: true, subtree: true });
    return () => {
      obs.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
