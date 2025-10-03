export const BANK_POLICIES = {
  productName: 'Crédito de Consumo Banco Andino',
  currency: 'Bolivianos',
  amountRange: {
    min: 5000,
    max: 200000,
  },
  maxDebtToIncomeRatio: 0.3,
  baseRates: {
    cliente: 0.18,
    prospecto: 0.22,
  },
  independentRateAdjustment: 0.02,
  maxTerms: {
    default: 60,
    shortForLowAntiguedad: 24,
  },
  minimumEmploymentMonths: 3,
  fairnessNotes: [
    'Oferta referencial, sujeta a verificación y políticas vigentes.',
    'Se requiere evaluación de documentos y verificación de historial crediticio antes de desembolso.',
  ],
};

export const SLOT_JUSTIFICATIONS: Record<string, string> = {
  monto_deseado: 'Saber el monto nos ayuda a estimar una cuota que se ajuste a tu flujo.',
  ingreso_mensual: 'Con tu ingreso podemos cuidar que la cuota no supere el 30% y sea manejable.',
  tipo_empleo: 'El tipo de empleo ajusta la tasa y requisitos para que la oferta sea justa.',
  antiguedad_laboral: 'La antigüedad laboral muestra estabilidad y determina el plazo sugerido.',
  otros_creditos: 'Conocer otras cuotas nos evita sobrecargar tu presupuesto mensual.',
};
