import { createServerFn } from "@tanstack/react-start";
import { requireAuth } from "@/lib/auth.middleware";


/** Receipt QR signing helpers. The secret must only exist in the server runtime. */
type ReceiptVerificationClaims = {
  v: 1;
  id: string;
  receipt_no: string;
  sale_date: string;
  total: number;
  status: string;
  business_name: string | null;
};

function receiptQrSecret(): string {
  const secret = typeof process !== "undefined" ? process.env.RECEIPT_QR_SECRET : undefined;
  if (!secret || secret.length < 32) {
    throw new Error("RECEIPT_QR_SECRET must be configured with at least 32 characters.");
  }
  return secret;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - (normalized.length % 4)) % 4));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function signReceiptPayload(payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(receiptQrSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return base64UrlEncode(new Uint8Array(signature));
}

async function createReceiptVerificationToken(claims: ReceiptVerificationClaims): Promise<string> {
  const payload = base64UrlEncode(new TextEncoder().encode(JSON.stringify(claims)));
  return `${payload}.${await signReceiptPayload(payload)}`;
}

/** Public verification: validates the signed receipt snapshot without a schema change or database access. */
export const verifyReceiptToken = createServerFn({ method: "GET" })
  .inputValidator((data: { token: string }) => data)
  .handler(async ({ data }) => {
    try {
      if (typeof data.token !== "string" || data.token.length > 4096) return null;
      const [payload, signature, extra] = data.token.split(".");
      if (!payload || !signature || extra) return null;
      const expected = await signReceiptPayload(payload);
      const suppliedBytes = base64UrlDecode(signature);
      const expectedBytes = base64UrlDecode(expected);
      if (suppliedBytes.length !== expectedBytes.length) return null;
      let mismatch = 0;
      for (let i = 0; i < suppliedBytes.length; i++) mismatch |= suppliedBytes[i] ^ expectedBytes[i];
      if (mismatch !== 0) return null;
      const claims = JSON.parse(new TextDecoder().decode(base64UrlDecode(payload))) as ReceiptVerificationClaims;
      if (claims.v !== 1 || !claims.id || !claims.receipt_no || claims.status !== "completed") return null;
      return {
        receipt_no: claims.receipt_no,
        sale_date: claims.sale_date,
        total: claims.total,
        status: claims.status,
        business_name: claims.business_name,
      };
    } catch {
      return null;
    }
  });

/** Dashboard stats */
export const getDashboardStats = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.rpc("dashboard_stats");
    if (error) throw new Error(error.message);
    return data as Record<string, number>;
  });

/** Sales trend for last N days */
export const getSalesTrend = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .inputValidator((d: { days?: number }) => d ?? {})
  .handler(async ({ data, context }) => {
    const days = data.days ?? 14;
    const since = new Date(Date.now() - days * 86400_000).toISOString();
    const { data: rows, error } = await context.supabase
      .from("sales")
      .select("sale_date,total,profit")
      .gte("sale_date", since)
      .eq("status", "completed")
      .order("sale_date", { ascending: true });
    if (error) throw new Error(error.message);
    // aggregate by day
    const map = new Map<string, { date: string; sales: number; profit: number }>();
    for (let i = 0; i < days; i++) {
      const d = new Date(Date.now() - (days - 1 - i) * 86400_000);
      const key = d.toISOString().slice(0, 10);
      map.set(key, { date: key, sales: 0, profit: 0 });
    }
    for (const r of rows ?? []) {
      const key = (r.sale_date as string).slice(0, 10);
      const cur = map.get(key);
      if (cur) {
        cur.sales += Number(r.total);
        cur.profit += Number(r.profit);
      }
    }
    return Array.from(map.values());
  });

/** Top products by revenue for last 30 days */
export const getTopProducts = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const since = new Date(Date.now() - 30 * 86400_000).toISOString();
    const { data, error } = await context.supabase
      .from("sale_items")
      .select("product_name,quantity,line_total,sales!inner(sale_date,status)")
      .gte("sales.sale_date", since)
      .eq("sales.status", "completed");
    if (error) throw new Error(error.message);
    const agg = new Map<string, { name: string; revenue: number; qty: number }>();
    for (const r of (data ?? []) as Array<{ product_name: string; quantity: number; line_total: number }>) {
      const cur = agg.get(r.product_name) ?? { name: r.product_name, revenue: 0, qty: 0 };
      cur.revenue += Number(r.line_total);
      cur.qty += Number(r.quantity);
      agg.set(r.product_name, cur);
    }
    return Array.from(agg.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 8);
  });

/** Recent sales */
export const getRecentSales = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("sales")
      .select("id,receipt_no,sale_date,total,payment_method,status,customer_id,customers(name)")
      .order("sale_date", { ascending: false })
      .limit(10);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

