import { createClient } from '@supabase/supabase-js';

const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL || 'https://dygvoraypngvzwggcmxi.supabase.co';
const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_PTOLQ3VTRGUBVSI-4zpcUA_LrYbLrDd';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export type Database = {
  public: {
    Tables: {
      zones: {
        Row: { id: number; zone_number: number; name: string | null; inspector_id: string | null; created_at: string };
        Insert: { id?: number; zone_number: number; name?: string | null; inspector_id?: string | null; created_at?: string };
        Update: { id?: number; zone_number?: number; name?: string | null; inspector_id?: string | null; created_at?: string };
      };
      profiles: {
        Row: { id: string; full_name: string | null; department: string | null; role: string; zone_id: number | null; created_at: string; updated_at: string };
        Insert: { id?: string; full_name?: string | null; department?: string | null; role?: string; zone_id?: number | null; created_at?: string; updated_at?: string };
        Update: { id?: string; full_name?: string | null; department?: string | null; role?: string; zone_id?: number | null; created_at?: string; updated_at?: string };
      };
      juridical_persons: {
        Row: { id: string; department: string; row_index: number; name: string | null; object_name: string | null; factual_address: string | null; planned_month_year: string | null; control_case_raw: string | null; control_case_zone: number | null; control_case_number: string | null; plan_event_date: string | null; prescription_deadline: string | null; unscheduled_prescription_check: string | null; work_suspension_date: string | null; intensified_control_until: string | null; intensified_control_check: string | null; violations_found: number | null; violations_fixed: number | null; admin_measures: string | null; notes: string | null; status: string | null; zone_id: number | null; created_at: string; updated_at: string };
        Insert: { id?: string; department: string; row_index: number; name?: string | null; object_name?: string | null; factual_address?: string | null; planned_month_year?: string | null; control_case_raw?: string | null; control_case_zone?: number | null; control_case_number?: string | null; plan_event_date?: string | null; prescription_deadline?: string | null; unscheduled_prescription_check?: string | null; work_suspension_date?: string | null; intensified_control_until?: string | null; intensified_control_check?: string | null; violations_found?: number | null; violations_fixed?: number | null; admin_measures?: string | null; notes?: string | null; status?: string | null; zone_id?: number | null; created_at?: string; updated_at?: string };
        Update: { id?: string; department?: string; row_index?: number; name?: string | null; object_name?: string | null; factual_address?: string | null; planned_month_year?: string | null; control_case_raw?: string | null; control_case_zone?: number | null; control_case_number?: string | null; plan_event_date?: string | null; prescription_deadline?: string | null; unscheduled_prescription_check?: string | null; work_suspension_date?: string | null; intensified_control_until?: string | null; intensified_control_check?: string | null; violations_found?: number | null; violations_fixed?: number | null; admin_measures?: string | null; notes?: string | null; status?: string | null; zone_id?: number | null; created_at?: string; updated_at?: string };
      };
      apartment_buildings: {
        Row: { id: string; department: string; row_index: number; name: string | null; building_address: string | null; floors: number | null; vmk_date: string | null; violations_found: string | null; violations_fixed: string | null; prescription_deadline: string | null; intensified_control_until: string | null; intensified_control_check: string | null; status: string | null; notes: string | null; zone_id: number | null; created_at: string; updated_at: string };
        Insert: { id?: string; department: string; row_index: number; name?: string | null; building_address?: string | null; floors?: number | null; vmk_date?: string | null; violations_found?: string | null; violations_fixed?: string | null; prescription_deadline?: string | null; intensified_control_until?: string | null; intensified_control_check?: string | null; status?: string | null; notes?: string | null; zone_id?: number | null; created_at?: string; updated_at?: string };
        Update: { id?: string; department?: string; row_index?: number; name?: string | null; building_address?: string | null; floors?: number | null; vmk_date?: string | null; violations_found?: string | null; violations_fixed?: string | null; prescription_deadline?: string | null; intensified_control_until?: string | null; intensified_control_check?: string | null; status?: string | null; notes?: string | null; zone_id?: number | null; created_at?: string; updated_at?: string };
      };
      fires: {
        Row: { id: string; department: string; row_index: number; fire_card_number: string | null; fire_date: string | null; fire_time: string | null; settlement: string | null; address: string | null; owner: string | null; object: string | null; cause: string | null; guilty_person: string | null; damage_amount: number | null; injured: string | null; deceased: string | null; decision: string | null; measures: string | null; notes: string | null; zone_id: number | null; created_at: string; updated_at: string };
        Insert: { id?: string; department: string; row_index: number; fire_card_number?: string | null; fire_date?: string | null; fire_time?: string | null; settlement?: string | null; address?: string | null; owner?: string | null; object?: string | null; cause?: string | null; guilty_person?: string | null; damage_amount?: number | null; injured?: string | null; deceased?: string | null; decision?: string | null; measures?: string | null; notes?: string | null; zone_id?: number | null; created_at?: string; updated_at?: string };
        Update: { id?: string; department?: string; row_index?: number; fire_card_number?: string | null; fire_date?: string | null; fire_time?: string | null; settlement?: string | null; address?: string | null; owner?: string | null; object?: string | null; cause?: string | null; guilty_person?: string | null; damage_amount?: number | null; injured?: string | null; deceased?: string | null; decision?: string | null; measures?: string | null; notes?: string | null; zone_id?: number | null; created_at?: string; updated_at?: string };
      };
      ignitions: {
        Row: { id: string; department: string; row_index: number; ignition_date: string | null; settlement: string | null; address: string | null; owner: string | null; object: string | null; area_sqm: number | null; cause: string | null; guilty_person: string | null; decision: string | null; notes: string | null; zone_id: number | null; created_at: string; updated_at: string };
        Insert: { id?: string; department: string; row_index: number; ignition_date?: string | null; settlement?: string | null; address?: string | null; owner?: string | null; object?: string | null; area_sqm?: number | null; cause?: string | null; guilty_person?: string | null; decision?: string | null; notes?: string | null; zone_id?: number | null; created_at?: string; updated_at?: string };
        Update: { id?: string; department?: string; row_index?: number; ignition_date?: string | null; settlement?: string | null; address?: string | null; owner?: string | null; object?: string | null; area_sqm?: number | null; cause?: string | null; guilty_person?: string | null; decision?: string | null; notes?: string | null; zone_id?: number | null; created_at?: string; updated_at?: string };
      };
    };
  };
};

export type Json = Database['public']['Tables'][keyof Database['public']['Tables']]['Row'];
