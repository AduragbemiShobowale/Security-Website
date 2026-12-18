const SUPABASE_URL = "https://zhxkwivfvxqrnlfvxcum.supabase.co";

const SUPABASE_KEY = "sb_publishable_RyxqpWZa4ZjTVbSt5pY8vQ_myKplV7A";

const supabaseClient = window.supabase
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY)
    : null;

window.supabaseClient = supabaseClient;