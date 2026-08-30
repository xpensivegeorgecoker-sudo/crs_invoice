import { Suspense } from "react";
import LoginForm from "@/components/LoginForm";

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen grid place-items-center p-6">
          <p className="text-ink-3 text-[13px]">Loading…</p>
        </main>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
