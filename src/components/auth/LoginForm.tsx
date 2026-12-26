"use client";

import React, { useActionState } from "react";
import Link from "next/link";
import { Lock, Mail, ArrowRight, ShieldCheck } from "lucide-react";
import { signInAction, type AuthActionState } from "@/app/login/actions";

const initialState: AuthActionState = {
  ok: true,
  message: "",
};

export function LoginForm({
  nextPath,
  supabaseConfigured,
}: {
  nextPath?: string;
  supabaseConfigured: boolean;
}) {
  const [state, formAction, isPending] = useActionState(signInAction, initialState);

  return (
    <form action={formAction} className="space-y-4">
      {nextPath ? <input type="hidden" name="next" value={nextPath} /> : null}

      <div className="space-y-1.5">
        <label htmlFor="email" className="block text-sm font-medium text-ink-primary">
          อีเมล
        </label>
        <div className="relative">
          <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="name@example.com"
            className="w-full rounded-xl border border-gold/20 bg-obsidian/80 py-2.5 pr-3.5 pl-10 text-sm text-ink-primary placeholder:text-ink-muted focus:border-gold/60 focus:outline-none focus:ring-2 focus:ring-gold/25"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="password" className="block text-sm font-medium text-ink-primary">
          รหัสผ่าน
        </label>
        <div className="relative">
          <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            minLength={6}
            placeholder="••••••••"
            className="w-full rounded-xl border border-gold/20 bg-obsidian/80 py-2.5 pr-3.5 pl-10 text-sm text-ink-primary placeholder:text-ink-muted focus:border-gold/60 focus:outline-none focus:ring-2 focus:ring-gold/25"
          />
        </div>
      </div>

      {!state.ok && state.message ? (
        <div
          role="alert"
          className="rounded-xl border border-crimson-loss/40 bg-crimson-loss/10 px-3.5 py-2.5 text-xs leading-relaxed text-crimson-loss"
        >
          {state.message}
        </div>
      ) : null}

      <button
        type="submit"
        disabled={isPending || !supabaseConfigured}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-gold to-gold-soft px-4 py-2.5 text-sm font-semibold text-obsidian shadow-sm transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span>{isPending ? "กำลังเข้าสู่ระบบ..." : "เข้าสู่ระบบ"}</span>
        <ArrowRight className="h-4 w-4" />
      </button>

      {!supabaseConfigured ? (
        <div className="rounded-xl border border-gold/25 bg-gold/10 p-3.5 text-xs leading-relaxed text-gold-soft">
          <p className="font-semibold">ยังไม่ได้ตั้งค่าการเชื่อมต่อ Supabase (.env.local)</p>
          <p className="mt-1 text-ink-secondary">
            คัดลอกไฟล์ <code className="font-mono text-gold-soft">.env.example</code> เป็น{" "}
            <code className="font-mono text-gold-soft">.env.local</code> แล้วใส่ URL และ Anon Key
            จากโปรเจกต์ Supabase ของคุณ
          </p>
          <Link
            href="/"
            className="mt-2.5 inline-flex items-center gap-1.5 font-medium text-gold-soft underline underline-offset-4 hover:text-ink-primary"
          >
            เข้าดูโครงหน้าจอแอปในโหมดตั้งค่า
          </Link>
        </div>
      ) : null}

      <div className="flex items-center justify-center gap-1.5 pt-2 text-[11px] text-ink-muted">
        <ShieldCheck className="h-3.5 w-3.5 text-emerald-profit" />
        <span>ป้องกันข้อมูลด้วย Row Level Security (RLS) และปิดการสมัครจากภายนอก</span>
      </div>
    </form>
  );
}