/** Process sale via RPC */
export const processSale = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((d: {
    items: Array<{ product_id: string; quantity: number; unit_price: number; discount?: number }>;
    customer_id?: string | null;
    payment_method: string;
    amount_paid: number;
    tax?: number;
    discount?: number;
    notes?: string;
  }) => d)
  .handler(async ({ data, context }) => {
    const { data: id, error } = await context.supabase.rpc("process_sale", { payload: data });
    if (error) throw new Error(error.message);
    return { id: id as string };
  });

/** Process purchase via RPC */
export const processPurchase = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((d: {
    items: Array<{ product_id: string; quantity: number; unit_cost: number }>;
    supplier_id?: string | null;
    invoice_no?: string;
    payment_method: string;
    amount_paid: number;
    tax?: number;
    transport?: number;
    discount?: number;
    notes?: string;
  }) => d)
  .handler(async ({ data, context }) => {
    const { data: id, error } = await context.supabase.rpc("process_purchase", { payload: data });
    if (error) throw new Error(error.message);
    return { id: id as string };
  });

/** Get sale with items for receipt */
export const getSaleWithItems = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .inputValidator((d: { id: string }) => d)
  .handler(async ({ data, context }) => {
    const [{ data: sale }, { data: items }, { data: settings }] = await Promise.all([
      context.supabase.from("sales").select("*, customers(name,phone,address)").eq("id", data.id).single(),
      context.supabase.from("sale_items").select("*").eq("sale_id", data.id),
      context.supabase.from("settings").select("*").eq("id", 1).single(),
    ]);
    const verificationToken = sale?.status === "completed"
      ? await createReceiptVerificationToken({
          v: 1,
          id: sale.id,
          receipt_no: sale.receipt_no,
          sale_date: sale.sale_date,
          total: Number(sale.total),
          status: sale.status,
          business_name: settings?.business_name ?? null,
        })
      : null;
    return { sale, items: items ?? [], settings, verificationToken };
  });

/** Get current user roles */
export const getMyRoles = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => r.role as string);
  });

/** Stock adjustment */
export const createStockAdjustment = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((d: { product_id: string; quantity: number; movement_type: "adjustment" | "damage" | "expiry" | "opening" | "return_in" | "return_out" | "transfer"; notes?: string; unit_cost?: number }) => d)
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("stock_movements").insert({
      product_id: data.product_id,
      movement_type: data.movement_type,
      quantity: data.quantity,
      unit_cost: data.unit_cost ?? 0,
      notes: data.notes,
      created_by: context.userId,
      reference_type: "adjustment",
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Process customer return */
export const processSalesReturn = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((d: {
    items: Array<{ product_id: string; quantity: number; unit_price: number }>;
    sale_id?: string | null;
    customer_id?: string | null;
    tax?: number;
    refund_method: string;
    refund_amount: number;
    restock: boolean;
    reason?: string;
    notes?: string;
  }) => d)
  .handler(async ({ data, context }) => {
    const { data: id, error } = await context.supabase.rpc("process_sales_return", { payload: data });
    if (error) throw new Error(error.message);
    return { id: id as string };
  });

/** Return with items for printable receipt */
export const getReturnWithItems = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .inputValidator((d: { id: string }) => d)
  .handler(async ({ data, context }) => {
    const [{ data: ret }, { data: items }, { data: settings }] = await Promise.all([
      context.supabase.from("sales_returns").select("*, customers(name,phone), sales(receipt_no)").eq("id", data.id).single(),
      context.supabase.from("sales_return_items").select("*").eq("return_id", data.id),
      context.supabase.from("settings").select("*").eq("id", 1).single(),
    ]);
    return { ret, items: items ?? [], settings };
  });

/** Generate (or regenerate) a daily report snapshot now */
export const generateDailyReportNow = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((d: { date: string }) => d)
  .handler(async ({ data, context }) => {
    const { data: id, error } = await context.supabase.rpc("generate_daily_report_now", { _date: data.date });
    if (error) throw new Error(error.message);
    return { id: id as string };
  });

/** Start stock take session */
export const startStockTake = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((d: { name?: string }) => d ?? {})
  .handler(async ({ data, context }) => {
    const { data: id, error } = await context.supabase.rpc("start_stock_take", { _name: data.name ?? undefined });
    if (error) throw new Error(error.message);
    return { id: id as string };
  });

/** Approve stock take */
export const approveStockTake = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((d: { session_id: string }) => d)
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("approve_stock_take", { _session_id: data.session_id });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** P&L report */
export const getPnlReport = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .inputValidator((d: { from: string; to: string }) => d)
  .handler(async ({ data, context }) => {
    const { data: r, error } = await context.supabase.rpc("pnl_report", { _from: data.from, _to: data.to });
    if (error) throw new Error(error.message);
    return r as Record<string, number | string>;
  });

/** VAT report */
export const getVatReport = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .inputValidator((d: { from: string; to: string }) => d)
  .handler(async ({ data, context }) => {
    const { data: r, error } = await context.supabase.rpc("vat_report", { _from: data.from, _to: data.to });
    if (error) throw new Error(error.message);
    return r as Record<string, number | string>;
  });

