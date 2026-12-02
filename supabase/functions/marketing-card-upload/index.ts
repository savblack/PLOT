/**
 * marketing-card-upload
 *
 * Lets Alix and Kaia put social-card images in the public `marketing`
 * storage bucket without holding the service-role key. Buffer's API only
 * accepts a public image URL, and the bucket has no insert policy for
 * anon or authenticated roles, so this function is the write path.
 *
 * Auth is MARKETING_UPLOAD_SECRET, compared in constant time. The service-role
 * key stays inside the function and is used only to write under
 * <owner>/<YYYY-MM-DD>/<filename>, where owner is alix or kaia (default alix,
 * chosen with ?owner=). Raster images only (jpeg, png, webp), 5 MB max.
 *
 * Deploy with verify_jwt = false (see supabase/config.toml) — Alix sends the
 * dedicated secret, not a Supabase JWT, so the gateway would otherwise 401
 * every request. Until MARKETING_UPLOAD_SECRET is set the handler refuses
 * every call with 500, so a deploy without the secret cannot write.
 *
 * Secrets: MARKETING_UPLOAD_SECRET. Do not set or print it in this repo.
 * How-to: docs/ops/marketing-card-upload.md
 */
import { createClient } from 'npm:@supabase/supabase-js@2';
import { serviceKey } from '../_shared/serviceKey.ts';
import { BUCKET, handleMarketingCardUpload } from '../_shared/marketingCardUpload.ts';

Deno.serve((req) =>
  handleMarketingCardUpload(req, {
    secret: Deno.env.get('MARKETING_UPLOAD_SECRET'),
    supabaseUrl: Deno.env.get('SUPABASE_URL') ?? '',
    upload: async (path, body, contentType) => {
      const db = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey());
      const { error } = await db.storage
        .from(BUCKET)
        .upload(path, body, { contentType, upsert: true });
      if (error) throw new Error(error.message);
    },
  })
);
