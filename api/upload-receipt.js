const SUPABASE_URL = (process.env.SUPABASE_URL || "").trim().replace(/^[-–—]\s*/, "").trim().replace(/\/+$/, "");
const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY;
const MAX_SIZE = 8 * 1024 * 1024;
const TYPES = new Set(["image/jpeg","image/png","image/webp","application/pdf"]);

async function getFirebaseUser(req) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return null;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const jwtHeader = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (!jwtHeader.kid || jwtHeader.alg !== "RS256") return null;
    const certResponse = await fetch("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");
    if (!certResponse.ok) return null;
    const jwks = await certResponse.json();
    const jwk = (jwks.keys || []).find(k => k.kid === jwtHeader.kid);
    if (!jwk) return null;
    const publicKey = require("crypto").createPublicKey({key:jwk, format:"jwk"});
    const valid = require("crypto").verify("RSA-SHA256", Buffer.from(parts[0]+"."+parts[1]), publicKey, Buffer.from(parts[2], "base64url"));
    const now = Math.floor(Date.now()/1000);
    if (!valid || claims.aud !== (process.env.FIREBASE_PROJECT_ID || "ihsan-abu-ajwa") || claims.iss !== `https://securetoken.google.com/${process.env.FIREBASE_PROJECT_ID || "ihsan-abu-ajwa"}` ||
        !claims.sub || claims.sub.length > 128 || !claims.exp || claims.exp <= now ||
        !claims.iat || claims.iat > now + 60) return null;
    return {localId:claims.sub, email:claims.email || ""};
  } catch (error) {
    console.error("Firebase token verification failed", error.message);
    return null;
  }
}
module.exports = async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({error:"method_not_allowed"});
  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) return res.status(500).json({error:"storage_not_configured"});
  const user = await getFirebaseUser(req);
  if (!user) return res.status(401).json({error:"unauthorized"});
  const contentType = String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
  if (!TYPES.has(contentType)) return res.status(415).json({error:"unsupported_file_type"});
  const declaredSize = Number(req.headers["content-length"] || 0);
  if (declaredSize > MAX_SIZE) return res.status(413).json({error:"file_too_large"});
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_SIZE) return res.status(413).json({error:"file_too_large"});
      chunks.push(chunk);
    }
    if (!size) return res.status(400).json({error:"empty_file"});
    const ext = contentType === "application/pdf" ? "pdf" : contentType.split("/")[1].replace("jpeg","jpg");
    const path = `${user.localId}/${Date.now()}-${require("crypto").randomUUID()}.${ext}`;
    const upload = await fetch(`${SUPABASE_URL}/storage/v1/object/payment-receipts/${path.split("/").map(encodeURIComponent).join("/")}`, {
      method:"POST",
      headers:{"apikey":SUPABASE_SECRET_KEY,"Content-Type":contentType,"x-upsert":"false"},
      body:Buffer.concat(chunks)
    });
    if (!upload.ok) {
      const detail = await upload.text();
      console.error("Supabase upload failed", upload.status, detail);
      return res.status(502).json({error:"supabase_upload_failed",detail:detail.slice(0,300)});
    }
    return res.status(200).json({path});
  } catch (error) {
    console.error("Receipt upload error", error);
    return res.status(500).json({error:"upload_failed"});
  }
};

module.exports.config = { api: { bodyParser: false } };
