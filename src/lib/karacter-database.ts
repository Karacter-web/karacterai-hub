// Single source of truth for the external Supabase schema.
// Regenerate src/lib/supabase/database.types.ts from the authoritative project
// whenever a reviewed migration changes the database schema.
export type { Database as KaracterDatabase, Json } from "@/lib/supabase/database.types";
