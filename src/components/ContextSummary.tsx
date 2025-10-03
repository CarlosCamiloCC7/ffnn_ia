import { Lead, Slots } from '../types';
import { MemoryEntry } from '../services/MemoryStore';
import { BANK_POLICIES } from '../services/bankPolicies';

type Props = {
  lead?: Lead;
  slots: Slots;
  state: MemoryEntry['state'];
  lastOffer?: MemoryEntry['lastOffer'];
};

const REQUIRED_SLOTS: Array<keyof Slots> = [
  'monto_deseado',
  'ingreso_mensual',
  'tipo_empleo',
  'antiguedad_laboral',
  'otros_creditos',
];

export function ContextSummary({ lead, slots, state, lastOffer }: Props) {
  const completedSlots = REQUIRED_SLOTS.filter((slot) => slots[slot] !== undefined && slots[slot] !== null);
  const missingSlots = REQUIRED_SLOTS.filter((slot) => !completedSlots.includes(slot));

  const statusLabel = (() => {
    if (state === 'OFFER_SHOWN') return 'Oferta estimada lista';
    if (completedSlots.length === REQUIRED_SLOTS.length) return 'Listo para ofertar';
    return `Faltan datos: ${missingSlots.map(labelSlot).join(', ')}`;
  })();

  return (
    <div className="bg-blue-50 border border-blue-100 rounded-lg p-3 text-sm text-blue-900 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-semibold">Contexto del cliente</div>
        <div className="text-xs bg-white border border-blue-200 rounded-full px-2 py-0.5">{statusLabel}</div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <p className="text-xs uppercase text-blue-600">Identidad</p>
          <p className="font-medium">{lead?.name ?? 'Prospecto anónimo'}</p>
          <p className="text-xs text-blue-700">
            {lead?.segment ? `${lead.segment} • ` : ''}
            {lead?.bank_relation ? `Relación: ${lead.bank_relation}` : 'Sin relación registrada'}
          </p>
          <p className="text-xs text-blue-700">
            {lead?.activity_level ? `Actividad: ${lead.activity_level}` : 'Actividad no clasificada'}
          </p>
          <p className="text-xs text-blue-700">
            {lead?.profitability_level ? `Rentabilidad: ${lead.profitability_level}` : 'Rentabilidad no clasificada'}
          </p>
        </div>

        <div>
          <p className="text-xs uppercase text-blue-600">Datos capturados</p>
          <ul className="text-xs space-y-1">
            <li>
              <span className="font-medium">Monto:</span>{' '}
              {slots.monto_deseado ? `Bs ${slots.monto_deseado.toLocaleString()}` : 'Pendiente'}
            </li>
            <li>
              <span className="font-medium">Ingreso:</span>{' '}
              {slots.ingreso_mensual ? `Bs ${slots.ingreso_mensual.toLocaleString()}` : 'Pendiente'}
            </li>
            <li>
              <span className="font-medium">Empleo:</span>{' '}
              {slots.tipo_empleo ?? 'Pendiente'}
            </li>
            <li>
              <span className="font-medium">Antigüedad:</span>{' '}
              {slots.antiguedad_laboral !== undefined ? `${slots.antiguedad_laboral} meses` : 'Pendiente'}
            </li>
            <li>
              <span className="font-medium">Otros créditos:</span>{' '}
              {slots.otros_creditos === undefined
                ? 'Pendiente'
                : slots.otros_creditos
                ? `Sí${slots.otros_creditos_cuota ? ` (cuota Bs ${slots.otros_creditos_cuota})` : ''}`
                : 'No'}
            </li>
          </ul>
        </div>
      </div>

      {lastOffer && (
        <div className="border-t border-blue-100 pt-2">
          <p className="text-xs uppercase text-blue-600">Última oferta estimada</p>
          <p className="text-sm">{lastOffer.offerSummary}</p>
          {lastOffer.riskScore !== undefined && (
            <p className="text-xs text-blue-700">Score de riesgo: {lastOffer.riskScore}</p>
          )}
          <p className="text-[10px] text-blue-600 mt-1">
            Política clave: cuota total ≤ {(BANK_POLICIES.maxDebtToIncomeRatio * 100).toFixed(0)}% del ingreso mensual.
          </p>
        </div>
      )}
    </div>
  );
}

const SLOT_LABEL_MAP: Record<keyof Slots, string> = {
  monto_deseado: 'monto',
  ingreso_mensual: 'ingreso',
  tipo_empleo: 'empleo',
  antiguedad_laboral: 'antigüedad',
  otros_creditos: 'otros créditos',
  otros_creditos_cuota: 'cuota otros créditos',
  relacion_banco: 'relación banco',
};

function labelSlot(slot: keyof Slots): string {
  return SLOT_LABEL_MAP[slot] ?? slot;
}
