import { Slots, Rules, RiskScore } from '../types';

export class RiskScorer {
  score(slots: Slots, rules: Rules, cuotaEstimada: number): RiskScore {
    let score = 50;
    const factors = {
      dti: 0,
      estabilidad: 0,
      relacion: 0,
      empleo: 0,
    };

    const ingreso = slots.ingreso_mensual || 0;
    const otrosCreditosCuota = slots.otros_creditos ? (slots.otros_creditos_cuota || 0) : 0;
    const totalCuota = cuotaEstimada + otrosCreditosCuota;
    const dtiRatio = ingreso > 0 ? totalCuota / ingreso : 1;

    if (dtiRatio <= rules.ratio_cuota_ingreso_max) {
      const dtiBonus = Math.round((1 - dtiRatio / rules.ratio_cuota_ingreso_max) * 20);
      score += dtiBonus;
      factors.dti = dtiBonus;
    } else {
      const dtiPenalty = Math.round((dtiRatio - rules.ratio_cuota_ingreso_max) * 40);
      score -= dtiPenalty;
      factors.dti = -dtiPenalty;
    }

    if ((slots.antiguedad_laboral || 0) >= 12) {
      score += 15;
      factors.estabilidad = 15;
    } else if ((slots.antiguedad_laboral || 0) >= rules.antiguedad_min_meses) {
      score += 5;
      factors.estabilidad = 5;
    } else {
      score -= 10;
      factors.estabilidad = -10;
    }

    if (slots.relacion_banco === 'cliente') {
      score += 10;
      factors.relacion = 10;
    }

    if (slots.tipo_empleo === 'independiente') {
      score -= 5;
      factors.empleo = -5;
    } else {
      score += 5;
      factors.empleo = 5;
    }

    score = Math.max(0, Math.min(100, score));

    const adjustments: RiskScore['adjustments'] = {
      explanation: '',
    };

    if (score < 55) {
      if (dtiRatio > rules.ratio_cuota_ingreso_max) {
        adjustments.reduce_monto = true;
        adjustments.reduce_plazo = true;
        adjustments.explanation = 'Para cuidar tu economía, ajustamos monto y plazo. Tu cuota total (incluidos otros créditos) sería muy alta para tu ingreso.';
      } else if ((slots.antiguedad_laboral || 0) < rules.antiguedad_min_meses) {
        adjustments.reduce_plazo = true;
        adjustments.explanation = 'Como tienes menos tiempo en tu empleo actual, ofrecemos un plazo más corto para empezar.';
      } else {
        adjustments.reduce_monto = true;
        adjustments.explanation = 'Por tu perfil actual, ajustamos el monto para ofrecerte condiciones más cómodas.';
      }
    }

    return {
      score,
      factors,
      adjustments: adjustments.explanation ? adjustments : undefined,
    };
  }
}
