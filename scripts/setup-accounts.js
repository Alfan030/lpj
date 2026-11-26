"use strict";

const { createClient } = require("@supabase/supabase-js");
const path = require("path");
const fs = require("fs");

const envPath = path.resolve(process.cwd(), ".env.local");
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = (match[2] || "").trim();
    }
  }
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey =
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local"
  );
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function createAccounts() {
  const accounts = [
    { email: "admin@lpj.co.id", password: "password123", role: "admin" },
    { email: "finance@lpj.co.id", password: "password123", role: "finance" },
  ];

  for (const acc of accounts) {
    console.log(`Creating user ${acc.email}...`);
    const { data: authData, error: authError } =
      await supabase.auth.admin.createUser({
        email: acc.email,
        password: acc.password,
        email_confirm: true,
        user_metadata: { role: acc.role },
      });

    if (authError) {
      console.error(`Error creating ${acc.email}:`, authError.message);
      continue;
    }

    const userId = authData.user.id;
    const { error: roleError } = await supabase
      .from("user_roles")
      .upsert({ user_id: userId, role: acc.role }, { onConflict: "user_id" });

    if (roleError) {
      console.error(`Error assigning role for ${acc.email}:`, roleError.message);
    } else {
      console.log(`Configured ${acc.email} as ${acc.role}`);
    }
  }
}

createAccounts();
