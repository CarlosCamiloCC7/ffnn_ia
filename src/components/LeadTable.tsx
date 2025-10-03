import { Lead } from '../types';
import { Phone, User } from 'lucide-react';

interface LeadTableProps {
  leads: Lead[];
  onSelectLead: (lead: Lead) => void;
  onStartAnonymous: () => void;
}

export function LeadTable({ leads, onSelectLead, onStartAnonymous }: LeadTableProps) {
  return (
    <div className="flex flex-col h-full bg-white">
      <div className="p-4 border-b border-gray-200">
        <h2 className="text-lg font-semibold text-gray-800">Leads de Crédito</h2>
        <p className="text-sm text-gray-500 mt-1">Selecciona un lead para iniciar conversación</p>
      </div>

      <div className="flex-1 overflow-auto">
        <table className="w-full">
          <thead className="bg-gray-50 sticky top-0">
            <tr>
              <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">ID</th>
              <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Teléfono</th>
              <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Nombre</th>
              <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Segmento</th>
              <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Relación</th>
              <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Ingreso Est.</th>
              <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Actividad</th>
              <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Rentabilidad</th>
              <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Notas</th>
              <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {leads.map((lead) => (
              <tr key={lead.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 text-sm text-gray-600">{lead.id.slice(0, 8)}</td>
                <td className="px-4 py-3 text-sm text-gray-900">
                  <div className="flex items-center gap-1">
                    <Phone className="w-3 h-3" />
                    {lead.phone}
                  </div>
                </td>
                <td className="px-4 py-3 text-sm text-gray-900">
                  <div className="flex items-center gap-1">
                    <User className="w-3 h-3" />
                    {lead.name || '-'}
                  </div>
                </td>
                <td className="px-4 py-3 text-sm text-gray-600">
                  <span className="inline-flex px-2 py-1 text-xs rounded-full bg-blue-100 text-blue-800">
                    {lead.segment || '-'}
                  </span>
                </td>
                <td className="px-4 py-3 text-sm text-gray-600">
                  <span
                    className={`inline-flex px-2 py-1 text-xs rounded-full ${
                      lead.bank_relation === 'cliente'
                        ? 'bg-green-100 text-green-800'
                        : 'bg-gray-100 text-gray-800'
                    }`}
                  >
                    {lead.bank_relation}
                  </span>
                </td>
                <td className="px-4 py-3 text-sm text-gray-600">
                  {lead.estimated_income ? `Bs ${lead.estimated_income.toLocaleString()}` : '-'}
                </td>
                <td className="px-4 py-3 text-sm text-gray-600">
                  {lead.activity_level ? (
                    <span
                      className={`inline-flex px-2 py-1 text-xs rounded-full ${
                        lead.activity_level === 'alta'
                          ? 'bg-green-100 text-green-800'
                          : lead.activity_level === 'media'
                          ? 'bg-yellow-100 text-yellow-800'
                          : 'bg-gray-100 text-gray-700'
                      }`}
                    >
                      {lead.activity_level}
                    </span>
                  ) : (
                    '-'
                  )}
                </td>
                <td className="px-4 py-3 text-sm text-gray-600">
                  {lead.profitability_level ? (
                    <span
                      className={`inline-flex px-2 py-1 text-xs rounded-full ${
                        lead.profitability_level === 'alta'
                          ? 'bg-purple-100 text-purple-800'
                          : lead.profitability_level === 'media'
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-gray-100 text-gray-700'
                      }`}
                    >
                      {lead.profitability_level}
                    </span>
                  ) : (
                    '-'
                  )}
                </td>
                <td className="px-4 py-3 text-sm text-gray-500">{lead.notes || '-'}</td>
                <td className="px-4 py-3">
                  <button
                    onClick={() => onSelectLead(lead)}
                    className="px-3 py-1 text-sm bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors"
                  >
                    Iniciar chat
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="p-4 border-t border-gray-200 bg-gray-50">
        <button
          onClick={onStartAnonymous}
          className="w-full px-4 py-2 text-sm bg-gray-600 text-white rounded hover:bg-gray-700 transition-colors"
        >
          Iniciar como Prospecto Anónimo
        </button>
      </div>
    </div>
  );
}
