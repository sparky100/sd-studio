import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

// Check if credentials are configured
const isConfigured = supabaseUrl && supabaseAnonKey && 
                     supabaseUrl !== 'https://your-project.supabase.co' &&
                     supabaseAnonKey !== 'your-anon-key-here'

export const supabase = isConfigured 
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null

export const isSupabaseConfigured = isConfigured

export default supabase
