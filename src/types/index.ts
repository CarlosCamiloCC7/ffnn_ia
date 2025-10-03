export type BankRelation = 'cliente' | 'prospecto';
export type ConversationState = 'NEW' | 'ENGAGED' | 'SLOTS_IN_PROGRESS' | 'OFFER_SHOWN' | 'CLOSED' | 'CLOSED_NO_RESPONSE';
export type MessageRole = 'agent' | 'user' | 'system';
export type EmploymentType = 'dependiente' | 'independiente';
export type EventType = 'contacted' | 'replied' | 'slot_filled' | 'offer_shown' | 'recalculated' | 'handoff_requested' | 'nudge1' | 'nudge2' | 'nudge3' | 'closed_no_response';

export interface Lead {
  id: string;
  phone: string;
  name?: string;
  segment?: string;
  bank_relation: BankRelation;
  estimated_income?: number;
  notes?: string;
  activity_level?: 'baja' | 'media' | 'alta';
  profitability_level?: 'baja' | 'media' | 'alta';
  created_at?: string;
}

export interface Slots {
  monto_deseado?: number;
  ingreso_mensual?: number;
  tipo_empleo?: EmploymentType;
  antiguedad_laboral?: number;
  otros_creditos?: boolean;
  otros_creditos_cuota?: number;
  relacion_banco?: BankRelation;
}

export interface Offer {
  monto_min: number;
  monto_max: number;
  plazo_sugerido: number;
  tasa_desde: number;
  cuota_estimada: number;
  disclaimer: string;
}

export interface Conversation {
  id: string;
  lead_id?: string;
  state: ConversationState;
  slots: Slots;
  offer?: Offer;
  risk_score?: number;
  created_at: string;
  updated_at: string;
  closed_at?: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  role: MessageRole;
  text: string;
  tags?: Record<string, unknown>;
  created_at: string;
}

export interface Event {
  id: string;
  conversation_id: string;
  event_type: EventType;
  metadata?: Record<string, unknown>;
  created_at: string;
}

export interface Rules {
  salario_minimo_nacional: number;
  tasa_base_cliente: number;
  tasa_base_prospecto: number;
  ajuste_independiente: number;
  plazo_max_meses: number;
  ratio_cuota_ingreso_max: number;
  antiguedad_min_meses: number;
}

export interface RiskScore {
  score: number;
  factors: {
    dti: number;
    estabilidad: number;
    relacion: number;
    empleo: number;
  };
  adjustments?: {
    reduce_monto?: boolean;
    reduce_plazo?: boolean;
    explanation: string;
  };
}
