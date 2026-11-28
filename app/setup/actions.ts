"use server";

import { redirect } from "next/navigation";
import { createFirstOrganization, hasAnyOrganization } from "@/lib/db";
import { signInAdmin } from "@/lib/session";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function runSetup(form: FormData) {
  if (await hasAnyOrganization()) redirect("/admin/login");
  const email = str(form, "email").toLowerCase();
  const password = String(form.get("password") ?? "");
  const first = str(form, "first_name");
  if (!first || !email) redirect("/setup?error=missing");
  if (password.length < 10) redirect("/setup?error=short");
  if (password !== String(form.get("password2") ?? "")) redirect("/setup?error=mismatch");
  try {
    await createFirstOrganization({ first_name: first, last_name: str(form, "last_name"), email, password });
  } catch (e) {
    redirect(`/setup?error=failed&msg=${encodeURIComponent((e as Error).message)}`);
  }
  await signInAdmin(email, password);
  redirect("/admin/roster");
}
