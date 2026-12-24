const SUPABASE_URL = (process.env.SUPABASE_URL || "").trim().replace(/^[-–—]\s*/, "").trim().replace(/\/+$/, "");
const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY;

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
  const path = String((req.body || {}).path || "");
  const parts = path.split("/");
  if (!path || path.includes("..") || path.startsWith("/") || parts.length !== 2 ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(parts[0]) || !/^[A-Za-z0-9._-]{1,180}$/.test(parts[1])) {
    return res.status(400).json({error:"invalid_path"});
  }
  try {
    const adminCheck = await fetch(`https://firestore.googleapis.com/v1/projects/${process.env.FIREBASE_PROJECT_ID || "ihsan-abu-ajwa"}/databases/(default)/documents/admins/${encodeURIComponent(user.localId)}`, {
      headers:{Authorization:`Bearer ${req.headers.authorization.slice(7)}`}
    });
    if (adminCheck.status === 404 || adminCheck.status === 403) return res.status(403).json({error:"admin_only"});
    if (!adminCheck.ok) {
      console.error("Admin role lookup failed", adminCheck.status, await adminCheck.text());
      return res.status(502).json({error:"admin_check_failed"});
    }
    const signed = await fetch(`${SUPABASE_URL}/storage/v1/object/sign/payment-receipts/${path.split("/").map(encodeURIComponent).join("/")}`, {
      method:"POST",
      headers:{"apikey":SUPABASE_SECRET_KEY,"Content-Type":"application/json"},
      body:JSON.stringify({expiresIn:60})
    });
    if (!signed.ok) {
      const detail = await signed.text();
      console.error("Supabase signed URL failed", signed.status, detail);
      return res.status(502).json({error:"signed_url_failed"});
    }
    const data = await signed.json();
    const signedURL = data.signedURL || data.signedUrl;
    if (!signedURL) return res.status(502).json({error:"signed_url_missing"});
    const url = signedURL.startsWith("http") ? signedURL : SUPABASE_URL + (signedURL.startsWith("/storage/v1") ? signedURL : "/storage/v1" + signedURL);
    return res.status(200).json({url});
  } catch (error) {
    console.error("Receipt URL error", error);
    return res.status(500).json({error:"receipt_url_failed"});
  }
};
