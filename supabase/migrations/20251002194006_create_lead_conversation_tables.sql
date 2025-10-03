/*
  # Credit Lead Conversation System Schema

  ## Overview
  Creates database structure for a WhatsApp-style credit lead management system with
  conversational AI for loan pre-qualification.

  ## New Tables
  
  ### `leads`
  Stores synthetic lead profiles for credit offers
  - `id` (uuid, primary key) - Unique lead identifier
  - `phone` (text, unique, required) - Contact phone number
  - `name` (text, nullable) - Lead's full name
  - `segment` (text, nullable) - Customer segment (VIP, premium, masivo, joven, etc.)
  - `bank_relation` (text, required) - Relationship type: 'cliente' or 'prospecto'
  - `estimated_income` (numeric, nullable) - Estimated monthly income in Bs
  - `notes` (text, nullable) - Campaign or source notes
  - `created_at` (timestamptz) - Record creation timestamp
  
  ### `conversations`
  Tracks conversation state and progress for each lead
  - `id` (uuid, primary key) - Unique conversation identifier
  - `lead_id` (uuid, nullable, foreign key) - Reference to lead (null for anonymous)
  - `state` (text, required) - Conversation state: NEW, ENGAGED, SLOTS_IN_PROGRESS, OFFER_SHOWN, CLOSED, CLOSED_NO_RESPONSE
  - `slots` (jsonb, default {}) - Captured slot data (monto_deseado, ingreso_mensual, etc.)
  - `offer` (jsonb, nullable) - Calculated offer details
  - `risk_score` (numeric, nullable) - Calculated risk score (0-100)
  - `created_at` (timestamptz) - Conversation start time
  - `updated_at` (timestamptz) - Last update timestamp
  - `closed_at` (timestamptz, nullable) - Conversation closure time
  
  ### `messages`
  Stores all conversation messages
  - `id` (uuid, primary key) - Unique message identifier
  - `conversation_id` (uuid, foreign key, required) - Parent conversation
  - `role` (text, required) - Message sender: 'agent', 'user', or 'system'
  - `text` (text, required) - Message content
  - `tags` (jsonb, nullable) - Additional metadata tags
  - `created_at` (timestamptz) - Message timestamp
  
  ### `events`
  Tracks telemetry and KPI events
  - `id` (uuid, primary key) - Unique event identifier
  - `conversation_id` (uuid, foreign key, required) - Related conversation
  - `event_type` (text, required) - Event type (contacted, replied, slot_filled, offer_shown, etc.)
  - `metadata` (jsonb, nullable) - Event-specific data
  - `created_at` (timestamptz) - Event timestamp
  
  ## Security
  - RLS enabled on all tables
  - Public access policies for MVP (will be restricted in production)
  - Indexes added for performance on frequently queried columns
  
  ## Notes
  - All tables use UUIDs for primary keys
  - JSONB used for flexible slot/offer/metadata storage
  - Timestamps use timestamptz for timezone awareness
  - Foreign key constraints ensure referential integrity
*/

-- Create leads table
CREATE TABLE IF NOT EXISTS leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text UNIQUE NOT NULL,
  name text,
  segment text,
  bank_relation text NOT NULL CHECK (bank_relation IN ('cliente', 'prospecto')),
  estimated_income numeric,
  notes text,
  created_at timestamptz DEFAULT now()
);

-- Create conversations table
CREATE TABLE IF NOT EXISTS conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid REFERENCES leads(id) ON DELETE SET NULL,
  state text NOT NULL DEFAULT 'NEW' CHECK (state IN ('NEW', 'ENGAGED', 'SLOTS_IN_PROGRESS', 'OFFER_SHOWN', 'CLOSED', 'CLOSED_NO_RESPONSE')),
  slots jsonb DEFAULT '{}'::jsonb,
  offer jsonb,
  risk_score numeric,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  closed_at timestamptz
);

-- Create messages table
CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('agent', 'user', 'system')),
  text text NOT NULL,
  tags jsonb,
  created_at timestamptz DEFAULT now()
);

-- Create events table
CREATE TABLE IF NOT EXISTS events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  metadata jsonb,
  created_at timestamptz DEFAULT now()
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_conversations_lead_id ON conversations(lead_id);
CREATE INDEX IF NOT EXISTS idx_conversations_state ON conversations(state);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages(created_at);
CREATE INDEX IF NOT EXISTS idx_events_conversation_id ON events(conversation_id);
CREATE INDEX IF NOT EXISTS idx_events_type ON events(event_type);

-- Enable Row Level Security
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE events ENABLE ROW LEVEL SECURITY;

-- Create permissive policies for MVP (public access)
-- In production, these would be restricted by user authentication

CREATE POLICY "Allow public read access to leads"
  ON leads FOR SELECT
  TO public
  USING (true);

CREATE POLICY "Allow public insert to leads"
  ON leads FOR INSERT
  TO public
  WITH CHECK (true);

CREATE POLICY "Allow public update to leads"
  ON leads FOR UPDATE
  TO public
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow public read access to conversations"
  ON conversations FOR SELECT
  TO public
  USING (true);

CREATE POLICY "Allow public insert to conversations"
  ON conversations FOR INSERT
  TO public
  WITH CHECK (true);

CREATE POLICY "Allow public update to conversations"
  ON conversations FOR UPDATE
  TO public
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow public read access to messages"
  ON messages FOR SELECT
  TO public
  USING (true);

CREATE POLICY "Allow public insert to messages"
  ON messages FOR INSERT
  TO public
  WITH CHECK (true);

CREATE POLICY "Allow public read access to events"
  ON events FOR SELECT
  TO public
  USING (true);

CREATE POLICY "Allow public insert to events"
  ON events FOR INSERT
  TO public
  WITH CHECK (true);