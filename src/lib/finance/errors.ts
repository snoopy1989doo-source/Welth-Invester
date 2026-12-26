export interface PostgrestErrorLike {
  code?: string | null;
  message?: string | null;
  details?: string | null;
  hint?: string | null;
}

/**
 * Formats a Supabase/PostgREST error into an actionable Thai message
 * instead of hiding root causes behind generic errors.
 */
export function formatSupabaseActionError(
  error: PostgrestErrorLike | null | undefined,
  fallbackMessage: string,
  duplicateMessage?: string
): string {
  if (!error) return fallbackMessage;

  const code = error.code ?? "";
  const rawMessage = error.message ?? "";

  if (code === "23505") {
    return duplicateMessage ?? "ข้อมูลซ้ำกับรายการที่มีอยู่แล้ว กรุณาใช้ชื่อหรือค่าอื่น (23505)";
  }

  if (code === "42501") {
    if (rawMessage.toLowerCase().includes("permission denied")) {
      return "ฐานข้อมูลยังไม่ได้เปิดสิทธิ์ (GRANT) ให้ผู้ใช้ที่เข้าสู่ระบบ (42501) — กรุณารันไฟล์ migration 20261226000002_grant_authenticated_privileges.sql ใน Supabase SQL Editor";
    }
    return "ไม่มีสิทธิ์ดำเนินการตามนโยบายความปลอดภัย RLS (42501) — กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่";
  }

  if (code === "42P01" || code === "PGRST205") {
    return `ไม่พบตารางข้อมูลใน Supabase (${code}) — กรุณารันไฟล์ migration 20261226000001_initial_schema.sql ใน Supabase SQL Editor`;
  }

  if (code === "23514") {
    return `ข้อมูลไม่ผ่านเงื่อนไขตรวจสอบของฐานข้อมูล (23514): ${rawMessage}`;
  }

  if (code === "23503") {
    return "ไม่พบข้อมูลอ้างอิงที่เชื่อมโยง (เช่น พอร์ตหรือกระเป๋าเงินสด) กรุณารีเฟรชหน้าแล้วลองใหม่ (23503)";
  }

  if (code === "PGRST116") {
    return "ไม่พบข้อมูลที่ต้องการแก้ไข หรือข้อมูลถูกลบไปแล้ว (PGRST116)";
  }

  if (code || rawMessage) {
    const suffix = code ? ` [${code}]` : "";
    return `${fallbackMessage}${suffix}${rawMessage ? `: ${rawMessage}` : ""}`;
  }

  return fallbackMessage;
}
