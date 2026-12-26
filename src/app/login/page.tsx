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
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-obsidian px-4 py-10">
      {/* Subtle Old Money impasto oil backdrop from Asset/Tone */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-20"
        style={{ backgroundImage: "url('/images/login-backdrop.jpg')" }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-obsidian/85 via-obsidian/80 to-obsidian"
      />

      <div className="surface-card relative w-full max-w-md overflow-hidden rounded-3xl p-6 shadow-2xl backdrop-blur-md sm:p-8">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-prussian/45 via-prussian/10 to-transparent" />
        <div className="relative">
          <div className="mb-6 flex items-center gap-3">
            <div className="h-11 w-11 shrink-0 overflow-hidden rounded-2xl border border-gold/40 shadow-md">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/app-icon-192.png"
                alt="Wealth Investor"
                className="h-full w-full object-cover"
              />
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
