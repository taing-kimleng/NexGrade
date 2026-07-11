from supabase import ClientOptions, create_client

from config import SUPABASE_KEY, SUPABASE_URL


_supabase_client = None


def get_supabase():
    global _supabase_client
    if not SUPABASE_URL or not SUPABASE_KEY:
        return None

    if _supabase_client is None:
        _supabase_client = create_client(
            SUPABASE_URL,
            SUPABASE_KEY,
            options=ClientOptions(
                postgrest_client_timeout=15,
                storage_client_timeout=15,
                function_client_timeout=15,
            ),
        )

    return _supabase_client
