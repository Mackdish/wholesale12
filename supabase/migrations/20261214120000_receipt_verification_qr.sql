-- Unique, opaque verification token for every sale receipt.
ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS receipt_verification_token uuid NOT NULL DEFAULT gen_random_uuid();

CREATE UNIQUE INDEX IF NOT EXISTS sales_receipt_verification_token_uidx
  ON public.sales (receipt_verification_token);

CREATE OR REPLACE FUNCTION public.verify_receipt(_token uuid)
RETURNS TABLE (
  receipt_no text,
  sale_date timestamptz,
  total numeric,
  status text,
  business_name text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    s.receipt_no::text,
    s.sale_date,
    s.total,
    s.status::text,
    (SELECT st.business_name::text FROM public.settings st WHERE st.id = 1 LIMIT 1)
  FROM public.sales s
  WHERE s.receipt_verification_token = _token
    AND s.status = 'completed'
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.verify_receipt(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_receipt(uuid) TO anon, authenticated;
