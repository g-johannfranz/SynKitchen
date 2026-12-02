import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { strongPassword, requiredEmail } from "../lib/validation.js";

if (process.env.NODE_ENV === "production") {
    throw new Error("Development test accounts cannot be seeded in production.");
}
if (process.env.ALLOW_DEMO_SEEDS !== "true") {
    throw new Error("Set ALLOW_DEMO_SEEDS=true to enable the development seed.");
}

const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY first.");
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
        autoRefreshToken: false,
        persistSession: false,
    },
});

const testAccounts = [
    {
        role: "admin",
        email: requiredEmail(process.env.SEED_ADMIN_EMAIL, "Seed Admin email"),
        password: strongPassword(
            process.env.SEED_ADMIN_PASSWORD,
            "Seed Admin password",
        ),
        employeeCode: "ADM-001",
        fullName: "Jordan Santos",
    },
    {
        role: "employee",
        email: requiredEmail(
            process.env.SEED_EMPLOYEE_EMAIL,
            "Seed Employee email",
        ),
        password: strongPassword(
            process.env.SEED_EMPLOYEE_PASSWORD,
            "Seed Employee password",
        ),
        employeeCode: "EMP-101",
        fullName: "Alex Rivera",
    },
];

const { data: userList, error: listError } =
    await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
if (listError) {
    throw new Error(`Could not list existing test accounts: ${listError.message}`);
}

for (const account of testAccounts) {
    const existing = userList.users.find(
        (user) => user.email?.toLowerCase() === account.email,
    );
    const userResult = existing
        ? await supabase.auth.admin.updateUserById(existing.id, {
              password: account.password,
              email_confirm: true,
              user_metadata: { full_name: account.fullName },
          })
        : await supabase.auth.admin.createUser({
              email: account.email,
              password: account.password,
              email_confirm: true,
              user_metadata: { full_name: account.fullName },
          });

    if (userResult.error || !userResult.data.user) {
        throw new Error(
            `Could not seed ${account.role} account: ${userResult.error?.message || "User record missing."}`,
        );
    }

    const { error: profileError } = await supabase
        .from("profiles")
        .upsert(
            {
                id: userResult.data.user.id,
                employee_code: account.employeeCode,
                role: account.role,
                full_name: account.fullName,
                email: account.email,
                is_active: true,
            },
            { onConflict: "id" },
        );

    if (profileError) {
        throw new Error(
            `Could not set ${account.role} role: ${profileError.message}`,
        );
    }

    console.log(`Seeded ${account.role}: ${account.email} (${account.employeeCode})`);
}

console.log("These development accounts are for local testing only.");
