// Private TV link: one secret token per club (migration 0010_tv_link.sql).
// Uses the secret key. Only Admins get or reset the link (lib/session.ts).
import "server-only";
import { randomBytes } from "node:crypto";
import { serviceDb } from "./supabase";
import type { Organization } from "./db";

const db = () => serviceDb();
const newTvToken = () => randomBytes(16).toString("base64url"); // 22 characters, can't be guessed

/** The club's TV token, made the first time it's asked for. Null if migration 0010 isn't run yet. */
export async function getTvToken(orgId: string, create = true): Promise<string | null> {
  const { data, error } = await db().from("organizations").select("tv_token").eq("id", orgId).maybeSingle();
  if (error) return null;
  if (data?.tv_token) return data.tv_token as string;
  return create ? resetTvToken(orgId) : null;
}

/** A new link. The old one stops working at once. */
export async function resetTvToken(orgId: string): Promise<string | null> {
  const token = newTvToken();
  const { error } = await db().from("organizations").update({ tv_token: token }).eq("id", orgId);
  return error ? null : token;
}

/** The club a TV link belongs to, or null for a wrong or old link. */
export async function getOrgByTvToken(token: string): Promise<Organization | null> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const { data, error } = await db().from("organizations").select("*").eq("tv_token", token).maybeSingle();
  return error ? null : (data as Organization | null);
}
