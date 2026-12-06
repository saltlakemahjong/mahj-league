// Sets a new password for an Admin or Team member login, typed by you (hidden as you type).
// For when someone can't sign in and no email can be sent.
// (Club Admins can also do this on Club settings; the Platform Owner console too.)
//
// Run:  node scripts/reset-login-password.ts            (asks for the email)
//       node scripts/reset-login-password.ts you@club.com

import { createInterface } from "node:readline";
import { createClient } from "@supabase/supabase-js";

process.loadEnvFile(".env.local");
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function ask(question: string, hidden = false): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      // Print the question, then hide what's typed.
      (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => {
        if (s.includes(question)) process.stdout.write(s);
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(answer.trim());
    });
  });
}

const email = (process.argv[2] ?? await ask("Login email (Admin or Team member): ")).toLowerCase();
let user = null;
for (let page = 1; !user; page++) {
  const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
  if (error) throw new Error(error.message);
  user = data.users.find((u) => u.email?.toLowerCase() === email) ?? null;
  if (data.users.length < 200) break;
}
if (!user) {
  console.log(`No login found for ${email}. Check the spelling.`);
  process.exit(1);
}

const pw = await ask("New password (at least 8 characters, hidden): ", true);
if (pw.length < 8) {
  console.log("Too short. Nothing was changed.");
  process.exit(1);
}
if ((await ask("Type it again: ", true)) !== pw) {
  console.log("The two didn't match. Nothing was changed.");
  process.exit(1);
}
const { error } = await db.auth.admin.updateUserById(user.id, { password: pw });
if (error) {
  console.log(`Couldn't change it: ${error.message}`);
  process.exit(1);
}
console.log(`Done. Sign in at /admin/login with ${email} and the new password.`);
