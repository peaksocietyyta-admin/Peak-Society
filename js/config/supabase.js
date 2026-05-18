// ============================================================
// js/config/supabase.js
// Supabase client initialization - single source of truth
// ============================================================

const SUPABASE_CONFIG = {
  url: 'https://nmtbjbodinjetvsxblej.supabase.co',         // Replace with your Supabase project URL
  anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5tdGJqYm9kaW5qZXR2c3hibGVqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg4MzIwMTQsImV4cCI6MjA5NDQwODAxNH0.8Bdg-ulE-xMP8AZxEA-VKZTHfF-_0XHDO_ZGgrvPxJE' // Replace with your Supabase anon/public key
};

// Initialize Supabase client
const { createClient } = supabase;
const db = createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true
  }
});

// Export for use across modules
window.db = db;
window.SUPABASE_CONFIG = SUPABASE_CONFIG;
