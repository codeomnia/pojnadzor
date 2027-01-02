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
      multistory_buildings: {
        Row: { id: string; department: string; department_id: number | null; row_index: number; management_org_info: string | null; building_address: string | null; floors_count: number | null; vmk_date: string | null; violations_found: number | null; violations_resolved: number | null; violations_found_raw: string | null; violations_resolved_raw: string | null; prescription_due_date: string | null; enhanced_regime_1_until: string | null; enhanced_regime_2_until: string | null; enhanced_inspection_1_date: string | null; enhanced_inspection_2_date: string | null; status_raw: string | null; status_code: 'resolved' | 'in_progress' | 'partially_resolved' | 'unknown' | null; notes: string | null; has_data_anomaly: boolean; anomaly_note: string | null; import_hash: string | null; source_file: string | null; source_sheet: string | null; source_row: number | null; zone_id: number | null; created_at: string; updated_at: string };
        Insert: { id?: string; department: string; department_id?: number | null; row_index: number; management_org_info?: string | null; building_address?: string | null; floors_count?: number | null; vmk_date?: string | null; violations_found?: number | null; violations_resolved?: number | null; violations_found_raw?: string | null; violations_resolved_raw?: string | null; prescription_due_date?: string | null; enhanced_regime_1_until?: string | null; enhanced_regime_2_until?: string | null; enhanced_inspection_1_date?: string | null; enhanced_inspection_2_date?: string | null; status_raw?: string | null; status_code?: 'resolved' | 'in_progress' | 'partially_resolved' | 'unknown' | null; notes?: string | null; has_data_anomaly?: boolean; anomaly_note?: string | null; import_hash?: string | null; source_file?: string | null; source_sheet?: string | null; source_row?: number | null; zone_id?: number | null; created_at?: string; updated_at?: string };
        Update: { id?: string; department?: string; department_id?: number | null; row_index?: number; management_org_info?: string | null; building_address?: string | null; floors_count?: number | null; vmk_date?: string | null; violations_found?: number | null; violations_resolved?: number | null; violations_found_raw?: string | null; violations_resolved_raw?: string | null; prescription_due_date?: string | null; enhanced_regime_1_until?: string | null; enhanced_regime_2_until?: string | null; enhanced_inspection_1_date?: string | null; enhanced_inspection_2_date?: string | null; status_raw?: string | null; status_code?: 'resolved' | 'in_progress' | 'partially_resolved' | 'unknown' | null; notes?: string | null; has_data_anomaly?: boolean; anomaly_note?: string | null; import_hash?: string | null; source_file?: string | null; source_sheet?: string | null; source_row?: number | null; zone_id?: number | null; created_at?: string; updated_at?: string };
      };
      /** Совместимое автообновляемое представление над multistory_buildings (старые имена колонок). */
      apartment_buildings: {
        Row: { id: string; department: string; department_id: number | null; row_index: number; management_org_info: string | null; name: string | null; building_address: string | null; floors_count: number | null; floors: number | null; vmk_date: string | null; violations_found: number | null; violations_resolved: number | null; violations_fixed: number | null; violations_found_raw: string | null; violations_resolved_raw: string | null; prescription_due_date: string | null; prescription_deadline: string | null; enhanced_regime_1_until: string | null; intensified_control_until: string | null; enhanced_regime_2_until: string | null; enhanced_inspection_1_date: string | null; intensified_control_check: string | null; enhanced_inspection_2_date: string | null; unscheduled_prescription_check: string | null; status_raw: string | null; status: string | null; status_code: string | null; notes: string | null; has_data_anomaly: boolean; anomaly_note: string | null; import_hash: string | null; zone_id: number | null; created_at: string; updated_at: string };
        Insert: { [key: string]: any };
        Update: { [key: string]: any };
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
