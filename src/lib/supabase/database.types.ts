export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  devs: {
    Tables: {
      activity_events: {
        Row: {
          actor_user_id: string | null
          agent_run_id: string | null
          created_at: string
          event_type: string
          id: string
          metadata: NonNullable<Json>
          repository_id: string | null
          resource_id: string | null
          resource_type: string | null
          sandbox_session_id: string | null
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          agent_run_id?: string | null
          created_at?: string
          event_type: string
          id?: string
          metadata?: NonNullable<Json>
          repository_id?: string | null
          resource_id?: string | null
          resource_type?: string | null
          sandbox_session_id?: string | null
          task_id?: string | null
        }
        Update: {
          actor_user_id?: string | null
          agent_run_id?: string | null
          created_at?: string
          event_type?: string
          id?: string
          metadata?: NonNullable<Json>
          repository_id?: string | null
          resource_id?: string | null
          resource_type?: string | null
          sandbox_session_id?: string | null
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activity_events_agent_run_id_fkey"
            columns: ["agent_run_id"]
            isOneToOne: false
            referencedRelation: "agent_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_events_repository_id_fkey"
            columns: ["repository_id"]
            isOneToOne: false
            referencedRelation: "repositories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_events_sandbox_session_id_fkey"
            columns: ["sandbox_session_id"]
            isOneToOne: false
            referencedRelation: "sandbox_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_events_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "development_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_runs: {
        Row: {
          created_at: string
          finished_at: string | null
          id: string
          metadata: NonNullable<Json>
          model: string
          prompt: string | null
          provider: string
          repository_id: string
          requested_by_user_id: string | null
          sandbox_session_id: string | null
          started_at: string | null
          status: string
          summary: string | null
          task_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          finished_at?: string | null
          id?: string
          metadata?: NonNullable<Json>
          model: string
          prompt?: string | null
          provider?: string
          repository_id: string
          requested_by_user_id?: string | null
          sandbox_session_id?: string | null
          started_at?: string | null
          status?: string
          summary?: string | null
          task_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          finished_at?: string | null
          id?: string
          metadata?: NonNullable<Json>
          model?: string
          prompt?: string | null
          provider?: string
          repository_id?: string
          requested_by_user_id?: string | null
          sandbox_session_id?: string | null
          started_at?: string | null
          status?: string
          summary?: string | null
          task_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_runs_repository_id_fkey"
            columns: ["repository_id"]
            isOneToOne: false
            referencedRelation: "repositories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_runs_sandbox_session_id_fkey"
            columns: ["sandbox_session_id"]
            isOneToOne: false
            referencedRelation: "sandbox_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_runs_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "development_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      development_tasks: {
        Row: {
          assigned_to_user_id: string | null
          completed_at: string | null
          created_at: string
          description: string | null
          external_issue_url: string | null
          id: string
          metadata: NonNullable<Json>
          priority: string
          repository_id: string | null
          requested_by_user_id: string | null
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to_user_id?: string | null
          completed_at?: string | null
          created_at?: string
          description?: string | null
          external_issue_url?: string | null
          id?: string
          metadata?: NonNullable<Json>
          priority?: string
          repository_id?: string | null
          requested_by_user_id?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          assigned_to_user_id?: string | null
          completed_at?: string | null
          created_at?: string
          description?: string | null
          external_issue_url?: string | null
          id?: string
          metadata?: NonNullable<Json>
          priority?: string
          repository_id?: string | null
          requested_by_user_id?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "development_tasks_repository_id_fkey"
            columns: ["repository_id"]
            isOneToOne: false
            referencedRelation: "repositories"
            referencedColumns: ["id"]
          },
        ]
      }
      integration_connections: {
        Row: {
          created_at: string
          external_account_id: string | null
          id: string
          metadata: NonNullable<Json>
          provider: string
          secret_reference: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          external_account_id?: string | null
          id?: string
          metadata?: NonNullable<Json>
          provider: string
          secret_reference: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          external_account_id?: string | null
          id?: string
          metadata?: NonNullable<Json>
          provider?: string
          secret_reference?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      otp_rate_limits: {
        Row: {
          key_hash: string
          request_count: number
          updated_at: string
          window_started_at: string
        }
        ComputedFields: never
        Insert: {
          key_hash: string
          request_count?: number
          updated_at?: string
          window_started_at?: string
        }
        Update: {
          key_hash?: string
          request_count?: number
          updated_at?: string
          window_started_at?: string
        }
        Relationships: []
      }
      platform_settings: {
        Row: {
          setting_key: string
          setting_value: NonNullable<Json>
          updated_at: string
          updated_by_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          setting_key: string
          setting_value?: NonNullable<Json>
          updated_at?: string
          updated_by_user_id?: string | null
        }
        Update: {
          setting_key?: string
          setting_value?: NonNullable<Json>
          updated_at?: string
          updated_by_user_id?: string | null
        }
        Relationships: []
      }
      preview_tickets: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          issued_by_user_id: string | null
          port: number
          revoked_at: string | null
          sandbox_session_id: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          id?: string
          issued_by_user_id?: string | null
          port: number
          revoked_at?: string | null
          sandbox_session_id: string
          token_hash: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          issued_by_user_id?: string | null
          port?: number
          revoked_at?: string | null
          sandbox_session_id?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "preview_tickets_sandbox_session_id_fkey"
            columns: ["sandbox_session_id"]
            isOneToOne: false
            referencedRelation: "sandbox_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      repositories: {
        Row: {
          created_at: string
          created_by_user_id: string | null
          default_branch: string
          description: string | null
          enabled: boolean
          full_name: string | null
          id: string
          metadata: NonNullable<Json>
          name: string
          owner: string
          provider: string
          provider_repository_id: number | null
          updated_at: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by_user_id?: string | null
          default_branch?: string
          description?: string | null
          enabled?: boolean
          full_name?: never
          id?: string
          metadata?: NonNullable<Json>
          name: string
          owner: string
          provider?: string
          provider_repository_id?: number | null
          updated_at?: string
          visibility?: string
        }
        Update: {
          created_at?: string
          created_by_user_id?: string | null
          default_branch?: string
          description?: string | null
          enabled?: boolean
          full_name?: never
          id?: string
          metadata?: NonNullable<Json>
          name?: string
          owner?: string
          provider?: string
          provider_repository_id?: number | null
          updated_at?: string
          visibility?: string
        }
        Relationships: []
      }
      sandbox_sessions: {
        Row: {
          created_at: string
          created_by_user_id: string | null
          expires_at: string | null
          id: string
          metadata: NonNullable<Json>
          provider: string
          provider_sandbox_id: string | null
          repository_id: string
          started_at: string | null
          status: string
          stopped_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by_user_id?: string | null
          expires_at?: string | null
          id?: string
          metadata?: NonNullable<Json>
          provider?: string
          provider_sandbox_id?: string | null
          repository_id: string
          started_at?: string | null
          status?: string
          stopped_at?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by_user_id?: string | null
          expires_at?: string | null
          id?: string
          metadata?: NonNullable<Json>
          provider?: string
          provider_sandbox_id?: string | null
          repository_id?: string
          started_at?: string | null
          status?: string
          stopped_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sandbox_sessions_repository_id_fkey"
            columns: ["repository_id"]
            isOneToOne: false
            referencedRelation: "repositories"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      admin_audit_logs: {
        Row: {
          action: string
          admin_user_id: string
          created_at: string
          details: NonNullable<Json>
          id: string
          ip_address: string | null
          target_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          admin_user_id?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          ip_address?: string | null
          target_id?: string | null
        }
        Update: {
          action?: string
          admin_user_id?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          ip_address?: string | null
          target_id?: string | null
        }
        Relationships: []
      }
      conversations: {
        Row: {
          created_at: string
          id: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      karacterhub_auth_sessions: {
        Row: {
          access_token_expires_at: string
          created_at: string
          csrf_hash: string
          expires_at: string
          last_seen_at: string
          refresh_lock_id: string | null
          refresh_lock_until: string | null
          revoked_at: string | null
          session_ciphertext: string
          session_hash: string
          session_iv: string
          session_tag: string
          user_agent_hash: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_token_expires_at: string
          created_at?: string
          csrf_hash: string
          expires_at: string
          last_seen_at?: string
          refresh_lock_id?: string | null
          refresh_lock_until?: string | null
          revoked_at?: string | null
          session_ciphertext: string
          session_hash: string
          session_iv: string
          session_tag: string
          user_agent_hash?: string | null
          user_id: string
        }
        Update: {
          access_token_expires_at?: string
          created_at?: string
          csrf_hash?: string
          expires_at?: string
          last_seen_at?: string
          refresh_lock_id?: string | null
          refresh_lock_until?: string | null
          revoked_at?: string | null
          session_ciphertext?: string
          session_hash?: string
          session_iv?: string
          session_tag?: string
          user_agent_hash?: string | null
          user_id?: string
        }
        Relationships: []
      }
      messages: {
        Row: {
          conversation_id: string
          created_at: string
          id: string
          payload: NonNullable<Json>
          role: string
          ui_message_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          created_at?: string
          id?: string
          payload: NonNullable<Json>
          role: string
          ui_message_id: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          id?: string
          payload?: NonNullable<Json>
          role?: string
          ui_message_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string
          preferred_language: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string
          preferred_language?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string
          preferred_language?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      voice_consent_events: {
        Row: {
          created_at: string
          event_type: string
          id: string
          policy_version: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type: string
          id?: string
          policy_version: string
          user_id: string
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: string
          policy_version?: string
          user_id?: string
        }
        Relationships: []
      }
      voice_sessions: {
        Row: {
          consent_event_id: string
          conversation_id: string
          created_at: string
          ended_at: string | null
          id: string
          metadata: NonNullable<Json>
          provider: string
          started_at: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          consent_event_id: string
          conversation_id: string
          created_at?: string
          ended_at?: string | null
          id?: string
          metadata?: NonNullable<Json>
          provider?: string
          started_at?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          consent_event_id?: string
          conversation_id?: string
          created_at?: string
          ended_at?: string | null
          id?: string
          metadata?: NonNullable<Json>
          provider?: string
          started_at?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "voice_sessions_consent_owner_fkey"
            columns: ["consent_event_id", "user_id"]
            isOneToOne: false
            referencedRelation: "voice_consent_events"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "voice_sessions_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      acquire_ai_voice_session: {
        Args: {
          p_lease_seconds?: number
          p_session_hash: string
          p_user_hash: string
        }
        Returns: {
          acquired: boolean
          lease_expires_at: string
        }[]
      }
      admin_create_vault_secret: {
        Args: { p_description?: string; p_name: string; p_secret: string }
        Returns: string
      }
      admin_delete_vault_secret: { Args: { p_id: string }; Returns: undefined }
      admin_list_vault_secrets: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          description: string
          id: string
          name: string
          updated_at: string
        }[]
      }
      admin_update_vault_secret: {
        Args: {
          p_description?: string
          p_id: string
          p_name: string
          p_secret: string
        }
        Returns: undefined
      }
      cleanup_ai_rate_limit_data: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      consume_ai_rate_limit: {
        Args: { p_cost?: number; p_policy_key: string; p_subject_hash: string }
        Returns: {
          allowed: boolean
          max_units: number
          remaining_units: number
          retry_after_seconds: number
          used_units: number
        }[]
      }
      get_admin_system_metrics: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      karacterhub_claim_auth_session_refresh: {
        Args: { p_lock_seconds?: number; p_session_hash: string }
        Returns: string
      }
      karacterhub_release_auth_session_refresh: {
        Args: { p_lock_id: string; p_session_hash: string }
        Returns: undefined
      }
      release_ai_voice_session: {
        Args: { p_session_hash: string; p_user_hash: string }
        Returns: boolean
      }
      renew_ai_voice_session: {
        Args: {
          p_lease_seconds?: number
          p_session_hash: string
          p_user_hash: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "moderator" | "user"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  devs: {
    Enums: {},
  },
  public: {
    Enums: {
      app_role: ["admin", "moderator", "user"],
    },
  },
} as const
