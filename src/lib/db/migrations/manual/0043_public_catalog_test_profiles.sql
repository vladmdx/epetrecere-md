BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.venues ADD COLUMN IF NOT EXISTS is_test_profile boolean NOT NULL DEFAULT false;
ALTER TABLE public.artists ADD COLUMN IF NOT EXISTS is_test_profile boolean NOT NULL DEFAULT false;

-- These are the named QA fixtures. Match both the slug and the recorded name
-- so the migration is safe in environments where the same ID belongs to a customer.
UPDATE public.venues SET is_active = false, is_test_profile = true, updated_at = now()
 WHERE (slug, name_ro) IN (
   ('sala-noua-2', 'DEMO TEST — Local Nord'),
   ('demo-test-local-sud', 'DEMO TEST — Local Sud'),
   ('qa-test-venue', 'QA Test Sală Bălți')
 ) AND (is_active OR NOT is_test_profile);
UPDATE public.artists SET is_active = false, is_test_profile = true, updated_at = now()
 WHERE (slug, name_ro) IN (
   ('qa-test-foto-video-balti', 'QA Test Foto Video Bălți'),
   ('test-pdf-mtvyskwf-2302f8', 'TEST PDF mtvyskwf-2302f8')
 ) AND (is_active OR NOT is_test_profile);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.venues'::regclass AND conname = 'venues_test_profile_unpublished') THEN
    ALTER TABLE public.venues ADD CONSTRAINT venues_test_profile_unpublished CHECK (NOT is_test_profile OR NOT is_active);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.artists'::regclass AND conname = 'artists_test_profile_unpublished') THEN
    ALTER TABLE public.artists ADD CONSTRAINT artists_test_profile_unpublished CHECK (NOT is_test_profile OR NOT is_active);
  END IF;
END $$;
COMMIT;
