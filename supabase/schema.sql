-- ============================================================
-- PEAK SOCIETY | YTA - Complete Supabase Schema
-- Run this in Supabase SQL Editor
-- ============================================================

-- Enable necessary extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================
-- SITE SETTINGS TABLE
-- Controls beta vs public mode
-- ============================================================
CREATE TABLE IF NOT EXISTS site_settings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  key TEXT UNIQUE NOT NULL,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO site_settings (key, value) VALUES
  ('mode', 'beta'),          -- 'beta' or 'public'
  ('site_name', 'PEAK SOCIETY'),
  ('site_tagline', 'Master YouTube Automation'),
  ('maintenance', 'false'),
  ('accent_color', '#ffffff')
ON CONFLICT (key) DO NOTHING;

-- ============================================================
-- BETA CODES TABLE
-- One-use exclusive access codes
-- ============================================================
CREATE TABLE IF NOT EXISTS beta_codes (
  code TEXT PRIMARY KEY,
  used_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  label TEXT -- optional label for tracking (e.g., "Batch 1", "Friend invite")
);

-- Ensure columns exist in case the table was created previously without them
ALTER TABLE beta_codes ADD COLUMN IF NOT EXISTS used_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE beta_codes ADD COLUMN IF NOT EXISTS used_at TIMESTAMPTZ;
ALTER TABLE beta_codes ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE beta_codes ADD COLUMN IF NOT EXISTS label TEXT;

-- ============================================================
-- USER PROFILES TABLE
-- Extended user data beyond auth
-- ============================================================
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  display_name TEXT,
  avatar_url TEXT,
  role TEXT DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  beta_code_used TEXT,
  is_active BOOLEAN DEFAULT TRUE,
  email_confirmed BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  last_seen TIMESTAMPTZ DEFAULT NOW()
);

-- Ensure all columns exist if the table was created previously
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS display_name TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'user' CHECK (role IN ('user', 'admin'));
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS beta_code_used TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS email_confirmed BOOLEAN DEFAULT FALSE;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS last_seen TIMESTAMPTZ DEFAULT NOW();

