import { createClient } from "./supabase/server";
import type { StageKey } from "./invoice-config";

export type CurrentUser = {
  id: string;
  email: string;
  fullName: string;
  department: string | null;
  isAdmin: boolean;
  roles: StageKey[];
};

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: profile }, { data: roles }] = await Promise.all([
    supabase.from("profiles").select("full_name, email, department, is_admin").eq("id", user.id).single(),
    supabase.from("user_roles").select("role").eq("user_id", user.id),
  ]);

  return {
    id: user.id,
    email: profile?.email ?? user.email ?? "",
    fullName: profile?.full_name || (user.email ?? "").split("@")[0],
    department: profile?.department ?? null,
    isAdmin: profile?.is_admin ?? false,
    roles: (roles ?? []).map((r) => r.role as StageKey),
  };
}

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in");
  return user;
}

export function hasRole(user: CurrentUser, role: StageKey): boolean {
  return user.isAdmin || user.roles.includes(role);
}
