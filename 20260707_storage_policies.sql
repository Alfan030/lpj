-- Enable storage public access for arsip-pdf
CREATE POLICY "Public Upload to arsip-pdf"
ON storage.objects FOR INSERT TO public
WITH CHECK (bucket_id = 'arsip-pdf');

CREATE POLICY "Public Select from arsip-pdf"
ON storage.objects FOR SELECT TO public
USING (bucket_id = 'arsip-pdf');

CREATE POLICY "Public Update to arsip-pdf"
ON storage.objects FOR UPDATE TO public
USING (bucket_id = 'arsip-pdf');

-- Insert bucket faktur-pajak
INSERT INTO storage.buckets (id, name, public) VALUES ('faktur-pajak', 'faktur-pajak', true)
ON CONFLICT (id) DO NOTHING;

-- Policies for faktur-pajak
CREATE POLICY "Public Upload to faktur-pajak"
ON storage.objects FOR INSERT TO public
WITH CHECK (bucket_id = 'faktur-pajak');

CREATE POLICY "Public Select from faktur-pajak"
ON storage.objects FOR SELECT TO public
USING (bucket_id = 'faktur-pajak');

CREATE POLICY "Public Update to faktur-pajak"
ON storage.objects FOR UPDATE TO public
USING (bucket_id = 'faktur-pajak');