-- ============================================================
-- LEVELS TABLE
-- Beginner / Intermediate / Advanced
-- ============================================================
CREATE TABLE IF NOT EXISTS levels (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  slug TEXT UNIQUE NOT NULL, -- 'beginner', 'intermediate', 'advanced'
  title TEXT NOT NULL,
  description TEXT,
  order_index INTEGER NOT NULL,
  is_published BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO levels (slug, title, description, order_index) VALUES
  ('beginner', 'Beginner', 'Start your YouTube Automation journey from zero.', 1),
  ('intermediate', 'Intermediate', 'Level up with advanced strategies and workflows.', 2),
  ('advanced', 'Advanced', 'Master elite techniques used by top creators.', 3)
ON CONFLICT (slug) DO NOTHING;

-- ============================================================
-- VIDEO GUIDES TABLE
-- The actual content
-- ============================================================
CREATE TABLE IF NOT EXISTS video_guides (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  level_id UUID REFERENCES levels(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  video_url TEXT NOT NULL,
  thumbnail_url TEXT,
  duration_seconds INTEGER,
  step_number INTEGER NOT NULL,
  is_published BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (level_id, step_number)
);

-- Ensure columns exist in case the table was created previously without them
ALTER TABLE video_guides ADD COLUMN IF NOT EXISTS level_id UUID REFERENCES levels(id) ON DELETE CASCADE;
ALTER TABLE video_guides ADD COLUMN IF NOT EXISTS title TEXT;
ALTER TABLE video_guides ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE video_guides ADD COLUMN IF NOT EXISTS video_url TEXT;
ALTER TABLE video_guides ADD COLUMN IF NOT EXISTS thumbnail_url TEXT;
ALTER TABLE video_guides ADD COLUMN IF NOT EXISTS duration_seconds INTEGER;
ALTER TABLE video_guides ADD COLUMN IF NOT EXISTS step_number INTEGER;
ALTER TABLE video_guides ADD COLUMN IF NOT EXISTS is_published BOOLEAN DEFAULT FALSE;
ALTER TABLE video_guides ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE video_guides ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- Clean up any obsolete columns from previous manual setups that might break inserts
ALTER TABLE video_guides DROP COLUMN IF EXISTS level;

-- ============================================================
-- USER PROGRESS TABLE
-- Tracks which videos a user has completed
-- ============================================================
CREATE TABLE IF NOT EXISTS user_progress (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  video_id UUID NOT NULL REFERENCES video_guides(id) ON DELETE CASCADE,
  level_id UUID NOT NULL REFERENCES levels(id) ON DELETE CASCADE,
  completed_at TIMESTAMPTZ DEFAULT NOW(),
  watch_percent INTEGER DEFAULT 0 CHECK (watch_percent >= 0 AND watch_percent <= 100),
  UNIQUE(user_id, video_id)
);

-- Ensure columns and constraints exist in case the table was created previously
ALTER TABLE user_progress ADD COLUMN IF NOT EXISTS level_id UUID REFERENCES levels(id) ON DELETE CASCADE;
ALTER TABLE user_progress ADD COLUMN IF NOT EXISTS watch_percent INTEGER DEFAULT 0 CHECK (watch_percent >= 0 AND watch_percent <= 100);

DO $$ 
BEGIN 
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'user_progress_user_id_video_id_key'
  ) THEN
    ALTER TABLE user_progress ADD CONSTRAINT user_progress_user_id_video_id_key UNIQUE(user_id, video_id);
  END IF;
END $$;

-- ============================================================
-- USER NOTES TABLE
-- Private notepad for each user per video
-- ============================================================
CREATE TABLE IF NOT EXISTS user_notes (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  video_id UUID NOT NULL REFERENCES video_guides(id) ON DELETE CASCADE,
  content TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, video_id)
);

ALTER TABLE user_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "user_notes_own" ON user_notes;
CREATE POLICY "user_notes_own" ON user_notes FOR ALL USING (user_id = auth.uid());

-- ============================================================
-- FUNCTIONS
-- ============================================================

-- Auto-create profile on signup
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, email_confirmed)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.email_confirmed_at IS NOT NULL, FALSE)
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- Update profile email_confirmed when user confirms email
CREATE OR REPLACE FUNCTION handle_user_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NEW.email_confirmed_at IS NOT NULL AND OLD.email_confirmed_at IS NULL THEN
    -- Set internal bypass flag so the profile trigger allows this update
    PERFORM set_config('app.bypass_profile_trigger', 'true', true);
    
    UPDATE public.profiles 
    SET email_confirmed = TRUE 
    WHERE id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_updated ON auth.users;
CREATE TRIGGER on_auth_user_updated
  AFTER UPDATE ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_user_update();

