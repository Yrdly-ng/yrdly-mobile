-- Prevent rapid duplicate comments and abusive comment bursts at the database boundary.
-- Applies to every client (mobile, web, and direct authenticated API requests).

CREATE INDEX IF NOT EXISTS idx_comments_user_created_at
  ON public.comments (user_id, created_at DESC);

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.enforce_comment_submission_limits()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  normalized_text text;
  recent_count integer;
BEGIN
  -- Serialize all submissions by a user, including comments across different posts.
  -- This makes both duplicate detection and per-user rate limits race-safe.
  PERFORM pg_advisory_xact_lock(
    hashtextextended(NEW.user_id::text, 0)
  );

  normalized_text := lower(regexp_replace(btrim(coalesce(NEW.text, '')), '[[:space:]]+', ' ', 'g'));

  IF normalized_text = '' THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'Comment cannot be empty.';
  END IF;

  -- Same author, post, reply target, and normalized body: suppress rapid retries.
  IF EXISTS (
    SELECT 1
    FROM public.comments c
    WHERE c.user_id = NEW.user_id
      AND c.post_id = NEW.post_id
      AND c.parent_id IS NOT DISTINCT FROM NEW.parent_id
      AND lower(regexp_replace(btrim(coalesce(c.text, '')), '[[:space:]]+', ' ', 'g')) = normalized_text
      AND c.created_at >= now() - interval '10 minutes'
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23505',
      MESSAGE = 'You already posted this comment. Please wait before posting it again.';
  END IF;

  -- Generous enough for normal conversation and Play Store review/testing.
  SELECT count(*) INTO recent_count
  FROM public.comments c
  WHERE c.user_id = NEW.user_id
    AND c.created_at >= now() - interval '1 minute';

  IF recent_count >= 10 THEN
    RAISE EXCEPTION USING
      ERRCODE = 'P0001',
      MESSAGE = 'You are commenting too quickly. Please wait a minute and try again.';
  END IF;

  SELECT count(*) INTO recent_count
  FROM public.comments c
  WHERE c.user_id = NEW.user_id
    AND c.created_at >= now() - interval '1 hour';

  IF recent_count >= 60 THEN
    RAISE EXCEPTION USING
      ERRCODE = 'P0001',
      MESSAGE = 'You have reached the hourly comment limit. Please try again later.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.enforce_comment_submission_limits() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tr_enforce_comment_submission_limits ON public.comments;
CREATE TRIGGER tr_enforce_comment_submission_limits
BEFORE INSERT ON public.comments
FOR EACH ROW
EXECUTE FUNCTION private.enforce_comment_submission_limits();
