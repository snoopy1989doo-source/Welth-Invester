"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatSupabaseActionError } from "@/lib/finance";

const createAssetSchema = z.object({
  symbol: z
    .string()
    .trim()
    .min(1, "กรุณาระบุสัญลักษณ์สินทรัพย์")
    .max(30)
    .transform((s) => s.toUpperCase()),
  name: z.string().trim().min(1, "กรุณาระบุชื่อสินทรัพย์").max(120),
  asset_class: z.enum([
    "us_stock",
    "us_etf",
    "gold_bar",
    "gold_ornament",
    "silver",
    "manual_asset",
  ]),
  exchange: z.string().trim().max(30).optional().nullable(),
  currency: z.enum(["THB", "USD"]),
  logo_url: z.string().trim().url("URL โลโก้ไม่ถูกต้อง").optional().nullable().or(z.literal("")),
  purity: z.coerce.number().gt(0).lte(1).optional().nullable(),
  weight_unit: z.enum(["baht_gold", "gram", "troy_oz"]).optional().nullable(),
  price_provider: z.enum(["finnhub", "yahoo", "gta_th", "manual"]),
});

const updateAssetSchema = z.object({
  id: z.string().uuid(),
  symbol: z
    .string()
    .trim()
    .min(1, "กรุณาระบุสัญลักษณ์สินทรัพย์")
    .max(30)
    .transform((s) => s.toUpperCase()),
  name: z.string().trim().min(1, "กรุณาระบุชื่อสินทรัพย์").max(120),
  exchange: z.string().trim().max(30).optional().nullable(),
  logo_url: z.string().trim().url("URL โลโก้ไม่ถูกต้อง").optional().nullable().or(z.literal("")),
  purity: z.coerce.number().gt(0).lte(1).optional().nullable(),
  weight_unit: z.enum(["baht_gold", "gram", "troy_oz"]).optional().nullable(),
  price_provider: z.enum(["finnhub", "yahoo", "gta_th", "manual"]),
  is_archived: z.boolean().optional(),
  version: z.coerce.number().int().positive(),
});

export interface AssetActionResult<T = undefined> {
  ok: boolean;
  message: string;
  conflict?: boolean;
  data?: T;
}

export async function createAssetAction(
  payload: z.input<typeof createAssetSchema>
): Promise<AssetActionResult<{ id: string }>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "ยังไม่ได้เชื่อมต่อ Supabase (.env.local)" };
  }
  const parsed = createAssetSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "ข้อมูลสินทรัพย์ไม่ถูกต้อง" };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" };

  const { data, error } = await supabase
    .from("assets")
    .insert({
      user_id: user.id,
      symbol: parsed.data.symbol,
      name: parsed.data.name,
      asset_class: parsed.data.asset_class,
      exchange: parsed.data.exchange || null,
      currency: parsed.data.currency,
      logo_url:
        parsed.data.logo_url ||
        (parsed.data.asset_class === "us_stock" || parsed.data.asset_class === "us_etf"
          ? `https://assets.parqet.com/logos/symbol/${encodeURIComponent(parsed.data.symbol)}?format=png`
          : null),
      purity: parsed.data.purity ? parsed.data.purity.toFixed(4) : null,
      weight_unit: parsed.data.weight_unit ?? null,
      price_provider: parsed.data.price_provider,
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("[createAssetAction]", error);
    return {
      ok: false,
      message: formatSupabaseActionError(
        error,
        "ไม่สามารถเพิ่มสินทรัพย์ได้",
        `มีสินทรัพย์ ${parsed.data.symbol} ในหมวดนี้อยู่แล้ว`
      ),
    };
  }

  revalidatePath("/assets");
  revalidatePath("/transactions");
  revalidatePath("/");

  return {
    ok: true,
    message: `เพิ่มสินทรัพย์ ${parsed.data.symbol} เรียบร้อยแล้ว`,
    data: { id: data.id },
  };
}

export async function updateAssetAction(
  payload: z.input<typeof updateAssetSchema>
): Promise<AssetActionResult<{ version: number }>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "ยังไม่ได้เชื่อมต่อ Supabase (.env.local)" };
  }
  const parsed = updateAssetSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" };

  const { data, error } = await supabase
    .from("assets")
    .update({
      symbol: parsed.data.symbol,
      name: parsed.data.name,
      exchange: parsed.data.exchange || null,
      logo_url: parsed.data.logo_url || null,
      purity: parsed.data.purity ? parsed.data.purity.toFixed(4) : null,
      weight_unit: parsed.data.weight_unit ?? null,
      price_provider: parsed.data.price_provider,
      ...(parsed.data.is_archived !== undefined ? { is_archived: parsed.data.is_archived } : {}),
    })
    .eq("id", parsed.data.id)
    .eq("user_id", user.id)
    .eq("version", parsed.data.version)
    .select("version")
    .maybeSingle();

  if (error) {
    console.error("[updateAssetAction]", error);
    return {
      ok: false,
      message: formatSupabaseActionError(error, "ไม่สามารถแก้ไขข้อมูลสินทรัพย์ได้"),
    };
  }
  if (!data) {
    return {
      ok: false,
      conflict: true,
      message: "ตรวจพบการแก้ไขข้อมูลสินทรัพย์จากอุปกรณ์อื่น กรุณารีเฟรชก่อนบันทึกใหม่",
    };
  }

  revalidatePath("/assets");
  revalidatePath(`/assets/${parsed.data.id}`);
  revalidatePath("/");

  return {
    ok: true,
    message: "บันทึกการแก้ไขสินทรัพย์เรียบร้อยแล้ว",
    data: { version: data.version },
  };
}
