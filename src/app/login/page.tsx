import { isSupabaseConfigured } from "@/lib/env";
import { LoginForm } from "@/components/auth/LoginForm";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const configured = isSupabaseConfigured();

  return (
    <main className="flex min-h-screen items-center justify-center bg-obsidian px-4 py-10">
      <div className="surface-card relative w-full max-w-md overflow-hidden rounded-3xl p-6 shadow-2xl sm:p-8">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-prussian/45 via-prussian/10 to-transparent" />
        <div className="relative">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-gold/35 bg-gradient-to-br from-prussian to-obsidian text-base font-bold text-gold shadow-sm">
              W
            </div>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-ink-primary">
                Wealth Investor
              </h1>
              <p className="text-xs text-ink-secondary">
                ลงชื่อเข้าใช้เพื่อซิงค์พอร์ตและธุรกรรมทุกอุปกรณ์
              </p>
            </div>
          </div>

          <LoginForm nextPath={next} supabaseConfigured={configured} />
        </div>
      </div>
    </main>
  );
}
