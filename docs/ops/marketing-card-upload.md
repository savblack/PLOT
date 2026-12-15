# Marketing card upload (for Alix and Kaia)

A way for Alix and Kaia to put social-card images in Plot's public `marketing` storage bucket without holding the service-role key. Buffer can only attach a public image URL, and the bucket is otherwise writeable only by the weekly batch (service role).

This endpoint is not live until the pull request is squash-merged, the function is deployed to prod, and `MARKETING_UPLOAD_SECRET` is set as a Supabase function secret and in the uploader's vault. Do not create the secret in the repo, in chat, or in this file. Merging to `main` deploys edge functions to production automatically, so the PR stays unmerged until Savannah OKs it.

## Once it is live

1. Render the cards as usual (portrait for Instagram, landscape for X and Threads).
2. Read the upload secret from your vault. Do not print it, and do not ask anyone to paste it in chat.
3. Upload each file. Alix can omit `owner` (it defaults to `alix`). Kaia must pass `owner=kaia`:

```bash
export MARKETING_UPLOAD_SECRET='(from your vault)'
curl -sS -X POST \
  "https://mkegtssedjyqldysvzga.supabase.co/functions/v1/marketing-card-upload?name=frostbite-landscape.jpg&owner=kaia" \
  -H "Authorization: Bearer $MARKETING_UPLOAD_SECRET" \
  -H "Content-Type: image/jpeg" \
  --data-binary @cards/post01-trailer-frostbite/card-0-landscape.jpg
```

4. The JSON response includes `path` and a public `url`. Confirm the URL loads, then attach that URL as `assets.image.url` when you create the Buffer post. Use landscape on X and Threads, portrait on Instagram.
5. Re-uploading the same filename on the same Sydney date replaces the previous file.
6. Files land at `marketing/<owner>/<YYYY-MM-DD>/<filename>`, where `owner` is `alix` or `kaia`. Allowed types are JPEG, PNG and WebP, up to 5 MB. The filename may only contain letters, numbers, dots, underscores and hyphens. Any other `owner` is rejected.
7. If the request is rejected, stop and tell Jacob. Do not try the service-role key or any other credential.
