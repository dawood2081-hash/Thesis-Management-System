// Shared Supabase configuration and client initialization

const SUPABASE_URL = 'https://ufcbrfqrpaswgobgovns.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVmY2JyZnFycGFzd2dvYmdvdm5zIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1NjU3MTksImV4cCI6MjExMjE0MTcxOX0.Iyjay78IJFzQCPjybuQCwr0bFSjV27h8LWtUN6njPbw';

window.sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Used by admin user creation so signUp does not overwrite the active admin session
window.createNonPersistentClient = function createNonPersistentClient() {
  return window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  });
};
