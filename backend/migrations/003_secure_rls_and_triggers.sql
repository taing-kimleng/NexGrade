-- SUPABASE MIGRATION: 003_secure_rls_and_triggers.sql
-- Run this script in your Supabase SQL Editor to make the DB production-ready.

-- 1. Structural enhancements
ALTER TABLE public.documents
    ADD COLUMN IF NOT EXISTS client_id text;

-- Add foreign key constraint if it doesn't exist
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints 
        WHERE constraint_name = 'documents_owner_id_fkey' AND table_name = 'documents'
    ) THEN
        ALTER TABLE public.documents
            ADD CONSTRAINT documents_owner_id_fkey 
            FOREIGN KEY (owner_id) REFERENCES public.profiles(id) 
            ON DELETE SET NULL;
    END IF;
END $$;

-- 2. Automatic profile creation function & trigger
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
    INSERT INTO public.profiles (id, full_name, university, major, bio, total_stars)
    VALUES (
        new.id,
        COALESCE(new.raw_user_meta_data->>'full_name', ''),
        COALESCE(new.raw_user_meta_data->>'university', ''),
        COALESCE(new.raw_user_meta_data->>'major', ''),
        '',
        0
    );
    RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

-- 3. Star synchronization function & trigger
CREATE OR REPLACE FUNCTION public.handle_document_star_change()
RETURNS trigger AS $$
DECLARE
    v_document_id uuid;
    v_owner_id uuid;
    v_star_count integer;
    v_total_stars integer;
BEGIN
    IF TG_OP = 'INSERT' THEN
        v_document_id := new.document_id;
    ELSE
        v_document_id := old.document_id;
    END IF;

    -- Get document owner
    SELECT owner_id INTO v_owner_id FROM public.documents WHERE id = v_document_id;

    -- Calculate star count for this document
    SELECT COUNT(*) INTO v_star_count FROM public.document_stars WHERE document_id = v_document_id;

    -- Update star count on document
    UPDATE public.documents SET star_count = v_star_count WHERE id = v_document_id;

    -- If the document has an owner, update their profile total stars
    IF v_owner_id IS NOT NULL THEN
        SELECT COALESCE(SUM(star_count), 0) INTO v_total_stars
        FROM public.documents
        WHERE owner_id = v_owner_id;

        UPDATE public.profiles SET total_stars = v_total_stars WHERE id = v_owner_id;
    END IF;

    RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_document_star_change ON public.document_stars;
CREATE TRIGGER on_document_star_change
    AFTER INSERT OR DELETE ON public.document_stars
    FOR EACH ROW EXECUTE PROCEDURE public.handle_document_star_change();

-- 4. Re-establish Secure RLS Policies for authenticated & anon roles
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_outputs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_stars ENABLE ROW LEVEL SECURITY;

-- Clean up existing permissive/narrow policies
DROP POLICY IF EXISTS "Allow public read documents" ON public.documents;
DROP POLICY IF EXISTS "Allow public insert documents" ON public.documents;
DROP POLICY IF EXISTS "Allow public update documents" ON public.documents;
DROP POLICY IF EXISTS "Allow public profiles" ON public.profiles;
DROP POLICY IF EXISTS "Allow public ai outputs" ON public.ai_outputs;
DROP POLICY IF EXISTS "Allow public stars" ON public.document_stars;
DROP POLICY IF EXISTS "Allow public upload to pdfs" ON storage.objects;
DROP POLICY IF EXISTS "Allow public read from pdfs" ON storage.objects;

-- Profile Policies
CREATE POLICY "Profiles are readable by everyone"
    ON public.profiles FOR SELECT
    USING (true);

CREATE POLICY "Users can manage their own profile"
    ON public.profiles FOR ALL
    USING (auth.uid() = id)
    WITH CHECK (auth.uid() = id);

-- Document Policies
CREATE POLICY "Documents are readable if public, owned, or shared via token"
    ON public.documents FOR SELECT
    USING (visibility = 'public' or owner_id = auth.uid() or share_token IS NOT NULL);

CREATE POLICY "Documents can be inserted by owner or guests"
    ON public.documents FOR INSERT
    WITH CHECK (owner_id = auth.uid() or (auth.uid() IS NULL AND owner_id IS NULL));

CREATE POLICY "Documents can be updated by owner or guests"
    ON public.documents FOR UPDATE
    USING (owner_id = auth.uid() or (auth.uid() IS NULL AND owner_id IS NULL))
    WITH CHECK (owner_id = auth.uid() or (auth.uid() IS NULL AND owner_id IS NULL));

-- Document Stars Policies
CREATE POLICY "Stars are readable by everyone"
    ON public.document_stars FOR SELECT
    USING (true);

CREATE POLICY "Stars can be managed by owner or guests"
    ON public.document_stars FOR ALL
    USING (
        (auth.uid() IS NOT NULL AND user_id = auth.uid()) OR
        (auth.uid() IS NULL AND user_id IS NULL AND client_id IS NOT NULL)
    )
    WITH CHECK (
        (auth.uid() IS NOT NULL AND user_id = auth.uid()) OR
        (auth.uid() IS NULL AND user_id IS NULL AND client_id IS NOT NULL)
    );

-- AI Outputs Policies
CREATE POLICY "AI outputs are readable if document is readable"
    ON public.ai_outputs FOR SELECT
    USING (EXISTS (
        SELECT 1 FROM public.documents d WHERE d.id = document_id
    ));

CREATE POLICY "AI outputs can be inserted if document is readable"
    ON public.ai_outputs FOR INSERT
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.documents d WHERE d.id = document_id
    ));

-- Storage policies for bucket 'pdfs'
CREATE POLICY "Upload to pdfs bucket is allowed for all"
    ON storage.objects FOR INSERT
    WITH CHECK (bucket_id = 'pdfs');

CREATE POLICY "Read from pdfs bucket is allowed for all"
    ON storage.objects FOR SELECT
    USING (bucket_id = 'pdfs');
