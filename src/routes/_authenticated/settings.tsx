import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { errorMessage } from "@/lib/errors";
import { useCanDelete } from "@/components/delete-button";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [
    { title: "Business Settings — Wholesale ERP" },
    { name: "description", content: "Manage business identity, currency, tax, and receipt details." },
    { property: "og:title", content: "Business Settings — Wholesale ERP" },
    { property: "og:description", content: "Configure business information and receipt preferences." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: SettingsPage,
});

type SettingsForm = {
  business_name: string;
  address: string;
  phone: string;
  email: string;
  tax_number: string;
  currency: string;
  tax_rate: number;
  receipt_footer: string;
};

function SettingsPage() {
  const qc = useQueryClient();
  const canEditSettings = useCanDelete();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["settings-page"],
    queryFn: async () => {
      const { data: settings, error: settingsError } = await supabase.from("settings").select("*").eq("id", 1).single();
      if (settingsError) throw settingsError;
      return settings;
    },
  });
  const [form, setForm] = useState<SettingsForm | null>(null);
  useEffect(() => {
    if (data && !form) setForm({
      business_name: data.business_name ?? "",
      address: data.address ?? "",
      phone: data.phone ?? "",
      email: data.email ?? "",
      tax_number: data.tax_number ?? "",
      currency: data.currency ?? "KES",
      tax_rate: Number(data.tax_rate ?? 16),
      receipt_footer: data.receipt_footer ?? "",
    });
  }, [data, form]);

  const save = useMutation({
    mutationFn: async () => {
      if (!form) return;
      const { data: updated, error } = await supabase.from("settings").update(form).eq("id", 1).select("id").maybeSingle();
      if (error) throw error;
      if (!updated) throw new Error("No settings were updated. Only an Admin or Manager can change business settings.");
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["settings-page"] }); qc.invalidateQueries({ queryKey: ["settings"] }); toast.success("Saved"); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (isLoading) return <div className="p-6 text-sm text-muted-foreground">Loading settings…</div>;
  if (error) return (
    <div className="max-w-2xl space-y-3 p-6">
      <p className="text-sm text-destructive">Could not load settings: {errorMessage(error)}</p>
      <Button type="button" variant="outline" onClick={() => refetch()}>Try again</Button>
    </div>
  );
  if (!data) return <div className="p-6 text-sm text-muted-foreground">Business settings could not be found. Ask an Admin to check the setup.</div>;
  if (!form) return <div className="p-6 text-sm text-muted-foreground">Preparing settings…</div>;

  return (
    <>
      <PageHeader title="Settings" description="Business identity, tax, and receipt configuration." />
      <Card className="p-6 max-w-2xl">
        <form className="grid grid-cols-2 gap-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <div className="col-span-2 space-y-1.5"><Label>Business name</Label><Input required readOnly={!canEditSettings} value={form.business_name} onChange={(e) => setForm({ ...form, business_name: e.target.value })} /></div>
          <div className="col-span-2 space-y-1.5"><Label>Address</Label><Textarea readOnly={!canEditSettings} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>Phone</Label><Input readOnly={!canEditSettings} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>Email</Label><Input type="email" readOnly={!canEditSettings} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>Tax number</Label><Input readOnly={!canEditSettings} value={form.tax_number} onChange={(e) => setForm({ ...form, tax_number: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>Currency</Label><Input readOnly={!canEditSettings} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>Default tax rate %</Label><Input readOnly={!canEditSettings} type="number" step="0.01" value={form.tax_rate} onChange={(e) => setForm({ ...form, tax_rate: Number(e.target.value) })} /></div>
          <div className="col-span-2 space-y-1.5"><Label>Receipt footer</Label><Textarea readOnly={!canEditSettings} value={form.receipt_footer} onChange={(e) => setForm({ ...form, receipt_footer: e.target.value })} /></div>
          {canEditSettings ? (
            <div className="col-span-2 flex justify-end"><Button type="submit" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save changes"}</Button></div>
          ) : (
            <p className="col-span-2 text-sm text-muted-foreground">Only an Admin or Manager can change business settings.</p>
          )}
        </form>
      </Card>
      {canEditSettings && <ResetCard />}
    </>
  );
}

function ResetCard() {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState("");
  const confirmed = confirm.trim().toUpperCase() === "DELETE";
  const reset = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("reset_all_data");
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries(); setConfirm(""); toast.success("All business data deleted"); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Card className="p-6 max-w-2xl mt-6 border-destructive/50">
      <h2 className="font-semibold text-destructive">Delete all business data</h2>
      <p className="text-sm text-muted-foreground mt-1">
        Removes every product, category, customer, supplier, sale, purchase, return, expense, stock take and saved report.
        User accounts, business settings and the audit log are kept. This cannot be undone.
      </p>
      <div className="flex flex-wrap gap-2 mt-4">
        <Input
          placeholder='Type "DELETE" to confirm'
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          autoCapitalize="characters"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          className="max-w-xs"
        />
        <Button variant="destructive" disabled={!confirmed || reset.isPending} onClick={() => reset.mutate()}>
          {reset.isPending ? "Deleting…" : "Delete everything"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground mt-2">
        {confirmed ? "Ready. Press “Delete everything” to continue." : "Type the word DELETE in the box to unlock the button."}
      </p>
    </Card>
  );
}
