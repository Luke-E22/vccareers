/**
 * Supabase database types for venturacountycareers.com, hand-written in the shape `supabase gen types
 * typescript` produces (the Supabase CLI cannot run on this machine). They must match
 * supabase/migrations exactly: supabase/tests/database-types.test.ts compares every table, view,
 * column, nullability, Insert optionality, enum and RPC here against the migrated database.
 *
 * Usage: createClient<Database>(url, key), or Tables<"employers_public">, TablesInsert<"news_posts">,
 * Enums<"region">. Prefer employers_public for every non-admin employer read: anon and employer
 * users have no access to the outreach columns of employers, so `select("*")` on employers fails
 * for them (list columns explicitly, or use the view).
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      /** Phase 6 (20261028003000_admin.sql): append-only admin log. Service role reads and inserts only. */
      admin_audit: {
        Row: {
          action: string;
          admin_email: string;
          changes: Json;
          created_at: string;
          id: string;
          target_id: string | null;
          target_table: string;
          updated_at: string;
        };
        Insert: {
          action: string;
          admin_email: string;
          changes?: Json;
          created_at?: string;
          id?: string;
          target_id?: string | null;
          target_table: string;
          updated_at?: string;
        };
        Update: {
          action?: string;
          admin_email?: string;
          changes?: Json;
          created_at?: string;
          id?: string;
          target_id?: string | null;
          target_table?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      career_types: {
        Row: {
          created_at: string;
          day_in_life: string[];
          description: string | null;
          education_level: Database["public"]["Enums"]["education_level"] | null;
          entry_pay_annual: number | null;
          id: string;
          in_demand: boolean;
          in_demand_basis: string | null;
          industry_id: string | null;
          median_pay_annual: number | null;
          onet_codes: string[];
          openings_annual: number | null;
          openings_as_of: string | null;
          openings_source: string | null;
          paid_training: boolean;
          pay_as_of: string | null;
          pay_source: string | null;
          published: boolean;
          related_slugs: string[];
          riasec: Json | null;
          riasec_source: string | null;
          schedule: Database["public"]["Enums"]["career_schedule"] | null;
          setting: Database["public"]["Enums"]["career_setting"] | null;
          skills: string[];
          slug: string;
          summary: string | null;
          title: string;
          training_years_max: number | null;
          training_years_min: number | null;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          day_in_life?: string[];
          description?: string | null;
          education_level?: Database["public"]["Enums"]["education_level"] | null;
          entry_pay_annual?: number | null;
          id?: string;
          in_demand?: boolean;
          in_demand_basis?: string | null;
          industry_id?: string | null;
          median_pay_annual?: number | null;
          onet_codes?: string[];
          openings_annual?: number | null;
          openings_as_of?: string | null;
          openings_source?: string | null;
          paid_training?: boolean;
          pay_as_of?: string | null;
          pay_source?: string | null;
          published?: boolean;
          related_slugs?: string[];
          riasec?: Json | null;
          riasec_source?: string | null;
          schedule?: Database["public"]["Enums"]["career_schedule"] | null;
          setting?: Database["public"]["Enums"]["career_setting"] | null;
          skills?: string[];
          slug: string;
          summary?: string | null;
          title: string;
          training_years_max?: number | null;
          training_years_min?: number | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          day_in_life?: string[];
          description?: string | null;
          education_level?: Database["public"]["Enums"]["education_level"] | null;
          entry_pay_annual?: number | null;
          id?: string;
          in_demand?: boolean;
          in_demand_basis?: string | null;
          industry_id?: string | null;
          median_pay_annual?: number | null;
          onet_codes?: string[];
          openings_annual?: number | null;
          openings_as_of?: string | null;
          openings_source?: string | null;
          paid_training?: boolean;
          pay_as_of?: string | null;
          pay_source?: string | null;
          published?: boolean;
          related_slugs?: string[];
          riasec?: Json | null;
          riasec_source?: string | null;
          schedule?: Database["public"]["Enums"]["career_schedule"] | null;
          setting?: Database["public"]["Enums"]["career_setting"] | null;
          skills?: string[];
          slug?: string;
          summary?: string | null;
          title?: string;
          training_years_max?: number | null;
          training_years_min?: number | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "career_types_industry_id_fkey";
            columns: ["industry_id"];
            isOneToOne: false;
            referencedRelation: "industries";
            referencedColumns: ["id"];
          },
        ];
      };
      contact_messages: {
        Row: {
          created_at: string;
          email: string;
          /** Phase 6 (20261028003200_admin_ops.sql): when admin marked it handled; null while open. */
          handled_at: string | null;
          id: string;
          message: string;
          name: string;
          organization: string | null;
          role: string | null;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          email: string;
          handled_at?: string | null;
          id?: string;
          message: string;
          name: string;
          organization?: string | null;
          role?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          handled_at?: string | null;
          id?: string;
          message?: string;
          name?: string;
          organization?: string | null;
          role?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      employer_career_types: {
        Row: {
          career_type_id: string;
          created_at: string;
          employer_id: string;
          id: string;
          note: string | null;
          source_url: string | null;
          updated_at: string;
        };
        Insert: {
          career_type_id: string;
          created_at?: string;
          employer_id: string;
          id?: string;
          note?: string | null;
          source_url?: string | null;
          updated_at?: string;
        };
        Update: {
          career_type_id?: string;
          created_at?: string;
          employer_id?: string;
          id?: string;
          note?: string | null;
          source_url?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "employer_career_types_career_type_id_fkey";
            columns: ["career_type_id"];
            isOneToOne: false;
            referencedRelation: "career_types";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "employer_career_types_employer_id_fkey";
            columns: ["employer_id"];
            isOneToOne: false;
            referencedRelation: "employers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "employer_career_types_employer_id_fkey";
            columns: ["employer_id"];
            isOneToOne: false;
            referencedRelation: "employers_public";
            referencedColumns: ["id"];
          },
        ];
      };
      employer_events: {
        Row: {
          created_at: string;
          employer_id: string;
          id: string;
          kind: Database["public"]["Enums"]["employer_event_kind"];
          news_post_id: string | null;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          employer_id: string;
          id?: string;
          kind: Database["public"]["Enums"]["employer_event_kind"];
          news_post_id?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          employer_id?: string;
          id?: string;
          kind?: Database["public"]["Enums"]["employer_event_kind"];
          news_post_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "employer_events_employer_id_fkey";
            columns: ["employer_id"];
            isOneToOne: false;
            referencedRelation: "employers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "employer_events_employer_id_fkey";
            columns: ["employer_id"];
            isOneToOne: false;
            referencedRelation: "employers_public";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "employer_events_news_post_id_fkey";
            columns: ["news_post_id"];
            isOneToOne: false;
            referencedRelation: "news_posts";
            referencedColumns: ["id"];
          },
        ];
      };
      employer_inquiries: {
        Row: {
          created_at: string;
          email: string;
          /** Phase 6 (20261028003200_admin_ops.sql): when admin marked it handled; null while open. */
          handled_at: string | null;
          id: string;
          message: string;
          name: string;
          organization: string | null;
          role: string | null;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          email: string;
          handled_at?: string | null;
          id?: string;
          message: string;
          name: string;
          organization?: string | null;
          role?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          handled_at?: string | null;
          id?: string;
          message?: string;
          name?: string;
          organization?: string | null;
          role?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      employer_stats_daily: {
        Row: {
          created_at: string;
          date: string;
          employer_id: string;
          featured_appearances: number;
          featured_clicks: number;
          id: string;
          outbound_clicks: number;
          post_clicks: number;
          post_views: number;
          profile_views: number;
          results_appearances: number;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          date: string;
          employer_id: string;
          featured_appearances?: number;
          featured_clicks?: number;
          id?: string;
          outbound_clicks?: number;
          post_clicks?: number;
          post_views?: number;
          profile_views?: number;
          results_appearances?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          date?: string;
          employer_id?: string;
          featured_appearances?: number;
          featured_clicks?: number;
          id?: string;
          outbound_clicks?: number;
          post_clicks?: number;
          post_views?: number;
          profile_views?: number;
          results_appearances?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "employer_stats_daily_employer_id_fkey";
            columns: ["employer_id"];
            isOneToOne: false;
            referencedRelation: "employers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "employer_stats_daily_employer_id_fkey";
            columns: ["employer_id"];
            isOneToOne: false;
            referencedRelation: "employers_public";
            referencedColumns: ["id"];
          },
        ];
      };
      employer_users: {
        Row: {
          accepted_at: string | null;
          created_at: string;
          employer_id: string;
          id: string;
          invited_at: string;
          role: Database["public"]["Enums"]["employer_user_role"];
          updated_at: string;
          user_id: string;
        };
        Insert: {
          accepted_at?: string | null;
          created_at?: string;
          employer_id: string;
          id?: string;
          invited_at?: string;
          role?: Database["public"]["Enums"]["employer_user_role"];
          updated_at?: string;
          user_id: string;
        };
        Update: {
          accepted_at?: string | null;
          created_at?: string;
          employer_id?: string;
          id?: string;
          invited_at?: string;
          role?: Database["public"]["Enums"]["employer_user_role"];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "employer_users_employer_id_fkey";
            columns: ["employer_id"];
            isOneToOne: false;
            referencedRelation: "employers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "employer_users_employer_id_fkey";
            columns: ["employer_id"];
            isOneToOne: false;
            referencedRelation: "employers_public";
            referencedColumns: ["id"];
          },
        ];
      };
      employers: {
        Row: {
          careers_url: string | null;
          cities: string[];
          claim_pending: boolean;
          claim_requested_email: string | null;
          claimed_at: string | null;
          contact_email: string | null;
          contact_name: string | null;
          contact_phone: string | null;
          contact_title: string | null;
          created_at: string;
          description: string | null;
          email_domain: string | null;
          hq_city: string | null;
          id: string;
          industry_id: string | null;
          last_contacted_at: string | null;
          logo_url: string | null;
          name: string;
          next_followup_at: string | null;
          outreach_notes: string | null;
          outreach_status: Database["public"]["Enums"]["outreach_status"];
          priority: number | null;
          published: boolean;
          region: Database["public"]["Enums"]["region"][];
          search_text: string;
          search_vector: unknown;
          sector: Database["public"]["Enums"]["employer_sector"] | null;
          size: Database["public"]["Enums"]["size_band"] | null;
          slug: string;
          source: string | null;
          source_url: string | null;
          status: Database["public"]["Enums"]["employer_status"];
          summary: string | null;
          updated_at: string;
          website: string | null;
        };
        Insert: {
          careers_url?: string | null;
          cities?: string[];
          claim_pending?: boolean;
          claim_requested_email?: string | null;
          claimed_at?: string | null;
          contact_email?: string | null;
          contact_name?: string | null;
          contact_phone?: string | null;
          contact_title?: string | null;
          created_at?: string;
          description?: string | null;
          email_domain?: string | null;
          hq_city?: string | null;
          id?: string;
          industry_id?: string | null;
          last_contacted_at?: string | null;
          logo_url?: string | null;
          name: string;
          next_followup_at?: string | null;
          outreach_notes?: string | null;
          outreach_status?: Database["public"]["Enums"]["outreach_status"];
          priority?: number | null;
          published?: boolean;
          /** Derived from cities by trigger; a written value is replaced. */
          region?: Database["public"]["Enums"]["region"][];
          /** Maintained by trigger. */
          search_text?: string;
          /** Maintained by trigger. */
          search_vector?: unknown;
          sector?: Database["public"]["Enums"]["employer_sector"] | null;
          size?: Database["public"]["Enums"]["size_band"] | null;
          slug: string;
          source?: string | null;
          source_url?: string | null;
          status?: Database["public"]["Enums"]["employer_status"];
          summary?: string | null;
          updated_at?: string;
          website?: string | null;
        };
        Update: {
          careers_url?: string | null;
          cities?: string[];
          claim_pending?: boolean;
          claim_requested_email?: string | null;
          claimed_at?: string | null;
          contact_email?: string | null;
          contact_name?: string | null;
          contact_phone?: string | null;
          contact_title?: string | null;
          created_at?: string;
          description?: string | null;
          email_domain?: string | null;
          hq_city?: string | null;
          id?: string;
          industry_id?: string | null;
          last_contacted_at?: string | null;
          logo_url?: string | null;
          name?: string;
          next_followup_at?: string | null;
          outreach_notes?: string | null;
          outreach_status?: Database["public"]["Enums"]["outreach_status"];
          priority?: number | null;
          published?: boolean;
          region?: Database["public"]["Enums"]["region"][];
          search_text?: string;
          search_vector?: unknown;
          sector?: Database["public"]["Enums"]["employer_sector"] | null;
          size?: Database["public"]["Enums"]["size_band"] | null;
          slug?: string;
          source?: string | null;
          source_url?: string | null;
          status?: Database["public"]["Enums"]["employer_status"];
          summary?: string | null;
          updated_at?: string;
          website?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "employers_industry_id_fkey";
            columns: ["industry_id"];
            isOneToOne: false;
            referencedRelation: "industries";
            referencedColumns: ["id"];
          },
        ];
      };
      featured_placements: {
        Row: {
          created_at: string;
          employer_id: string;
          ends_at: string | null;
          id: string;
          notes: string | null;
          starts_at: string | null;
          status: Database["public"]["Enums"]["featured_status"];
          stripe_subscription_item_id: string | null;
          updated_at: string;
          weight: number;
        };
        Insert: {
          created_at?: string;
          employer_id: string;
          ends_at?: string | null;
          id?: string;
          notes?: string | null;
          starts_at?: string | null;
          status?: Database["public"]["Enums"]["featured_status"];
          stripe_subscription_item_id?: string | null;
          updated_at?: string;
          weight?: number;
        };
        Update: {
          created_at?: string;
          employer_id?: string;
          ends_at?: string | null;
          id?: string;
          notes?: string | null;
          starts_at?: string | null;
          status?: Database["public"]["Enums"]["featured_status"];
          stripe_subscription_item_id?: string | null;
          updated_at?: string;
          weight?: number;
        };
        Relationships: [
          {
            foreignKeyName: "featured_placements_employer_id_fkey";
            columns: ["employer_id"];
            isOneToOne: false;
            referencedRelation: "employers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "featured_placements_employer_id_fkey";
            columns: ["employer_id"];
            isOneToOne: false;
            referencedRelation: "employers_public";
            referencedColumns: ["id"];
          },
        ];
      };
      gov_agencies: {
        Row: {
          access: string;
          available: boolean;
          catalog_generated_at: string | null;
          class_count: number;
          class_specs_url: string | null;
          created_at: string;
          employer_id: string | null;
          hr_url: string;
          id: string;
          jobs_url: string;
          kind: string;
          name: string;
          neogov_slug: string | null;
          parser_name: string | null;
          parser_version: string | null;
          pay_schedule_page_url: string;
          platform: string;
          published: boolean;
          reuse_status: string;
          show_mq_text: boolean;
          slug: string;
          sort_order: number;
          source_hash: string | null;
          unavailable_note: string | null;
          updated_at: string;
          with_pay_count: number;
        };
        Insert: {
          access: string;
          available?: boolean;
          catalog_generated_at?: string | null;
          class_count?: number;
          class_specs_url?: string | null;
          created_at?: string;
          employer_id?: string | null;
          hr_url: string;
          id?: string;
          jobs_url: string;
          kind: string;
          name: string;
          neogov_slug?: string | null;
          parser_name?: string | null;
          parser_version?: string | null;
          pay_schedule_page_url: string;
          platform: string;
          published?: boolean;
          reuse_status: string;
          show_mq_text?: boolean;
          slug: string;
          sort_order?: number;
          source_hash?: string | null;
          unavailable_note?: string | null;
          updated_at?: string;
          with_pay_count?: number;
        };
        Update: {
          access?: string;
          available?: boolean;
          catalog_generated_at?: string | null;
          class_count?: number;
          class_specs_url?: string | null;
          created_at?: string;
          employer_id?: string | null;
          hr_url?: string;
          id?: string;
          jobs_url?: string;
          kind?: string;
          name?: string;
          neogov_slug?: string | null;
          parser_name?: string | null;
          parser_version?: string | null;
          pay_schedule_page_url?: string;
          platform?: string;
          published?: boolean;
          reuse_status?: string;
          show_mq_text?: boolean;
          slug?: string;
          sort_order?: number;
          source_hash?: string | null;
          unavailable_note?: string | null;
          updated_at?: string;
          with_pay_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: "gov_agencies_employer_id_fkey";
            columns: ["employer_id"];
            isOneToOne: false;
            referencedRelation: "employers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gov_agencies_employer_id_fkey";
            columns: ["employer_id"];
            isOneToOne: false;
            referencedRelation: "employers_public";
            referencedColumns: ["id"];
          },
        ];
      };
      gov_class_career_types: {
        Row: {
          agency_id: string;
          career_type_id: string | null;
          career_type_slug: string;
          class_id: string;
          created_at: string;
          id: string;
          match_basis: string;
          published: boolean;
          review_status: string;
          rule: string | null;
          source_hash: string | null;
          updated_at: string;
        };
        Insert: {
          agency_id: string;
          career_type_id?: string | null;
          career_type_slug: string;
          class_id: string;
          created_at?: string;
          id?: string;
          match_basis: string;
          published?: boolean;
          review_status?: string;
          rule?: string | null;
          source_hash?: string | null;
          updated_at?: string;
        };
        Update: {
          agency_id?: string;
          career_type_id?: string | null;
          career_type_slug?: string;
          class_id?: string;
          created_at?: string;
          id?: string;
          match_basis?: string;
          published?: boolean;
          review_status?: string;
          rule?: string | null;
          source_hash?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gov_class_career_types_agency_id_fkey";
            columns: ["agency_id"];
            isOneToOne: false;
            referencedRelation: "gov_agencies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gov_class_career_types_career_type_id_fkey";
            columns: ["career_type_id"];
            isOneToOne: false;
            referencedRelation: "career_types";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gov_class_career_types_class_id_fkey";
            columns: ["class_id"];
            isOneToOne: false;
            referencedRelation: "gov_job_classes";
            referencedColumns: ["id"];
          },
        ];
      };
      gov_class_pay: {
        Row: {
          agency_id: string;
          annual_basis: string;
          annual_max: number;
          annual_min: number;
          bargaining_unit: string | null;
          class_id: string;
          created_at: string;
          effective_from: string | null;
          hours_per_year: number;
          id: string;
          label: string;
          pay_max: number;
          pay_min: number;
          pay_steps: Json | null;
          pay_unit: string;
          position: number;
          published: boolean;
          raw_row: string;
          source_document_id: string;
          source_hash: string | null;
          updated_at: string;
        };
        Insert: {
          agency_id: string;
          annual_basis: string;
          annual_max: number;
          annual_min: number;
          bargaining_unit?: string | null;
          class_id: string;
          created_at?: string;
          effective_from?: string | null;
          hours_per_year: number;
          id?: string;
          label: string;
          pay_max: number;
          pay_min: number;
          pay_steps?: Json | null;
          pay_unit: string;
          position: number;
          published?: boolean;
          raw_row: string;
          source_document_id: string;
          source_hash?: string | null;
          updated_at?: string;
        };
        Update: {
          agency_id?: string;
          annual_basis?: string;
          annual_max?: number;
          annual_min?: number;
          bargaining_unit?: string | null;
          class_id?: string;
          created_at?: string;
          effective_from?: string | null;
          hours_per_year?: number;
          id?: string;
          label?: string;
          pay_max?: number;
          pay_min?: number;
          pay_steps?: Json | null;
          pay_unit?: string;
          position?: number;
          published?: boolean;
          raw_row?: string;
          source_document_id?: string;
          source_hash?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gov_class_pay_agency_id_fkey";
            columns: ["agency_id"];
            isOneToOne: false;
            referencedRelation: "gov_agencies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gov_class_pay_class_id_fkey";
            columns: ["class_id"];
            isOneToOne: false;
            referencedRelation: "gov_job_classes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gov_class_pay_source_document_id_fkey";
            columns: ["source_document_id"];
            isOneToOne: false;
            referencedRelation: "gov_source_documents";
            referencedColumns: ["id"];
          },
        ];
      };
      gov_job_classes: {
        Row: {
          agency_id: string;
          annual_basis: string | null;
          annual_max: number | null;
          annual_min: number | null;
          at_will: boolean | null;
          attached_by: string | null;
          bargaining_unit: string | null;
          caveats: string[];
          class_code: string | null;
          class_key: string;
          class_spec_url: string | null;
          collapsed_into_key: string | null;
          confidential: boolean;
          created_at: string;
          employment_type: string;
          flsa_status: string | null;
          hours_per_year: number | null;
          id: string;
          lane: string | null;
          level: string | null;
          lifecycle: string;
          openings_url: string | null;
          pay_effective_from: string | null;
          pay_max: number | null;
          pay_min: number | null;
          pay_steps: Json | null;
          pay_unit: string | null;
          pay_withheld: boolean;
          published: boolean;
          range_code: string | null;
          raw_row: string | null;
          series_id: string | null;
          series_position: number | null;
          series_slugs: string[];
          slug: string;
          source_document_id: string;
          source_hash: string | null;
          title: string;
          title_normalized: string;
          track: string | null;
          union_code: string | null;
          updated_at: string;
        };
        Insert: {
          agency_id: string;
          annual_basis?: string | null;
          annual_max?: number | null;
          annual_min?: number | null;
          at_will?: boolean | null;
          attached_by?: string | null;
          bargaining_unit?: string | null;
          caveats?: string[];
          class_code?: string | null;
          class_key: string;
          class_spec_url?: string | null;
          collapsed_into_key?: string | null;
          confidential?: boolean;
          created_at?: string;
          employment_type?: string;
          flsa_status?: string | null;
          hours_per_year?: number | null;
          id?: string;
          lane?: string | null;
          level?: string | null;
          lifecycle?: string;
          openings_url?: string | null;
          pay_effective_from?: string | null;
          pay_max?: number | null;
          pay_min?: number | null;
          pay_steps?: Json | null;
          pay_unit?: string | null;
          pay_withheld?: boolean;
          published?: boolean;
          range_code?: string | null;
          raw_row?: string | null;
          series_id?: string | null;
          series_position?: number | null;
          series_slugs?: string[];
          slug: string;
          source_document_id: string;
          source_hash?: string | null;
          title: string;
          title_normalized: string;
          track?: string | null;
          union_code?: string | null;
          updated_at?: string;
        };
        Update: {
          agency_id?: string;
          annual_basis?: string | null;
          annual_max?: number | null;
          annual_min?: number | null;
          at_will?: boolean | null;
          attached_by?: string | null;
          bargaining_unit?: string | null;
          caveats?: string[];
          class_code?: string | null;
          class_key?: string;
          class_spec_url?: string | null;
          collapsed_into_key?: string | null;
          confidential?: boolean;
          created_at?: string;
          employment_type?: string;
          flsa_status?: string | null;
          hours_per_year?: number | null;
          id?: string;
          lane?: string | null;
          level?: string | null;
          lifecycle?: string;
          openings_url?: string | null;
          pay_effective_from?: string | null;
          pay_max?: number | null;
          pay_min?: number | null;
          pay_steps?: Json | null;
          pay_unit?: string | null;
          pay_withheld?: boolean;
          published?: boolean;
          range_code?: string | null;
          raw_row?: string | null;
          series_id?: string | null;
          series_position?: number | null;
          series_slugs?: string[];
          slug?: string;
          source_document_id?: string;
          source_hash?: string | null;
          title?: string;
          title_normalized?: string;
          track?: string | null;
          union_code?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gov_job_classes_agency_id_fkey";
            columns: ["agency_id"];
            isOneToOne: false;
            referencedRelation: "gov_agencies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gov_job_classes_series_id_fkey";
            columns: ["series_id"];
            isOneToOne: false;
            referencedRelation: "gov_series";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gov_job_classes_source_document_id_fkey";
            columns: ["source_document_id"];
            isOneToOne: false;
            referencedRelation: "gov_source_documents";
            referencedColumns: ["id"];
          },
        ];
      };
      gov_ladder_edges: {
        Row: {
          agency_id: string;
          basis_section: string;
          basis_text: string;
          confidence: number;
          created_at: string;
          derived_by: string;
          from_class_id: string;
          held_for_review: boolean;
          id: string;
          published: boolean;
          reason: string | null;
          relation: string;
          required_years: number | null;
          review_note: string | null;
          review_status: string;
          series_id: string | null;
          source_document_id: string | null;
          source_hash: string | null;
          to_class_id: string;
          updated_at: string;
        };
        Insert: {
          agency_id: string;
          basis_section: string;
          basis_text: string;
          confidence: number;
          created_at?: string;
          derived_by: string;
          from_class_id: string;
          held_for_review?: boolean;
          id?: string;
          published?: boolean;
          reason?: string | null;
          relation: string;
          required_years?: number | null;
          review_note?: string | null;
          review_status?: string;
          series_id?: string | null;
          source_document_id?: string | null;
          source_hash?: string | null;
          to_class_id: string;
          updated_at?: string;
        };
        Update: {
          agency_id?: string;
          basis_section?: string;
          basis_text?: string;
          confidence?: number;
          created_at?: string;
          derived_by?: string;
          from_class_id?: string;
          held_for_review?: boolean;
          id?: string;
          published?: boolean;
          reason?: string | null;
          relation?: string;
          required_years?: number | null;
          review_note?: string | null;
          review_status?: string;
          series_id?: string | null;
          source_document_id?: string | null;
          source_hash?: string | null;
          to_class_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gov_ladder_edges_agency_id_fkey";
            columns: ["agency_id"];
            isOneToOne: false;
            referencedRelation: "gov_agencies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gov_ladder_edges_from_class_id_fkey";
            columns: ["from_class_id"];
            isOneToOne: false;
            referencedRelation: "gov_job_classes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gov_ladder_edges_series_id_fkey";
            columns: ["series_id"];
            isOneToOne: false;
            referencedRelation: "gov_series";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gov_ladder_edges_source_document_id_fkey";
            columns: ["source_document_id"];
            isOneToOne: false;
            referencedRelation: "gov_source_documents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gov_ladder_edges_to_class_id_fkey";
            columns: ["to_class_id"];
            isOneToOne: false;
            referencedRelation: "gov_job_classes";
            referencedColumns: ["id"];
          },
        ];
      };
      gov_openings: {
        Row: {
          agency_id: string;
          class_id: string | null;
          closes_on: string | null;
          created_at: string;
          external_id: string | null;
          id: string;
          posted_on: string | null;
          promotional_only: boolean;
          published: boolean;
          source: string;
          title: string;
          updated_at: string;
          url: string;
        };
        Insert: {
          agency_id: string;
          class_id?: string | null;
          closes_on?: string | null;
          created_at?: string;
          external_id?: string | null;
          id?: string;
          posted_on?: string | null;
          promotional_only?: boolean;
          published?: boolean;
          source: string;
          title: string;
          updated_at?: string;
          url: string;
        };
        Update: {
          agency_id?: string;
          class_id?: string | null;
          closes_on?: string | null;
          created_at?: string;
          external_id?: string | null;
          id?: string;
          posted_on?: string | null;
          promotional_only?: boolean;
          published?: boolean;
          source?: string;
          title?: string;
          updated_at?: string;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gov_openings_agency_id_fkey";
            columns: ["agency_id"];
            isOneToOne: false;
            referencedRelation: "gov_agencies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gov_openings_class_id_fkey";
            columns: ["class_id"];
            isOneToOne: false;
            referencedRelation: "gov_job_classes";
            referencedColumns: ["id"];
          },
        ];
      };
      gov_series: {
        Row: {
          agency_id: string;
          career_type_slugs: string[];
          created_at: string;
          derived_by: string;
          id: string;
          kind: string;
          name: string;
          published: boolean;
          series_key: string;
          slug: string;
          source_hash: string | null;
          updated_at: string;
        };
        Insert: {
          agency_id: string;
          career_type_slugs?: string[];
          created_at?: string;
          derived_by: string;
          id?: string;
          kind: string;
          name: string;
          published?: boolean;
          series_key: string;
          slug: string;
          source_hash?: string | null;
          updated_at?: string;
        };
        Update: {
          agency_id?: string;
          career_type_slugs?: string[];
          created_at?: string;
          derived_by?: string;
          id?: string;
          kind?: string;
          name?: string;
          published?: boolean;
          series_key?: string;
          slug?: string;
          source_hash?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gov_series_agency_id_fkey";
            columns: ["agency_id"];
            isOneToOne: false;
            referencedRelation: "gov_agencies";
            referencedColumns: ["id"];
          },
        ];
      };
      gov_source_documents: {
        Row: {
          access_method: string;
          adopted_date: string | null;
          adoption_ref: string | null;
          adoption_url: string | null;
          agency_id: string;
          bytes: number;
          created_at: string;
          doc_key: string;
          effective_date: string | null;
          id: string;
          kind: string;
          notes: string;
          published: boolean;
          retrieved_at: string;
          sha256: string;
          source_hash: string | null;
          status: string;
          title: string | null;
          updated_at: string;
          url: string;
        };
        Insert: {
          access_method: string;
          adopted_date?: string | null;
          adoption_ref?: string | null;
          adoption_url?: string | null;
          agency_id: string;
          bytes: number;
          created_at?: string;
          doc_key: string;
          effective_date?: string | null;
          id?: string;
          kind: string;
          notes?: string;
          published?: boolean;
          retrieved_at: string;
          sha256: string;
          source_hash?: string | null;
          status: string;
          title?: string | null;
          updated_at?: string;
          url: string;
        };
        Update: {
          access_method?: string;
          adopted_date?: string | null;
          adoption_ref?: string | null;
          adoption_url?: string | null;
          agency_id?: string;
          bytes?: number;
          created_at?: string;
          doc_key?: string;
          effective_date?: string | null;
          id?: string;
          kind?: string;
          notes?: string;
          published?: boolean;
          retrieved_at?: string;
          sha256?: string;
          source_hash?: string | null;
          status?: string;
          title?: string | null;
          updated_at?: string;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gov_source_documents_agency_id_fkey";
            columns: ["agency_id"];
            isOneToOne: false;
            referencedRelation: "gov_agencies";
            referencedColumns: ["id"];
          },
        ];
      };
      gov_starter_series: {
        Row: {
          agency_count: number;
          created_at: string;
          derived_by: string;
          id: string;
          ladder_agency_count: number;
          members: Json;
          name: string;
          position: number;
          published: boolean;
          scope: string;
          slug: string;
          source_hash: string | null;
          updated_at: string;
        };
        Insert: {
          agency_count: number;
          created_at?: string;
          derived_by: string;
          id?: string;
          ladder_agency_count?: number;
          members?: Json;
          name: string;
          position?: number;
          published?: boolean;
          scope: string;
          slug: string;
          source_hash?: string | null;
          updated_at?: string;
        };
        Update: {
          agency_count?: number;
          created_at?: string;
          derived_by?: string;
          id?: string;
          ladder_agency_count?: number;
          members?: Json;
          name?: string;
          position?: number;
          published?: boolean;
          scope?: string;
          slug?: string;
          source_hash?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      industries: {
        Row: {
          created_at: string;
          description: string | null;
          icon: string | null;
          id: string;
          name: string;
          slug: string;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          description?: string | null;
          icon?: string | null;
          id?: string;
          name: string;
          slug: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          icon?: string | null;
          id?: string;
          name?: string;
          slug?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      institutions: {
        Row: {
          city: string | null;
          created_at: string;
          id: string;
          name: string;
          slug: string;
          source_url: string | null;
          type: Database["public"]["Enums"]["institution_type"];
          updated_at: string;
          url: string | null;
        };
        Insert: {
          city?: string | null;
          created_at?: string;
          id?: string;
          name: string;
          slug: string;
          source_url?: string | null;
          type: Database["public"]["Enums"]["institution_type"];
          updated_at?: string;
          url?: string | null;
        };
        Update: {
          city?: string | null;
          created_at?: string;
          id?: string;
          name?: string;
          slug?: string;
          source_url?: string | null;
          type?: Database["public"]["Enums"]["institution_type"];
          updated_at?: string;
          url?: string | null;
        };
        Relationships: [];
      };
      memberships: {
        Row: {
          cancel_at: string | null;
          created_at: string;
          current_period_end: string | null;
          current_period_start: string | null;
          employer_id: string;
          grace_until: string | null;
          id: string;
          status: Database["public"]["Enums"]["membership_status"];
          stripe_customer_id: string | null;
          stripe_subscription_id: string | null;
          tier: Database["public"]["Enums"]["membership_tier"];
          updated_at: string;
        };
        Insert: {
          cancel_at?: string | null;
          created_at?: string;
          current_period_end?: string | null;
          current_period_start?: string | null;
          employer_id: string;
          /** Defaults to current_period_end + 14 days when left null. */
          grace_until?: string | null;
          id?: string;
          status: Database["public"]["Enums"]["membership_status"];
          stripe_customer_id?: string | null;
          stripe_subscription_id?: string | null;
          tier: Database["public"]["Enums"]["membership_tier"];
          updated_at?: string;
        };
        Update: {
          cancel_at?: string | null;
          created_at?: string;
          current_period_end?: string | null;
          current_period_start?: string | null;
          employer_id?: string;
          grace_until?: string | null;
          id?: string;
          status?: Database["public"]["Enums"]["membership_status"];
          stripe_customer_id?: string | null;
          stripe_subscription_id?: string | null;
          tier?: Database["public"]["Enums"]["membership_tier"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "memberships_employer_id_fkey";
            columns: ["employer_id"];
            isOneToOne: false;
            referencedRelation: "employers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "memberships_employer_id_fkey";
            columns: ["employer_id"];
            isOneToOne: false;
            referencedRelation: "employers_public";
            referencedColumns: ["id"];
          },
        ];
      };
      news_posts: {
        Row: {
          body: string;
          created_at: string;
          employer_id: string;
          event_location: string | null;
          event_starts_at: string | null;
          excerpt: string | null;
          id: string;
          link_label: string | null;
          link_url: string | null;
          period_key: string | null;
          published_at: string | null;
          reported_count: number;
          slug: string;
          status: Database["public"]["Enums"]["news_status"];
          title: string;
          type: Database["public"]["Enums"]["news_type"];
          updated_at: string;
        };
        Insert: {
          body?: string;
          created_at?: string;
          employer_id: string;
          event_location?: string | null;
          event_starts_at?: string | null;
          excerpt?: string | null;
          id?: string;
          link_label?: string | null;
          link_url?: string | null;
          period_key?: string | null;
          published_at?: string | null;
          reported_count?: number;
          slug: string;
          status?: Database["public"]["Enums"]["news_status"];
          title: string;
          type: Database["public"]["Enums"]["news_type"];
          updated_at?: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          employer_id?: string;
          event_location?: string | null;
          event_starts_at?: string | null;
          excerpt?: string | null;
          id?: string;
          link_label?: string | null;
          link_url?: string | null;
          period_key?: string | null;
          published_at?: string | null;
          reported_count?: number;
          slug?: string;
          status?: Database["public"]["Enums"]["news_status"];
          title?: string;
          type?: Database["public"]["Enums"]["news_type"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "news_posts_employer_id_fkey";
            columns: ["employer_id"];
            isOneToOne: false;
            referencedRelation: "employers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "news_posts_employer_id_fkey";
            columns: ["employer_id"];
            isOneToOne: false;
            referencedRelation: "employers_public";
            referencedColumns: ["id"];
          },
        ];
      };
      pathway_steps: {
        Row: {
          body: string | null;
          career_type_id: string;
          cost_text: string | null;
          created_at: string;
          duration_text: string | null;
          id: string;
          institution_id: string | null;
          position: number;
          source_url: string | null;
          title: string;
          updated_at: string;
          url: string | null;
        };
        Insert: {
          body?: string | null;
          career_type_id: string;
          cost_text?: string | null;
          created_at?: string;
          duration_text?: string | null;
          id?: string;
          institution_id?: string | null;
          position: number;
          source_url?: string | null;
          title: string;
          updated_at?: string;
          url?: string | null;
        };
        Update: {
          body?: string | null;
          career_type_id?: string;
          cost_text?: string | null;
          created_at?: string;
          duration_text?: string | null;
          id?: string;
          institution_id?: string | null;
          position?: number;
          source_url?: string | null;
          title?: string;
          updated_at?: string;
          url?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pathway_steps_career_type_id_fkey";
            columns: ["career_type_id"];
            isOneToOne: false;
            referencedRelation: "career_types";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pathway_steps_institution_id_fkey";
            columns: ["institution_id"];
            isOneToOne: false;
            referencedRelation: "institutions";
            referencedColumns: ["id"];
          },
        ];
      };
      quiz_sessions: {
        Row: {
          answers: Json;
          created_at: string;
          current_status: string | null;
          employer_slugs_shown: string[];
          featured_employer_id: string | null;
          id: string;
          quiz_version: number;
          region: Database["public"]["Enums"]["region"] | null;
          result_slugs: string[];
          school_code: string | null;
          scores: Json;
          updated_at: string;
        };
        Insert: {
          answers: Json;
          created_at?: string;
          current_status?: string | null;
          employer_slugs_shown?: string[];
          featured_employer_id?: string | null;
          id?: string;
          quiz_version: number;
          region?: Database["public"]["Enums"]["region"] | null;
          result_slugs?: string[];
          school_code?: string | null;
          scores: Json;
          updated_at?: string;
        };
        Update: {
          answers?: Json;
          created_at?: string;
          current_status?: string | null;
          employer_slugs_shown?: string[];
          featured_employer_id?: string | null;
          id?: string;
          quiz_version?: number;
          region?: Database["public"]["Enums"]["region"] | null;
          result_slugs?: string[];
          school_code?: string | null;
          scores?: Json;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "quiz_sessions_featured_employer_id_fkey";
            columns: ["featured_employer_id"];
            isOneToOne: false;
            referencedRelation: "employers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quiz_sessions_featured_employer_id_fkey";
            columns: ["featured_employer_id"];
            isOneToOne: false;
            referencedRelation: "employers_public";
            referencedColumns: ["id"];
          },
        ];
      };
      /** Phase 6 (20261028003200_admin_ops.sql): quiz starts per county day and school code. Service role only. */
      quiz_starts_daily: {
        Row: {
          created_at: string;
          date: string;
          id: string;
          school_code: string | null;
          starts: number;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          date: string;
          id?: string;
          school_code?: string | null;
          starts?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          date?: string;
          id?: string;
          school_code?: string | null;
          starts?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      rate_limits: {
        Row: {
          count: number;
          created_at: string;
          key: string;
          updated_at: string;
          window_start: string;
        };
        Insert: {
          count?: number;
          created_at?: string;
          key: string;
          updated_at?: string;
          window_start: string;
        };
        Update: {
          count?: number;
          created_at?: string;
          key?: string;
          updated_at?: string;
          window_start?: string;
        };
        Relationships: [];
      };
      school_codes: {
        Row: {
          active: boolean;
          code: string;
          contact_email: string | null;
          contact_name: string | null;
          created_at: string;
          district: string | null;
          id: string;
          school_name: string;
          updated_at: string;
        };
        Insert: {
          active?: boolean;
          code: string;
          contact_email?: string | null;
          contact_name?: string | null;
          created_at?: string;
          district?: string | null;
          id?: string;
          school_name: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          code?: string;
          contact_email?: string | null;
          contact_name?: string | null;
          created_at?: string;
          district?: string | null;
          id?: string;
          school_name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      school_inquiries: {
        Row: {
          created_at: string;
          email: string;
          /** Phase 6 (20261028003200_admin_ops.sql): when admin marked it handled; null while open. */
          handled_at: string | null;
          id: string;
          message: string;
          name: string;
          organization: string | null;
          role: string | null;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          email: string;
          handled_at?: string | null;
          id?: string;
          message: string;
          name: string;
          organization?: string | null;
          role?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          handled_at?: string | null;
          id?: string;
          message?: string;
          name?: string;
          organization?: string | null;
          role?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      stripe_events: {
        Row: {
          created_at: string;
          id: string;
          processed_at: string | null;
          received_at: string;
          type: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id: string;
          processed_at?: string | null;
          received_at?: string;
          type: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          processed_at?: string | null;
          received_at?: string;
          type?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      subscribers: {
        Row: {
          audience: Database["public"]["Enums"]["audience"] | null;
          confirmed: boolean;
          consent_at: string | null;
          created_at: string;
          email: string;
          id: string;
          source: string | null;
          unsubscribed_at: string | null;
          updated_at: string;
          zip: string | null;
        };
        Insert: {
          audience?: Database["public"]["Enums"]["audience"] | null;
          confirmed?: boolean;
          consent_at?: string | null;
          created_at?: string;
          /** Lowercased and trimmed by trigger. */
          email: string;
          id?: string;
          source?: string | null;
          unsubscribed_at?: string | null;
          updated_at?: string;
          zip?: string | null;
        };
        Update: {
          audience?: Database["public"]["Enums"]["audience"] | null;
          confirmed?: boolean;
          consent_at?: string | null;
          created_at?: string;
          email?: string;
          id?: string;
          source?: string | null;
          unsubscribed_at?: string | null;
          updated_at?: string;
          zip?: string | null;
        };
        Relationships: [];
      };
    };
    Views: {
      employers_public: {
        Row: {
          careers_url: string | null;
          cities: string[];
          claimed_at: string | null;
          created_at: string;
          description: string | null;
          hq_city: string | null;
          id: string;
          industry_id: string | null;
          logo_url: string | null;
          name: string;
          published: boolean;
          region: Database["public"]["Enums"]["region"][];
          sector: Database["public"]["Enums"]["employer_sector"] | null;
          size: Database["public"]["Enums"]["size_band"] | null;
          slug: string;
          source: string | null;
          source_url: string | null;
          status: Database["public"]["Enums"]["employer_status"];
          summary: string | null;
          updated_at: string;
          website: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "employers_industry_id_fkey";
            columns: ["industry_id"];
            isOneToOne: false;
            referencedRelation: "industries";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      /** Phase 6 (20261028003000_admin.sql), service role only. Refuses a listing with no live membership. */
      admin_approve_claim: {
        Args: { p_admin_email: string; p_employer_id: string; p_remove_others?: boolean; p_user_id: string };
        Returns: Json;
      };
      /** Service role only. */
      admin_audit_value: {
        Args: { p: Json };
        Returns: Json;
      };
      /** Service role only. */
      admin_changed_fields: {
        Args: { p_keys: string[]; p_new: Json; p_old: Json };
        Returns: Json;
      };
      /** Service role only. */
      admin_claim_queue: {
        Args: never;
        Returns: {
          claim_pending: boolean;
          claim_requested_email: string | null;
          email_domain: string | null;
          employer_id: string;
          employer_name: string;
          employer_slug: string;
          employer_status: Database["public"]["Enums"]["employer_status"];
          kind: string;
          other_team_members: number;
          owner_accepted: boolean;
          published: boolean;
          requested_at: string;
          requester_email: string | null;
          user_id: string | null;
          website: string | null;
        }[];
      };
      /** Phase 6 (20261028003200_admin_ops.sql), service role only. */
      admin_create_school_code: {
        Args: {
          p_active: boolean;
          p_admin_email: string;
          p_code: string;
          p_contact_email: string;
          p_contact_name: string;
          p_district: string;
          p_school_name: string;
        };
        Returns: string;
      };
      /** Service role only. */
      admin_create_featured_placement: {
        Args: {
          p_admin_email: string;
          p_employer_id: string;
          p_ends_at?: string | null;
          p_notes: string | null;
          p_starts_at?: string | null;
          p_weight: number;
        };
        Returns: string;
      };
      /** Service role only. */
      admin_employers: {
        Args: { p_limit?: number | null; p_offset?: number; p_outreach?: string | null; p_q?: string; p_status?: string | null };
        Returns: {
          careers_url: string | null;
          career_type_slugs: string[];
          career_type_titles: string[];
          cities: string[];
          claim_pending: boolean;
          claim_requested_email: string | null;
          claimed_at: string | null;
          contact_email: string | null;
          contact_name: string | null;
          contact_phone: string | null;
          contact_title: string | null;
          created_at: string;
          description: string | null;
          email_domain: string | null;
          hq_city: string | null;
          id: string;
          industry_name: string | null;
          industry_slug: string | null;
          last_contacted_at: string | null;
          logo_url: string | null;
          name: string;
          next_followup_at: string | null;
          outreach_notes: string | null;
          outreach_status: Database["public"]["Enums"]["outreach_status"];
          priority: number | null;
          published: boolean;
          region: Database["public"]["Enums"]["region"][];
          sector: Database["public"]["Enums"]["employer_sector"] | null;
          size: Database["public"]["Enums"]["size_band"] | null;
          slug: string;
          source: string | null;
          source_url: string | null;
          status: Database["public"]["Enums"]["employer_status"];
          summary: string | null;
          total_count: number;
          updated_at: string;
          website: string | null;
        }[];
      };
      /** Service role only. */
      admin_featured_appearances: {
        Args: { p_from: string; p_to: string };
        Returns: { appearances: number; employer_id: string; employer_name: string; employer_slug: string }[];
      };
      /** Service role only. */
      admin_has_live_membership: {
        Args: { p_employer_id: string };
        Returns: boolean;
      };
      /** Service role only. */
      admin_moderate_news_post: {
        Args: { p_action: string; p_admin_email: string; p_post_id: string };
        Returns: Json;
      };
      /** Service role only. */
      admin_quiz_daily: {
        Args: { p_from: string; p_to: string };
        Returns: { day: string; sessions: number; starts: number }[];
      };
      /** Service role only. Saved sessions per school district (school_codes.district) and career type. */
      admin_quiz_district_career_types: {
        Args: { p_from: string; p_to: string };
        Returns: { career_type_slug: string; district: string | null; in_top_three: number; top_match: number }[];
      };
      /** Service role only. Saved sessions per school code and career type. */
      admin_quiz_school_career_types: {
        Args: { p_from: string; p_to: string };
        Returns: { career_type_slug: string; in_top_three: number; school_code: string; top_match: number }[];
      };
      /** Service role only. */
      admin_quiz_school_months: {
        Args: { p_from: string; p_to: string };
        Returns: { month: string; school_code: string; sessions: number; starts: number }[];
      };
      /** Service role only. */
      admin_quiz_top_career_types: {
        Args: { p_from: string; p_to: string };
        Returns: { career_type_slug: string; in_top_three: number; top_match: number }[];
      };
      /** Service role only. */
      admin_reject_claim: {
        Args: { p_admin_email: string; p_employer_id: string; p_end_membership_ids?: string[]; p_user_id: string | null };
        Returns: Json;
      };
      /** Service role only. */
      admin_review_gov_item: {
        Args: { p_admin_email: string; p_decision: string; p_id: string; p_kind: string };
        Returns: undefined;
      };
      /** Service role only. */
      admin_set_inquiry_handled: {
        Args: { p_admin_email: string; p_handled: boolean; p_id: string; p_kind: string };
        Returns: boolean;
      };
      /** Service role only. */
      admin_set_school_code_active: {
        Args: { p_active: boolean; p_admin_email: string; p_code: string };
        Returns: boolean;
      };
      /**
       * Service role only. p_expected_updated_at: the employers.updated_at the editor was opened
       * with; a different value raises 55000 (someone else changed the listing meanwhile).
       */
      admin_update_employer: {
        Args: {
          p_admin_email: string;
          p_career_type_ids?: string[] | null;
          p_employer_id: string;
          p_expected_updated_at?: string | null;
          p_patch: Json;
        };
        Returns: Json;
      };
      /** Service role only. */
      admin_update_featured_placement: {
        Args: { p_admin_email: string; p_patch: Json; p_placement_id: string };
        Returns: Json;
      };
      /** Phase 5 (20261028000200_claim_guard.sql): employer user with no claim pending. */
      can_edit_listing: {
        Args: { p_employer_id: string };
        Returns: boolean;
      };
      county_city_regions: {
        Args: never;
        Returns: {
          city: string;
          region: Database["public"]["Enums"]["region"];
        }[];
      };
      /** Phase 5 (20261028000400_private_reads.sql): own employer only. */
      employer_event_counts: {
        Args: { p_employer_id: string; p_from: string };
        Returns: {
          count: number;
          kind: Database["public"]["Enums"]["employer_event_kind"];
        }[];
      };
      employer_has_active_membership: {
        Args: { p_employer_id: string };
        Returns: boolean;
      };
      employer_logo_path_allowed: {
        Args: { p_name: string };
        Returns: boolean;
      };
      /** Phase 5 (20261028000400_private_reads.sql): own employer only. */
      employer_private_state: {
        Args: { p_employer_id: string };
        Returns: {
          claim_pending: boolean;
          email_domain: string | null;
        }[];
      };
      get_quiz_session: {
        Args: { p_id: string };
        Returns: Database["public"]["Tables"]["quiz_sessions"]["Row"][];
        SetofOptions: {
          from: "*";
          to: "quiz_sessions";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      is_employer_user: {
        Args: { p_employer_id: string };
        Returns: boolean;
      };
      is_slug: {
        Args: { p: string };
        Returns: boolean;
      };
      is_valid_riasec: {
        Args: { p: Json };
        Returns: boolean;
      };
      /** Phase 5 (20261028000400_private_reads.sql): a bare count for the Join page. */
      quiz_session_count: {
        Args: never;
        Returns: number;
      };
      /** Service role only. */
      rate_limit_hit: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number };
        Returns: boolean;
      };
      /** Phase 6 (20261028003200_admin_ops.sql), service role only: one quiz start for today. */
      record_quiz_start: {
        Args: { p_school_code?: string };
        Returns: number;
      };
      region_for_city: {
        Args: { p_city: string };
        Returns: Database["public"]["Enums"]["region"] | null;
      };
      regions_for_cities: {
        Args: { p_cities: string[] };
        Returns: Database["public"]["Enums"]["region"][];
      };
      /** Service role only. */
      rollup_employer_stats: {
        Args: { p_from: string; p_to?: string };
        Returns: number;
      };
      search_employers: {
        Args: { filters?: Json; q?: string };
        Returns: {
          careers_url: string | null;
          cities: string[];
          claimed_at: string | null;
          created_at: string;
          description: string | null;
          hq_city: string | null;
          id: string;
          industry_id: string | null;
          logo_url: string | null;
          name: string;
          published: boolean;
          rank: number;
          region: Database["public"]["Enums"]["region"][];
          sector: Database["public"]["Enums"]["employer_sector"] | null;
          size: Database["public"]["Enums"]["size_band"] | null;
          slug: string;
          source: string | null;
          source_url: string | null;
          status: Database["public"]["Enums"]["employer_status"];
          summary: string | null;
          updated_at: string;
          website: string | null;
        }[];
      };
    };
    Enums: {
      audience: "high_school" | "college" | "early_career" | "parent_counselor" | "employer";
      career_schedule: "regular" | "shifts" | "seasonal";
      career_setting: "field" | "workshop_lab" | "clinic_classroom" | "office" | "mixed";
      education_level: "high_school" | "certificate" | "associate" | "bachelor" | "graduate";
      employer_event_kind:
        | "profile_view"
        | "results_appearance"
        | "featured_appearance"
        | "featured_click"
        | "outbound_click"
        | "post_view"
        | "post_click";
      employer_sector: "private" | "public" | "nonprofit";
      employer_status: "basic" | "member" | "lapsed" | "hidden";
      employer_user_role: "owner" | "editor";
      featured_status: "active" | "paused" | "ended";
      institution_type:
        | "community_college"
        | "university"
        | "apprenticeship"
        | "training_provider"
        | "high_school_program"
        | "adult_school";
      membership_status: "trialing" | "active" | "past_due" | "canceled" | "lapsed";
      membership_tier: "annual" | "quarterly" | "monthly" | "weekly";
      news_status: "draft" | "published" | "hidden";
      news_type: "opening" | "update" | "event";
      outreach_status: "not_contacted" | "contacted" | "interested" | "declined" | "member";
      region: "west" | "east" | "santa_clara_valley";
      size_band: "1-49" | "50-249" | "250-999" | "1000+";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

// ---------------------------------------------------------------------------------------------
// Helpers in the shape the Supabase generator emits.
// ---------------------------------------------------------------------------------------------

type PublicSchema = Database["public"];

export type Tables<T extends keyof (PublicSchema["Tables"] & PublicSchema["Views"])> = (PublicSchema["Tables"] &
  PublicSchema["Views"])[T] extends { Row: infer R }
  ? R
  : never;

export type TablesInsert<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Insert"];

export type TablesUpdate<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Update"];

export type Enums<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T];

export type FunctionArgs<T extends keyof PublicSchema["Functions"]> = PublicSchema["Functions"][T]["Args"];

export type FunctionReturns<T extends keyof PublicSchema["Functions"]> = PublicSchema["Functions"][T]["Returns"];

/** One row of search_employers(): the employers_public columns plus rank. */
export type EmployerSearchHit = FunctionReturns<"search_employers">[number];

/** An employers_public row: the only employer shape non-admin code should read. */
export type EmployerPublic = Tables<"employers_public">;

// ---------------------------------------------------------------------------------------------
// Enum unions
// ---------------------------------------------------------------------------------------------

export type EducationLevel = Enums<"education_level">;
export type Setting = Enums<"career_setting">;
export type Schedule = Enums<"career_schedule">;
export type Region = Enums<"region">;
export type EmployerStatus = Enums<"employer_status">;
export type Sector = Enums<"employer_sector">;
export type SizeBand = Enums<"size_band">;
export type MembershipTier = Enums<"membership_tier">;
export type MembershipStatus = Enums<"membership_status">;
export type NewsType = Enums<"news_type">;
export type NewsStatus = Enums<"news_status">;
export type Audience = Enums<"audience">;
export type OutreachStatus = Enums<"outreach_status">;
export type InstitutionType = Enums<"institution_type">;
export type FeaturedStatus = Enums<"featured_status">;
export type EmployerUserRole = Enums<"employer_user_role">;
export type EmployerEventKind = Enums<"employer_event_kind">;

/** Enum values at runtime (zod schemas, seed validation), in database order. */
export const Constants = {
  public: {
    Enums: {
      audience: ["high_school", "college", "early_career", "parent_counselor", "employer"],
      career_schedule: ["regular", "shifts", "seasonal"],
      career_setting: ["field", "workshop_lab", "clinic_classroom", "office", "mixed"],
      education_level: ["high_school", "certificate", "associate", "bachelor", "graduate"],
      employer_event_kind: [
        "profile_view",
        "results_appearance",
        "featured_appearance",
        "featured_click",
        "outbound_click",
        "post_view",
        "post_click",
      ],
      employer_sector: ["private", "public", "nonprofit"],
      employer_status: ["basic", "member", "lapsed", "hidden"],
      employer_user_role: ["owner", "editor"],
      featured_status: ["active", "paused", "ended"],
      institution_type: [
        "community_college",
        "university",
        "apprenticeship",
        "training_provider",
        "high_school_program",
        "adult_school",
      ],
      membership_status: ["trialing", "active", "past_due", "canceled", "lapsed"],
      membership_tier: ["annual", "quarterly", "monthly", "weekly"],
      news_status: ["draft", "published", "hidden"],
      news_type: ["opening", "update", "event"],
      outreach_status: ["not_contacted", "contacted", "interested", "declined", "member"],
      region: ["west", "east", "santa_clara_valley"],
      size_band: ["1-49", "50-249", "250-999", "1000+"],
    },
  },
} as const satisfies {
  public: { Enums: { [K in keyof PublicSchema["Enums"]]: readonly PublicSchema["Enums"][K][] } };
};
