import { auth } from "./firebase-client.js";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

let clientPromise;

export function getSupabaseClient() {
  if (!clientPromise) {
    clientPromise = fetch("/api/supabase-config")
      .then(async response => {
        const config = await response.json();
        if (!response.ok) throw new Error(config.error || "Supabase configuration unavailable");
        if (!config.url || !config.publishableKey) throw new Error("Supabase public configuration is incomplete");
        return createClient(config.url, config.publishableKey, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false
          },
          global: {
            accessToken: async () => {
              const user = auth.currentUser;
              return user ? user.getIdToken() : null;
            }
          }
        });
      })
      .catch(error => {
        clientPromise = null;
        throw error;
      });
  }
  return clientPromise;
}
