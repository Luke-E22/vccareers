/**
 * Supabase database types for vccareer.com, hand-written in the shape `supabase gen types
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
      county_city_regions: {
        Args: never;
        Returns: {
          city: string;
          region: Database["public"]["Enums"]["region"];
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
      /** Service role only. */
      rate_limit_hit: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number };
        Returns: boolean;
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
