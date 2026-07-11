-- MIGRATION: 004_fix_anon_rls_policies.sql
-- Root cause fix: The backend API runs under the 'anon' key context, meaning auth.uid() is always NULL in SQL.
-- This script simplifies RLS policies to allow the backend to manage all inserts/reads/updates,
-- since ownership and access control are already fully enforced in Python (main.py).

-- ═══════════════════════════════════════════════════════════════
-- 1. STORAGE: Fix pdfs bucket policies
-- ═══════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS "Upload to pdfs bucket is allowed for all" ON storage.objects;
DROP POLICY IF EXISTS "Read from pdfs bucket is allowed for all"  ON storage.objects;
DROP POLICY IF EXISTS "Allow public upload to pdfs"               ON storage.objects;
DROP POLICY IF EXISTS "Allow public read from pdfs"               ON storage.objects;
DROP POLICY IF EXISTS "Delete from pdfs bucket"                   ON storage.objects;
DROP POLICY IF EXISTS "pdfs_insert_all"                           ON storage.objects;
DROP POLICY IF EXISTS "pdfs_select_all"                           ON storage.objects;
DROP POLICY IF EXISTS "pdfs_delete_all"                           ON storage.objects;

CREATE POLICY "pdfs_insert_all" ON storage.objects FOR INSERT TO anon, authenticated WITH CHECK (bucket_id = 'pdfs');
CREATE POLICY "pdfs_select_all" ON storage.objects FOR SELECT TO anon, authenticated USING (bucket_id = 'pdfs');
CREATE POLICY "pdfs_delete_all" ON storage.objects FOR DELETE TO anon, authenticated USING (bucket_id = 'pdfs');

-- ═══════════════════════════════════════════════════════════════
-- 2. DOCUMENTS: Allow backend to select, insert, update
-- ═══════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS "Documents are readable if public, owned, or shared via token" ON public.documents;
DROP POLICY IF EXISTS "Documents can be inserted by owner or guests"                 ON public.documents;
DROP POLICY IF EXISTS "Documents can be updated by owner or guests"                  ON public.documents;
DROP POLICY IF EXISTS "documents_select"                                             ON public.documents;
DROP POLICY IF EXISTS "documents_insert"                                             ON public.documents;
DROP POLICY IF EXISTS "documents_update"                                             ON public.documents;

CREATE POLICY "documents_select" ON public.documents FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "documents_insert" ON public.documents FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "documents_update" ON public.documents FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

-- ═══════════════════════════════════════════════════════════════
-- 3. AI OUTPUTS: Allow backend to select, insert
-- ═══════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS "AI outputs are readable if document is readable"    ON public.ai_outputs;
DROP POLICY IF EXISTS "AI outputs can be inserted if document is readable"  ON public.ai_outputs;
DROP POLICY IF EXISTS "ai_outputs_select"                                   ON public.ai_outputs;
DROP POLICY IF EXISTS "ai_outputs_insert"                                   ON public.ai_outputs;

CREATE POLICY "ai_outputs_select" ON public.ai_outputs FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "ai_outputs_insert" ON public.ai_outputs FOR INSERT TO anon, authenticated WITH CHECK (true);

-- ═══════════════════════════════════════════════════════════════
-- 4. PROFILES: Allow backend to select, insert, update
-- ═══════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS "Profiles are readable by everyone"   ON public.profiles;
DROP POLICY IF EXISTS "Users can manage their own profile"  ON public.profiles;
DROP POLICY IF EXISTS "profiles_select"                     ON public.profiles;
DROP POLICY IF EXISTS "profiles_all_authenticated"          ON public.profiles;

CREATE POLICY "profiles_select" ON public.profiles FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "profiles_all"    ON public.profiles FOR ALL    TO anon, authenticated USING (true) WITH CHECK (true);

-- ═══════════════════════════════════════════════════════════════
-- 5. DOCUMENT STARS: Allow backend to manage starring
-- ═══════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS "Stars are readable by everyone"          ON public.document_stars;
DROP POLICY IF EXISTS "Stars can be managed by owner or guests" ON public.document_stars;
DROP POLICY IF EXISTS "stars_select"                            ON public.document_stars;
DROP POLICY IF EXISTS "stars_insert_authenticated"              ON public.document_stars;
DROP POLICY IF EXISTS "stars_delete_authenticated"              ON public.document_stars;
DROP POLICY IF EXISTS "stars_insert_anon"                       ON public.document_stars;
DROP POLICY IF EXISTS "stars_delete_anon"                       ON public.document_stars;

CREATE POLICY "stars_select" ON public.document_stars FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "stars_all"    ON public.document_stars FOR ALL    TO anon, authenticated USING (true) WITH CHECK (true);
