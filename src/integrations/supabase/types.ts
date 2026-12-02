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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      accounts: {
        Row: {
          created_at: string
          credits: number
          id: string
          last_login_at: string
          legal_accepted_version: string | null
          user_code: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          credits?: number
          id: string
          last_login_at?: string
          legal_accepted_version?: string | null
          user_code: string
        }
        Update: {
          created_at?: string
          credits?: number
          id?: string
          last_login_at?: string
          legal_accepted_version?: string | null
          user_code?: string
        }
        Relationships: []
      }
      analyses: {
        Row: {
          created_at: string
          device: string
          file_name: string
          file_size: number
          id: string
          result: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device: string
          file_name: string
          file_size?: number
          id?: string
          result: NonNullable<Json>
          user_id: string
        }
        Update: {
          created_at?: string
          device?: string
          file_name?: string
          file_size?: number
          id?: string
          result?: NonNullable<Json>
          user_id?: string
        }
        Relationships: []
      }
      credit_recharges: {
        Row: {
          account_id: string
          amount: number
          created_at: string
          id: string
          provider_ref: string | null
          source: string
          stripe_session_id: string | null
          token_id: string | null
        }
        ComputedFields: never
        Insert: {
          account_id: string
          amount: number
          created_at?: string
          id?: string
          provider_ref?: string | null
          source?: string
          stripe_session_id?: string | null
          token_id?: string | null
        }
        Update: {
          account_id?: string
          amount?: number
          created_at?: string
          id?: string
          provider_ref?: string | null
          source?: string
          stripe_session_id?: string | null
          token_id?: string | null
        }
        Relationships: []
      }
      credit_tokens: {
        Row: {
          code: string
          created_at: string
          created_by: string
          credits: number
          id: string
          redeemed_at: string | null
          redeemed_by: string | null
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          created_by: string
          credits: number
          id?: string
          redeemed_at?: string | null
          redeemed_by?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string
          credits?: number
          id?: string
          redeemed_at?: string | null
          redeemed_by?: string | null
        }
        Relationships: []
      }
      desktop_pairing_codes: {
        Row: {
          code: string
          created_at: string
          expires_at: string
          used_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          expires_at: string
          used_at?: string | null
          user_id: string
        }
        Update: {
          code?: string
          created_at?: string
          expires_at?: string
          used_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      desktop_tokens: {
        Row: {
          created_at: string
          label: string
          last_used_at: string | null
          revoked_at: string | null
          token: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          label?: string
          last_used_at?: string | null
          revoked_at?: string | null
          token: string
          user_id: string
        }
        Update: {
          created_at?: string
          label?: string
          last_used_at?: string | null
          revoked_at?: string | null
          token?: string
          user_id?: string
        }
        Relationships: []
      }
      legacy_stripe_orders: {
        Row: {
          account_id: string
          amount_minor: number
          credits: number
          currency: string
          environment: string
          reconciled_at: string | null
          session_created: number
          session_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          amount_minor: number
          credits: number
          currency: string
          environment: string
          reconciled_at?: string | null
          session_created: number
          session_id: string
        }
        Update: {
          account_id?: string
          amount_minor?: number
          credits?: number
          currency?: string
          environment?: string
          reconciled_at?: string | null
          session_created?: number
          session_id?: string
        }
        Relationships: []
      }
      legal_acceptances: {
        Row: {
          acceptance_method: string
          accepted_at: string
          document_hash: string
          document_text: string
          document_version: string
          id: string
          ip_address: string | null
          locale: string
          signature: string
          user_agent: string | null
          user_code: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          acceptance_method?: string
          accepted_at?: string
          document_hash: string
          document_text: string
          document_version: string
          id?: string
          ip_address?: string | null
          locale: string
          signature: string
          user_agent?: string | null
          user_code: string
          user_id: string
        }
        Update: {
          acceptance_method?: string
          accepted_at?: string
          document_hash?: string
          document_text?: string
          document_version?: string
          id?: string
          ip_address?: string | null
          locale?: string
          signature?: string
          user_agent?: string | null
          user_code?: string
          user_id?: string
        }
        Relationships: []
      }
      mollie_credit_ledger: {
        Row: {
          account_id: string
          created_at: string
          credits: number
          environment: string
          id: string
          order_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          created_at?: string
          credits: number
          environment: string
          id?: string
          order_id: string
        }
        Update: {
          account_id?: string
          created_at?: string
          credits?: number
          environment?: string
          id?: string
          order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mollie_credit_ledger_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "mollie_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      mollie_orders: {
        Row: {
          account_id: string
          amount_minor: number
          checkout_url: string | null
          created_at: string
          credited_at: string | null
          credits: number
          currency: string
          environment: string
          id: string
          payment_id: string | null
          profile_id: string
          reference: string
          request_id: string
          return_origin: string
          status: string
          tax_decision: Json | null
          tax_quote_id: string | null
        }
        ComputedFields: never
        Insert: {
          account_id: string
          amount_minor: number
          checkout_url?: string | null
          created_at?: string
          credited_at?: string | null
          credits: number
          currency?: string
          environment: string
          id?: string
          payment_id?: string | null
          profile_id: string
          reference: string
          request_id: string
          return_origin?: string
          status?: string
          tax_decision?: Json | null
          tax_quote_id?: string | null
        }
        Update: {
          account_id?: string
          amount_minor?: number
          checkout_url?: string | null
          created_at?: string
          credited_at?: string | null
          credits?: number
          currency?: string
          environment?: string
          id?: string
          payment_id?: string | null
          profile_id?: string
          reference?: string
          request_id?: string
          return_origin?: string
          status?: string
          tax_decision?: Json | null
          tax_quote_id?: string | null
        }
        Relationships: []
      }
      mollie_sandbox_credits: {
        Row: {
          account_id: string
          credits: number
        }
        ComputedFields: never
        Insert: {
          account_id: string
          credits?: number
        }
        Update: {
          account_id?: string
          credits?: number
        }
        Relationships: []
      }
      payment_test_accounts: {
        Row: {
          account_id: string
          created_at: string
          note: string | null
        }
        ComputedFields: never
        Insert: {
          account_id: string
          created_at?: string
          note?: string | null
        }
        Update: {
          account_id?: string
          created_at?: string
          note?: string | null
        }
        Relationships: []
      }
      plisio_invoices: {
        Row: {
          account_id: string
          amount_eur: number
          created_at: string
          credits: number
          id: string
          invoice_id: string | null
          order_number: string
          processed_at: string | null
          status: string
          tax_decision: Json | null
          tax_quote_id: string | null
        }
        ComputedFields: never
        Insert: {
          account_id: string
          amount_eur: number
          created_at?: string
          credits: number
          id?: string
          invoice_id?: string | null
          order_number: string
          processed_at?: string | null
          status?: string
          tax_decision?: Json | null
          tax_quote_id?: string | null
        }
        Update: {
          account_id?: string
          amount_eur?: number
          created_at?: string
          credits?: number
          id?: string
          invoice_id?: string | null
          order_number?: string
          processed_at?: string | null
          status?: string
          tax_decision?: Json | null
          tax_quote_id?: string | null
        }
        Relationships: []
      }
      purchase_tax_quotes: {
        Row: {
          account_id: string
          billing_country: string
          created_at: string
          credits: number
          customer_type: string
          decision: NonNullable<Json>
          environment: string
          gateway: string
          id: string
          product_code: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          billing_country: string
          created_at?: string
          credits: number
          customer_type: string
          decision: NonNullable<Json>
          environment: string
          gateway: string
          id?: string
          product_code: string
        }
        Update: {
          account_id?: string
          billing_country?: string
          created_at?: string
          credits?: number
          customer_type?: string
          decision?: NonNullable<Json>
          environment?: string
          gateway?: string
          id?: string
          product_code?: string
        }
        Relationships: []
      }
      revolut_orders: {
        Row: {
          account_id: string
          amount_minor: number
          created_at: string
          credited_at: string | null
          credits: number
          currency: string
          environment: string
          id: string
          reference: string
          revolut_order_id: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          amount_minor: number
          created_at?: string
          credited_at?: string | null
          credits: number
          currency?: string
          environment: string
          id?: string
          reference: string
          revolut_order_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          account_id?: string
          amount_minor?: number
          created_at?: string
          credited_at?: string | null
          credits?: number
          currency?: string
          environment?: string
          id?: string
          reference?: string
          revolut_order_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      revolut_sandbox_credits: {
        Row: {
          account_id: string
          credits: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          credits?: number
          updated_at?: string
        }
        Update: {
          account_id?: string
          credits?: number
          updated_at?: string
        }
        Relationships: []
      }
      revolut_webhook_events: {
        Row: {
          digest: string
          environment: string
          event: string | null
          received_at: string
          revolut_order_id: string | null
        }
        ComputedFields: never
        Insert: {
          digest: string
          environment: string
          event?: string | null
          received_at?: string
          revolut_order_id?: string | null
        }
        Update: {
          digest?: string
          environment?: string
          event?: string | null
          received_at?: string
          revolut_order_id?: string | null
        }
        Relationships: []
      }
      rpj_invoice_documents: {
        Row: {
          created_at: string
          download_token: string
          job_id: string
          pdf_base64: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          download_token?: string
          job_id: string
          pdf_base64: string
        }
        Update: {
          created_at?: string
          download_token?: string
          job_id?: string
          pdf_base64?: string
        }
        Relationships: [
          {
            foreignKeyName: "rpj_invoice_documents_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: true
            referencedRelation: "rpj_invoice_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      rpj_invoice_jobs: {
        Row: {
          accepted_at: string | null
          amount_minor: number
          billing: NonNullable<Json>
          category: string
          currency: string
          delivery_started: string | null
          description: string
          id: string
          invoice_no: string | null
          issued_at: string | null
          issuer_vat: string | null
          last_error: string | null
          last_rotation_reason: string | null
          locked_until: string | null
          next_attempt: string
          paid_at: string
          provider_message: string | null
          sale_key: string
          send_generation: number
          send_key: string | null
          sent_at: string | null
          series: string
          tax_country: string | null
          tax_decision: Json | null
          tax_note: string | null
          vat_rate: number | null
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          amount_minor: number
          billing: NonNullable<Json>
          category: string
          currency: string
          delivery_started?: string | null
          description: string
          id?: string
          invoice_no?: string | null
          issued_at?: string | null
          issuer_vat?: string | null
          last_error?: string | null
          last_rotation_reason?: string | null
          locked_until?: string | null
          next_attempt?: string
          paid_at: string
          provider_message?: string | null
          sale_key: string
          send_generation?: number
          send_key?: string | null
          sent_at?: string | null
          series: string
          tax_country?: string | null
          tax_decision?: Json | null
          tax_note?: string | null
          vat_rate?: number | null
        }
        Update: {
          accepted_at?: string | null
          amount_minor?: number
          billing?: NonNullable<Json>
          category?: string
          currency?: string
          delivery_started?: string | null
          description?: string
          id?: string
          invoice_no?: string | null
          issued_at?: string | null
          issuer_vat?: string | null
          last_error?: string | null
          last_rotation_reason?: string | null
          locked_until?: string | null
          next_attempt?: string
          paid_at?: string
          provider_message?: string | null
          sale_key?: string
          send_generation?: number
          send_key?: string | null
          sent_at?: string | null
          series?: string
          tax_country?: string | null
          tax_decision?: Json | null
          tax_note?: string | null
          vat_rate?: number | null
        }
        Relationships: []
      }
      rpj_invoice_tax_rules: {
        Row: {
          category: string
          country: string
          customer_type: string
          ends_before: string | null
          environment: string
          issuer_vat: string
          jurisdiction: string | null
          note: string
          rate: number
          rate_basis_points: number | null
          seller_registration_verified: boolean
          starts_on: string
          treatment: string | null
        }
        ComputedFields: never
        Insert: {
          category: string
          country: string
          customer_type: string
          ends_before?: string | null
          environment?: string
          issuer_vat: string
          jurisdiction?: string | null
          note: string
          rate: number
          rate_basis_points?: number | null
          seller_registration_verified?: boolean
          starts_on: string
          treatment?: string | null
        }
        Update: {
          category?: string
          country?: string
          customer_type?: string
          ends_before?: string | null
          environment?: string
          issuer_vat?: string
          jurisdiction?: string | null
          note?: string
          rate?: number
          rate_basis_points?: number | null
          seller_registration_verified?: boolean
          starts_on?: string
          treatment?: string | null
        }
        Relationships: []
      }
      rpj_invoice_worker: {
        Row: {
          dispatch_key: string
          singleton: boolean
        }
        ComputedFields: never
        Insert: {
          dispatch_key?: string
          singleton?: boolean
        }
        Update: {
          dispatch_key?: string
          singleton?: boolean
        }
        Relationships: []
      }
      spy_billing_details: {
        Row: {
          details: NonNullable<Json>
          gateway: string
          sale_reference: string
        }
        ComputedFields: never
        Insert: {
          details: NonNullable<Json>
          gateway: string
          sale_reference: string
        }
        Update: {
          details?: NonNullable<Json>
          gateway?: string
          sale_reference?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      claim_rpj_invoice: {
        Args: Record<PropertyKey, never>
        Returns: {
          accepted_at: string | null
          amount_minor: number
          billing: NonNullable<Json>
          category: string
          currency: string
          delivery_started: string | null
          description: string
          id: string
          invoice_no: string | null
          issued_at: string | null
          issuer_vat: string | null
          last_error: string | null
          last_rotation_reason: string | null
          locked_until: string | null
          next_attempt: string
          paid_at: string
          provider_message: string | null
          sale_key: string
          send_generation: number
          send_key: string | null
          sent_at: string | null
          series: string
          tax_country: string | null
          tax_decision: Json | null
          tax_note: string | null
          vat_rate: number | null
        }[]
        SetofOptions: {
          from: "*"
          to: "rpj_invoice_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      complete_spy_plisio: {
        Args: { p_id: string; p_reference: string }
        Returns: undefined
      }
      consume_credit_and_insert_analysis: {
        Args: {
          p_device: string
          p_file_name: string
          p_file_size: number
          p_result: Json
          p_user_id: string
        }
        Returns: {
          analysis_id: string
          remaining_credits: number
        }[]
      }
      is_admin: { Args: { _user_id: string }; Returns: boolean }
      legacy_stripe_apply: { Args: { _session_id: string }; Returns: string }
      mollie_apply_payment: {
        Args: {
          _amount_minor: number
          _currency: string
          _environment: string
          _order_id: string
          _payment_id: string
          _profile_id: string
          _reference: string
          _status: string
        }
        Returns: string
      }
      record_legal_acceptance: {
        Args: {
          p_document_hash: string
          p_document_text: string
          p_document_version: string
          p_ip: string
          p_locale: string
          p_signature: string
          p_user_agent: string
          p_user_id: string
        }
        Returns: string
      }
      reserve_spy_billing: {
        Args: { p_billing: Json; p_gateway: string; p_reference: string }
        Returns: undefined
      }
      revolut_apply_completed_order: {
        Args: { _amount_minor: number; _currency: string; _order_id: string }
        Returns: string
      }
      rpj_invoice_retry_sync: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      rpj_invoice_rotate_send_key: {
        Args: { p_expected: number; p_job: string; p_reason: string }
        Returns: {
          new_generation: number
          new_key: string
        }[]
      }
    }
    Enums: {
      [_ in never]: never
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
  public: {
    Enums: {},
  },
} as const
