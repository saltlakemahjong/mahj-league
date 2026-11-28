import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing ${name}. Add it to .env.local (see .env.example).`);
  return v;
}

export const supabaseUrl = () => env("NEXT_PUBLIC_SUPABASE_URL");
export const publishableKey = () => env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");

let service: SupabaseClient | null = null;

/**
 * Server-only client with the secret key. It bypasses Row Level Security, so
 * every query in lib/db.ts MUST filter by organization_id itself.
 * Never import this from a client component.
 */
export function serviceDb(): SupabaseClient {
  service ??= createClient(supabaseUrl(), env("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return service;
}

/** Cookie-based client for Admin sign-in (Supabase Auth). */
export async function authClient() {
  const jar = await cookies();
  return createServerClient(supabaseUrl(), publishableKey(), {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => {
        try {
          for (const c of list) jar.set(c.name, c.value, c.options);
        } catch {
          // Called from a Server Component: proxy.ts refreshes cookies instead.
        }
      },
    },
  });
}
