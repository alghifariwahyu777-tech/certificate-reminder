import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { aiAvailability } from "@/lib/ai/config";

/** Fitur AI yang dapat dipakai pengguna ini (untuk menampilkan tombol). */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ features: await aiAvailability(session) });
}
