"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const optionalPositiveNumericString = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((val) => {
    if (!val || val === "") return null;
    const num = Number(val);
    return Number.isFinite(num) && num >= 0 ? num.toFixed(2) : null;
  });

const optionalAvatarUrl = z
  .string()
  .trim()
  .max(120_000, "ขนาดรูปโปรไฟล์ใหญ่เกินไป กรุณาเลือกรูปอื่น")
  .optional()
  .nullable()
  .refine(
    (val) => {
      if (!val || val === "") return true;
      return (
        val.startsWith("data:image/") ||
        val.startsWith("https://") ||
        val.startsWith("/images/avatars/") ||
        val === "/images/app-icon-192.png"
      );
    },
    { message: "รูปแบบรูปโปรไฟล์ไม่ถูกต้อง" }
  )
  .transform((val) => (!val || val === "" ? null : val));

const updateProfileSchema = z.object({
  display_name: z.string().trim().min(1, "กรุณาระบุชื่อแสดงผล").max(80, "ชื่อแสดงผลยาวเกินไป"),
  avatar_url: optionalAvatarUrl,
  base_currency: z.enum(["THB", "USD"]),
  timezone: z.string().trim().min(1, "กรุณาเลือกเขตเวลา"),
  price_refresh_minutes: z.coerce
    .number()
    .refine((v): v is 5 | 15 | 60 => v === 5 || v === 15 || v === 60, {
      message: "รอบอัปเดตราคาต้องเป็น 5, 15 หรือ 60 นาที",
    }),
  annual_investment_goal: optionalPositiveNumericString,
  annual_wealth_goal: optionalPositiveNumericString,
  show_goal_card: z.boolean(),
  version: z.coerce.number().int().positive(),
});

export interface SettingsActionResult {
  ok: boolean;
  message: string;
  conflict?: boolean;
  newVersion?: number;
}

export async function updateProfileSettingsAction(
  payload: z.input<typeof updateProfileSchema>
): Promise<SettingsActionResult> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      message: "ยังไม่ได้เชื่อมต่อ Supabase (.env.local) จึงยังไม่สามารถบันทึกการตั้งค่าลงฐานข้อมูลได้",
    };
  }

  const parsed = updateProfileSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "ข้อมูลการตั้งค่าไม่ถูกต้อง",
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      ok: false,
      message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง",
    };
  }

  const { data, error } = await supabase
    .from("profiles")
    .update({
      display_name: parsed.data.display_name,
      avatar_url: parsed.data.avatar_url,
      base_currency: parsed.data.base_currency,
      timezone: parsed.data.timezone,
      price_refresh_minutes: parsed.data.price_refresh_minutes,
      annual_investment_goal: parsed.data.annual_investment_goal,
      annual_wealth_goal: parsed.data.annual_wealth_goal,
      show_goal_card: parsed.data.show_goal_card,
    })
    .eq("id", user.id)
    .eq("version", parsed.data.version)
    .select("version")
    .maybeSingle();

  if (error) {
    return {
      ok: false,
      message:
        error.code === "42703"
          ? "ยังไม่ได้รัน Migration เพิ่มคอลัมน์ avatar_url ใน Supabase กรุณารันไฟล์ 20261226000003 ก่อน"
          : "ไม่สามารถบันทึกการตั้งค่าได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง",
    };
  }

  if (!data) {
    return {
      ok: false,
      conflict: true,
      message:
        "ตรวจพบการแก้ไขข้อมูลจากอุปกรณ์อื่น กรุณารีเฟรชหน้าเพื่อดึงข้อมูลล่าสุดก่อนบันทึกใหม่",
    };
  }

  revalidatePath("/settings");
  revalidatePath("/", "layout");

  return {
    ok: true,
    message: "บันทึกการตั้งค่าและเป้าหมายเรียบร้อยแล้ว",
    newVersion: data.version,
  };
}
