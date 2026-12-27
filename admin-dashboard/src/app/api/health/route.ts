import { NextResponse } from "next/server";

import { isSupabaseConfigured } from "@/lib/supabase/env";

export async function GET() {
  return NextResponse.json(
    {
      status: "ok",
      app: "bidal-admin-dashboard",
      supabaseConfigured: isSupabaseConfigured(),
    },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}
