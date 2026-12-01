import type { SupabaseClient } from "@supabase/supabase-js";

import { supabase } from "@/integrations/supabase/client";
import type { KaracterDatabase } from "@/lib/karacter-database";

// The linked Supabase types are generated before Karacter Hub's schema is applied.
// Keep this single narrow bridge separate from the generated integration files.
export const karacterSupabase = supabase as unknown as SupabaseClient<KaracterDatabase>;