-- Function to validate and use a beta code
CREATE OR REPLACE FUNCTION use_beta_code(p_code TEXT, p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_code_record public.beta_codes;
BEGIN
  -- Find the code
  SELECT * INTO v_code_record
  FROM public.beta_codes
  WHERE code = UPPER(TRIM(p_code))
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid code');
  END IF;

  IF v_code_record.used_by IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Code already used');
  END IF;

  -- Mark code as used
  UPDATE public.beta_codes
  SET used_by = p_user_id, used_at = NOW()
  WHERE code = v_code_record.code;

  -- Set internal bypass flag so the profile trigger allows this update
  PERFORM set_config('app.bypass_profile_trigger', 'true', true);

  -- Update user profile
  UPDATE public.profiles
  SET beta_code_used = UPPER(TRIM(p_code))
  WHERE id = p_user_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- Function to generate random beta codes (admin only)
CREATE OR REPLACE FUNCTION generate_beta_codes(p_count INTEGER, p_label TEXT DEFAULT NULL)
RETURNS SETOF public.beta_codes
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public, extensions
AS $$
DECLARE
  v_code TEXT;
  v_new_code public.beta_codes;
BEGIN
  FOR i IN 1..p_count LOOP
    LOOP
      v_code := UPPER(
        SUBSTRING(encode(gen_random_bytes(6), 'hex'), 1, 4) || '-' ||
        SUBSTRING(encode(gen_random_bytes(6), 'hex'), 1, 4)
      );
      EXIT WHEN NOT EXISTS (SELECT 1 FROM public.beta_codes WHERE code = v_code);
    END LOOP;

    INSERT INTO public.beta_codes (code, label, created_by)
    VALUES (v_code, p_label, auth.uid())
    RETURNING * INTO v_new_code;

    RETURN NEXT v_new_code;
  END LOOP;
END;
$$;

-- Function to fetch beta codes with joined profile info (admin only)
CREATE OR REPLACE FUNCTION get_admin_beta_codes()
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_result JSON;
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'Access denied';
  END IF;

  SELECT COALESCE(json_agg(
    json_build_object(
      'code', bc.code,
      'label', bc.label,
      'used_by', bc.used_by,
      'created_at', bc.created_at,
      'used_at', bc.used_at,
      'profiles', CASE 
        WHEN p.id IS NOT NULL THEN json_build_object('email', p.email, 'display_name', p.display_name)
        ELSE NULL
      END
    ) ORDER BY bc.created_at DESC
  ), '[]'::json) INTO v_result
  FROM public.beta_codes bc
  LEFT JOIN public.profiles p ON bc.used_by = p.id;

  RETURN v_result;
END;
$$;

-- Function to check if user has completed a level
CREATE OR REPLACE FUNCTION has_completed_level(p_user_id UUID, p_level_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_total INTEGER;
  v_completed INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_total
  FROM public.video_guides
  WHERE level_id = p_level_id AND is_published = TRUE;

  IF v_total = 0 THEN
    RETURN TRUE;
  END IF;

  SELECT COUNT(*) INTO v_completed
  FROM public.user_progress up
  JOIN public.video_guides vg ON up.video_id = vg.id
  WHERE up.user_id = p_user_id
    AND vg.level_id = p_level_id
    AND up.watch_percent >= 80;

  RETURN v_completed >= v_total;
END;
$$;

-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================

-- Helper function to check admin status without infinite recursion
CREATE OR REPLACE FUNCTION is_admin()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_role TEXT;
BEGIN
  SELECT role INTO v_role FROM public.profiles WHERE id = auth.uid();
  RETURN v_role = 'admin';
END;
$$;

-- site_settings: public read, admin write
ALTER TABLE site_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "site_settings_public_read" ON site_settings;
CREATE POLICY "site_settings_public_read" ON site_settings FOR SELECT USING (TRUE);
DROP POLICY IF EXISTS "site_settings_admin_write" ON site_settings;
CREATE POLICY "site_settings_admin_write" ON site_settings FOR ALL USING (is_admin());

-- beta_codes: admin full access, users can only see their own used code
ALTER TABLE beta_codes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "beta_codes_admin_all" ON beta_codes;
CREATE POLICY "beta_codes_admin_all" ON beta_codes FOR ALL USING (is_admin());
DROP POLICY IF EXISTS "beta_codes_user_view_own" ON beta_codes;
CREATE POLICY "beta_codes_user_view_own" ON beta_codes FOR SELECT USING (
  used_by = auth.uid()
);

-- profiles: users see/edit own, admins use RPC functions to see all
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

-- CLEANUP: Dynamically drop ALL existing policies on the profiles table
-- This guarantees that no hidden or manually created policies are left behind to cause recursion.
DO $$ 
DECLARE 
  pol RECORD; 
BEGIN 
  FOR pol IN SELECT policyname FROM pg_policies WHERE tablename = 'profiles' 
  LOOP 
    EXECUTE format('DROP POLICY IF EXISTS %I ON profiles', pol.policyname); 
  END LOOP; 
END $$;

CREATE POLICY "profiles_own" ON profiles FOR SELECT USING (id = auth.uid());
CREATE POLICY "profiles_own_insert" ON profiles FOR INSERT WITH CHECK (id = auth.uid());
CREATE POLICY "profiles_own_update" ON profiles FOR UPDATE USING (id = auth.uid());
-- We DO NOT add profiles_admin_all to prevent infinite recursion!

-- Prevent privilege escalation and column spoofing (users updating their own role/beta_code)
CREATE OR REPLACE FUNCTION prevent_role_update()
RETURNS TRIGGER AS $$
BEGIN
  -- If this update is happening via an authorized internal database function, allow it immediately
  IF current_setting('app.bypass_profile_trigger', true) = 'true' THEN
    RETURN NEW;
  END IF;

  -- Prevent users from elevating themselves to admin
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    IF NOT is_admin() THEN
      NEW.role := OLD.role; -- Silently revert the unauthorized role change
    END IF;
  END IF;

  -- Prevent standard users from faking their beta access or email confirmation status
  IF NOT is_admin() THEN
    IF NEW.beta_code_used IS DISTINCT FROM OLD.beta_code_used THEN
      NEW.beta_code_used := OLD.beta_code_used;
    END IF;
    IF NEW.email_confirmed IS DISTINCT FROM OLD.email_confirmed THEN
      NEW.email_confirmed := OLD.email_confirmed;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS enforce_role_security ON profiles;
CREATE TRIGGER enforce_role_security
  BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION prevent_role_update();

-- ============================================================
-- ADMIN RPC FUNCTIONS FOR PROFILES (Bypasses RLS)
-- ============================================================

CREATE OR REPLACE FUNCTION get_all_profiles()
RETURNS SETOF profiles
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'Access denied';
  END IF;
  RETURN QUERY SELECT * FROM public.profiles ORDER BY created_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION toggle_user_active(p_user_id UUID, p_is_active BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'Access denied';
  END IF;
  UPDATE public.profiles SET is_active = p_is_active WHERE id = p_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION set_user_role(p_user_id UUID, p_role TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'Access denied';
  END IF;
  UPDATE public.profiles SET role = p_role WHERE id = p_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION get_profile_stats()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_count INTEGER;
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'Access denied';
  END IF;
  SELECT count(*) INTO v_count FROM public.profiles;
  RETURN jsonb_build_object('count', v_count);
END;
$$;

CREATE OR REPLACE FUNCTION get_video_analytics()
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_result JSON;
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'Access denied';
  END IF;

  SELECT COALESCE(json_agg(
    json_build_object(
      'video_id', vg.id,
      'title', vg.title,
      'step_number', vg.step_number,
      'level_id', vg.level_id,
      'views_count', (SELECT COUNT(*) FROM public.user_progress up WHERE up.video_id = vg.id),
      'completions_count', (SELECT COUNT(*) FROM public.user_progress up WHERE up.video_id = vg.id AND up.watch_percent >= 80)
    ) ORDER BY vg.level_id, vg.step_number
  ), '[]'::json) INTO v_result
  FROM public.video_guides vg
  WHERE vg.is_published = TRUE;

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION clear_unused_beta_codes()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'Access denied';
  END IF;
  DELETE FROM public.beta_codes WHERE used_by IS NULL;
END;
$$;

CREATE OR REPLACE FUNCTION reset_all_user_progress()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'Access denied';
  END IF;
  DELETE FROM public.user_progress;
END;
$$;

-- levels: public read
ALTER TABLE levels ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "levels_public_read" ON levels;
CREATE POLICY "levels_public_read" ON levels FOR SELECT USING (is_published = TRUE);
DROP POLICY IF EXISTS "levels_admin_all" ON levels;
CREATE POLICY "levels_admin_all" ON levels FOR ALL USING (is_admin());

-- video_guides: authenticated read (with level unlock check done in database)
ALTER TABLE video_guides ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "videos_auth_read" ON video_guides;
CREATE POLICY "videos_auth_read" ON video_guides FOR SELECT USING (
  auth.uid() IS NOT NULL AND is_published = TRUE AND
  (
    (SELECT value FROM site_settings WHERE key = 'mode') = 'public' OR
    (SELECT beta_code_used FROM profiles WHERE id = auth.uid()) IS NOT NULL OR
    is_admin()
  ) AND
  (
    (SELECT order_index FROM levels WHERE id = video_guides.level_id) = 1
    OR
    has_completed_level(
      auth.uid(), 
      (SELECT id FROM levels WHERE order_index = (
        SELECT order_index - 1 FROM levels WHERE id = video_guides.level_id
      ))
    )
  )
);
DROP POLICY IF EXISTS "videos_admin_all" ON video_guides;
CREATE POLICY "videos_admin_all" ON video_guides FOR ALL USING (is_admin());

-- user_progress: users own their progress
ALTER TABLE user_progress ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "progress_own" ON user_progress;
CREATE POLICY "progress_own" ON user_progress FOR ALL USING (user_id = auth.uid());
DROP POLICY IF EXISTS "progress_admin_read" ON user_progress;
CREATE POLICY "progress_admin_read" ON user_progress FOR SELECT USING (is_admin());

-- ============================================================
-- FIRST ADMIN USER SETUP
-- After creating your account, run this to make yourself admin:
-- UPDATE profiles SET role = 'admin' WHERE email = 'your@email.com';
-- ============================================================

-- ============================================================
-- STORAGE BUCKETS
-- ============================================================

INSERT INTO storage.buckets (id, name, public) 
VALUES ('thumbnails', 'thumbnails', true)
ON CONFLICT (id) DO NOTHING;

-- Allow public read access to thumbnails
DROP POLICY IF EXISTS "Thumbnails Public Access" ON storage.objects;
CREATE POLICY "Thumbnails Public Access" 
ON storage.objects FOR SELECT 
USING (bucket_id = 'thumbnails');

-- Allow admins to insert/update/delete
DROP POLICY IF EXISTS "Thumbnails Admin Insert" ON storage.objects;
CREATE POLICY "Thumbnails Admin Insert" 
ON storage.objects FOR INSERT 
WITH CHECK (bucket_id = 'thumbnails' AND public.is_admin());

DROP POLICY IF EXISTS "Thumbnails Admin Update" ON storage.objects;
CREATE POLICY "Thumbnails Admin Update" 
ON storage.objects FOR UPDATE 
USING (bucket_id = 'thumbnails' AND public.is_admin());

DROP POLICY IF EXISTS "Thumbnails Admin Delete" ON storage.objects;
CREATE POLICY "Thumbnails Admin Delete" 
ON storage.objects FOR DELETE 
USING (bucket_id = 'thumbnails' AND public.is_admin());

-- Avatars Bucket
INSERT INTO storage.buckets (id, name, public) 
VALUES ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Avatars Public Access" ON storage.objects;
CREATE POLICY "Avatars Public Access" 
ON storage.objects FOR SELECT 
USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "Avatars User Insert" ON storage.objects;
CREATE POLICY "Avatars User Insert" 
ON storage.objects FOR INSERT 
WITH CHECK (bucket_id = 'avatars' AND auth.uid() = owner);

DROP POLICY IF EXISTS "Avatars User Update" ON storage.objects;
CREATE POLICY "Avatars User Update" 
ON storage.objects FOR UPDATE 
USING (bucket_id = 'avatars' AND auth.uid() = owner);

DROP POLICY IF EXISTS "Avatars User Delete" ON storage.objects;
CREATE POLICY "Avatars User Delete" 
ON storage.objects FOR DELETE 
USING (bucket_id = 'avatars' AND auth.uid() = owner);
