export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

type Relationship = [];
type AppRole = "admin" | "moderator" | "user";

export type KaracterDatabase = {
  public: {
    Tables: {
      profiles: {
        Row: { user_id: string; display_name: string; preferred_language: string; avatar_url: string | null; created_at: string; updated_at: string };
        Insert: { user_id: string; display_name?: string; preferred_language?: string; avatar_url?: string | null; created_at?: string; updated_at?: string };
        Update: { user_id?: string; display_name?: string; preferred_language?: string; avatar_url?: string | null; created_at?: string; updated_at?: string };
        Relationships: Relationship;
      };
      conversations: {
        Row: { id: string; user_id: string; title: string; created_at: string; updated_at: string };
        Insert: { id?: string; user_id?: string; title?: string; created_at?: string; updated_at?: string };
        Update: { id?: string; user_id?: string; title?: string; created_at?: string; updated_at?: string };
        Relationships: Relationship;
      };
      messages: {
        Row: { id: string; conversation_id: string; user_id: string; ui_message_id: string; role: "user" | "assistant"; payload: Json; created_at: string; updated_at: string };
        Insert: { id?: string; conversation_id: string; user_id?: string; ui_message_id: string; role: "user" | "assistant"; payload: Json; created_at?: string; updated_at?: string };
        Update: { id?: string; conversation_id?: string; user_id?: string; ui_message_id?: string; role?: "user" | "assistant"; payload?: Json; created_at?: string; updated_at?: string };
        Relationships: Relationship;
      };
      user_roles: {
        Row: { id: string; user_id: string; role: AppRole; created_at: string; updated_at: string };
        Insert: { id?: string; user_id: string; role?: AppRole; created_at?: string; updated_at?: string };
        Update: { id?: string; user_id?: string; role?: AppRole; created_at?: string; updated_at?: string };
        Relationships: Relationship;
      };
      admin_audit_logs: {
        Row: { id: string; admin_user_id: string; action: string; target_id: string | null; details: Json; ip_address: string | null; created_at: string };
        Insert: { id?: string; admin_user_id?: string; action: string; target_id?: string | null; details?: Json; ip_address?: string | null; created_at?: string };
        Update: { id?: string; admin_user_id?: string; action?: string; target_id?: string | null; details?: Json; ip_address?: string | null; created_at?: string };
        Relationships: Relationship;
      };
    };
    Views: Record<string, never>;
    Functions: {
      is_admin: { Args: Record<string, never>; Returns: boolean };
      get_admin_system_metrics: { Args: Record<string, never>; Returns: Json };
      admin_create_vault_secret: { Args: { p_name: string; p_secret: string; p_description: string | null }; Returns: string };
      admin_list_vault_secrets: { Args: Record<string, never>; Returns: { id: string; name: string | null; description: string | null; created_at: string; updated_at: string }[] };
      admin_update_vault_secret: { Args: { p_id: string; p_name: string; p_secret: string; p_description: string | null }; Returns: undefined };
      admin_delete_vault_secret: { Args: { p_id: string }; Returns: undefined };
    };
    Enums: { app_role: AppRole };
    CompositeTypes: Record<string, never>;
  };
};
