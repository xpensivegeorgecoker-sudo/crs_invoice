import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/invoice-config";
import NavLink from "@/components/NavLink";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const roleNames = user.roles.map((r) => ROLE_LABELS[r]).join(", ") || "No role assigned";

  return (
    <div className="grid md:grid-cols-[232px_1fr] min-h-screen">
      <nav className="no-print bg-rail text-rail-ink p-5 md:sticky md:top-0 md:h-screen flex md:flex-col gap-1 flex-wrap items-center md:items-stretch">
        <div className="md:border-b md:border-white/10 md:pb-4 md:mb-3 pr-4 md:pr-0">
          <b className="block text-white font-serif text-base">Voucher Desk</b>
          <span className="block text-[10.5px] uppercase tracking-[0.14em] text-[#6d8092] mt-1">
            CRS Liberia
          </span>
        </div>

        <NavLink href="/">Dashboard</NavLink>
        <NavLink href="/invoices">All invoices</NavLink>
        <NavLink href="/invoices/new">New invoice</NavLink>
        <NavLink href="/lists">Manage lists</NavLink>
      </nav>

      <div className="min-w-0 flex flex-col">
        <header className="no-print flex items-center gap-4 px-7 py-3 border-b border-line bg-surface sticky top-0 z-20 flex-wrap">
          <div className="flex-1 min-w-0">
            <div className="text-[13px] font-semibold truncate">{user.fullName}</div>
            <div className="text-[11px] text-ink-3 truncate">{roleNames}</div>
          </div>
          {user.isAdmin && <span className="pill pill-flight">Administrator</span>}
          <form action="/auth/signout" method="post">
            <button className="btn btn-ghost text-[12px] py-1 px-3">Sign out</button>
          </form>
        </header>

        <main className="p-7 pb-20 max-w-[1180px] w-full">{children}</main>
      </div>
    </div>
  );
}
