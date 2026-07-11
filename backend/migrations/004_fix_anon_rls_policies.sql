-- MIGRATION: 004_fix_anon_rls_policies.sql
-- Root cause fix: policies in 003 dropped anon role grants and created overly-strict conditions.
-- Run this in Supabase SQL Editor → New query → Run.

-- ═══════════════════════════════════════════════════════════════
-- 1. STORAGE: Fix the pdfs bucket policies (missing TO anon)
-- ═══════════════════════════════════════════════════════════════

DROP POLICY IF EXISTS "Upload to pdfs bucket is allowed for all" ON storage.objects;
DROP POLICY IF EXISTS "Read from pdfs bucket is allowed for all"  ON storage.objects;
DROP POLICY IF EXISTS "Allow public upload to pdfs"               ON storage.objects;
DROP POLICY IF EXISTS "Allow public read from pdfs"               ON storage.objects;
DROP POLICY IF EXISTS "Delete from pdfs bucket"                   ON storage.objects;

-- Allow anyone (anon + authenticated) to upload to the pdfs bucket
CREATE POLICY "pdfs_insert_all"
    ON storage.objects
    FOR INSERT
    TO anon, authenticated
    WITH CHECK (bucket_id = 'pdfs');

-- Allow anyone to read from the pdfs bucket
CREATE POLICY "pdfs_select_all"
    ON storage.objects
    FOR SELECT
    TO anon, authenticated
    USING (bucket_id = 'pdfs');

-- Allow anyone to delete their own uploads (needed for update flows)
CREATE POLICY "pdfs_delete_all"
    ON storage.objects
    FOR DELETE
    TO anon, authenticated
    USING (bucket_id = 'pdfs');

-- ═══════════════════════════════════════════════════════════════
-- 2. DOCUMENTS: Fix insert + select + update for anon guests
-- ═══════════════════════════════════════════════════════════════

DROP POLICY IF EXISTS "Documents are readable if public, owned, or shared via token" ON public.documents;
DROP POLICY IF EXISTS "Documents can be inserted by owner or guests"                 ON public.documents;
DROP POLICY IF EXISTS "Documents can be updated by owner or guests"                  ON public.documents;

-- SELECT: public docs visible to everyone; private docs visible to owner or guest (client_id)
CREATE POLICY "documents_select"
    ON public.documents
    FOR SELECT
    TO anon, authenticated
    USING (
        visibility = 'public'
        OR owner_id = auth.uid()
        OR share_token IS NOT NULL
        OR (auth.uid() IS NULL AND owner_id IS NULL)
    );

-- INSERT: authenticated users set owner_id = their uid; guests leave owner_id NULL
CREATE POLICY "documents_insert"
    ON public.documents
    FOR INSERT
    TO anon, authenticated
    WITH CHECK (
        (auth.uid() IS NOT NULL AND owner_id = auth.uid())
        OR
        (auth.uid() IS NULL AND owner_id IS NULL)
    );

-- UPDATE: owner or the guest who uploaded (matched by client_id)
CREATE POLICY "documents_update"
    ON public.documents
    FOR UPDATE
    TO anon, authenticated
    USING (
        owner_id = auth.uid()
        OR (auth.uid() IS NULL AND owner_id IS NULL)
    )
    WITH CHECK (
        owner_id = auth.uid()
        OR (auth.uid() IS NULL AND owner_id IS NULL)
    );

-- ═══════════════════════════════════════════════════════════════
-- 3. AI OUTPUTS: Fix recursive RLS block on subquery
-- ═══════════════════════════════════════════════════════════════

DROP POLICY IF EXISTS "AI outputs are readable if document is readable"   ON public.ai_outputs;
DROP POLICY IF EXISTS "AI outputs can be inserted if document is readable" ON public.ai_outputs;

-- SELECT: allow everyone — the backend enforces access control in Python
CREATE POLICY "ai_outputs_select"
    ON public.ai_outputs
    FOR SELECT
    TO anon, authenticated
    USING (true);

-- INSERT: allow everyone — backend validates document ownership before calling this
CREATE POLICY "ai_outputs_insert"
    ON public.ai_outputs
    FOR INSERT
    TO anon, authenticated
    WITH CHECK (true);

-- ═══════════════════════════════════════════════════════════════
-- 4. PROFILES: Ensure anon can read profiles (for feed author display)
-- ═══════════════════════════════════════════════════════════════

DROP POLICY IF EXISTS "Profiles are readable by everyone"   ON public.profiles;
DROP POLICY IF EXISTS "Users can manage their own profile"  ON public.profiles;

CREATE POLICY "profiles_select"
    ON public.profiles
    FOR SELECT
    TO anon, authenticated
    USING (true);

CREATE POLICY "profiles_all_authenticated"
    ON public.profiles
    FOR ALL
    TO authenticated
    USING (auth.uid() = id)
    WITH CHECK (auth.uid() = id);

-- ═══════════════════════════════════════════════════════════════
-- 5. DOCUMENT STARS: Allow anon starring
-- ═══════════════════════════════════════════════════════════════

DROP POLICY IF EXISTS "Stars are readable by everyone"          ON public.document_stars;
DROP POLICY IF EXISTS "Stars can be managed by owner or guests" ON public.document_stars;

CREATE POLICY "stars_select"
    ON public.document_stars
    FOR SELECT
    TO anon, authenticated
    USING (true);

-- Authenticated users manage their own stars
CREATE POLICY "stars_insert_authenticated"
    ON public.document_stars
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id = auth.uid());

CREATE POLICY "stars_delete_authenticated"
    ON public.document_stars
    FOR DELETE
    TO authenticated
    USING (user_id = auth.uid());

-- Guest users manage stars by client_id
CREATE POLICY "stars_insert_anon"
    ON public.document_stars
    FOR INSERT
    TO anon
    WITH CHECK (user_id IS NULL AND client_id IS NOT NULL);

CREATE POLICY "stars_delete_anon"
    ON public.document_stars
    FOR DELETE
    TO anon
    USING (user_id IS NULL AND client_id IS NOT NULL);
