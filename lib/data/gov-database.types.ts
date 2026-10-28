/**
 * The gov_* tables (supabase/migrations/20261028002000_gov.sql) in exactly the shape of
 * lib/data/database.types.ts, generated from the migrated schema and kept exact by
 * lib/data/gov-database-types.test.ts.
 *
 * TO MERGE (owner of lib/data/database.types.ts): paste the members of GovTables into
 * Database["public"]["Tables"], in name order. supabase/tests/database-types.test.ts requires
 * every public table there, so it fails until this is merged. No enums, views or functions are
 * added (vocabularies are check constraints). lib/data/gov-supabase.ts does not depend on this
 * file: it reads rows through the typed readers in gov-rows.ts.
 */
import type { Json } from "./database.types";

export type GovTables = {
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
};
