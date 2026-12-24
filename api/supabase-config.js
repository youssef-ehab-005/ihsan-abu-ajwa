// Exposes only the Supabase project URL and publishable/anon key.
// Never expose SUPABASE_SECRET_KEY or a service-role key to the browser.
module.exports = function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "method_not_allowed" });
  }
  const url = (process.env.SUPABASE_URL || "").trim().replace(/^[-–—]\s*/, "").trim().replace(/\/+$/, "");
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !publishableKey) {
    return res.status(503).json({ error: "supabase_public_config_missing" });
  }
  res.setHeader("Cache-Control", "public, max-age=300, stale-while-revalidate=600");
  return res.status(200).json({ url, publishableKey });
};
