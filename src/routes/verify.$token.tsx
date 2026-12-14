import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { verifyReceiptToken } from "@/lib/api.functions";
import { Card } from "@/components/ui/card";
import { formatDateTime, formatMoney } from "@/lib/format";
import { CheckCircle2, XCircle, ShieldCheck } from "lucide-react";

export const Route = createFileRoute("/verify/$token")({
  head: () => ({ meta: [
    { title: "Receipt Verification — Wholesale ERP" },
    { name: "description", content: "Verify the authenticity of a wholesale sales receipt." },
  ] }),
  component: VerifyReceiptPage,
});

type Verification = {
  receipt_no: string;
  sale_date: string;
  total: number;
  status: string;
  business_name: string | null;
};

function VerifyReceiptPage() {
  const { token } = Route.useParams();
  const verify = useServerFn(verifyReceiptToken);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["verify-receipt", token],
    queryFn: () => verify({ data: { token } }),
    retry: false,
  });

  return (
    <main className="min-h-screen grid place-items-center bg-muted/30 p-4">
      <Card className="w-full max-w-md p-6 text-center space-y-4">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-primary/10 text-primary">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <h1 className="text-xl font-semibold">Receipt verification</h1>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Checking receipt…</p>
        ) : isError || !data ? (
          <>
            <XCircle className="mx-auto h-10 w-10 text-destructive" />
            <p className="font-medium">Receipt could not be verified</p>
            <p className="text-sm text-muted-foreground">The verification code is invalid or the receipt is unavailable.</p>
          </>
        ) : (
          <>
            <CheckCircle2 className="mx-auto h-10 w-10 text-success" />
            <p className="font-semibold text-success">Authentic receipt</p>
            <div className="rounded-lg border p-4 text-left space-y-2 text-sm">
              {data.business_name && <p className="font-semibold text-center">{data.business_name}</p>}
              <div className="flex justify-between gap-4"><span className="text-muted-foreground">Receipt</span><span className="font-mono">{data.receipt_no}</span></div>
              <div className="flex justify-between gap-4"><span className="text-muted-foreground">Date</span><span>{formatDateTime(data.sale_date)}</span></div>
              <div className="flex justify-between gap-4"><span className="text-muted-foreground">Amount</span><span className="font-semibold">{formatMoney(data.total)}</span></div>
              <div className="flex justify-between gap-4"><span className="text-muted-foreground">Status</span><span className="capitalize">{data.status}</span></div>
            </div>
            <p className="text-xs text-muted-foreground">The receipt details are authentic and have not been altered since they were issued. Later refunds or cancellations are not reflected here.</p>
          </>
        )}
      </Card>
    </main>
  );
}
