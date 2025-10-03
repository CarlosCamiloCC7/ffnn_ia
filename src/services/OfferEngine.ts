import { Slots, Rules, Offer, RiskScore } from '../types';
import { RiskScorer } from './RiskScorer';

export class OfferEngine {
  private riskScorer: RiskScorer;

  constructor() {
    this.riskScorer = new RiskScorer();
  }

  private calculateCuota(principal: number, tasaAnual: number, plazoMeses: number): number {
    const tasaMensual = tasaAnual / 12;
    if (tasaMensual === 0) return principal / plazoMeses;

    const cuota = (principal * tasaMensual) / (1 - Math.pow(1 + tasaMensual, -plazoMeses));
    return Math.round(cuota * 100) / 100;
  }

  computeOffer(slots: Slots, rules: Rules): { offer: Offer; riskScore: RiskScore } {
    const montoDeseado = slots.monto_deseado || 10000;
    const ingreso = slots.ingreso_mensual || rules.salario_minimo_nacional;
    const relacionBanco = slots.relacion_banco || 'prospecto';
    const tipoEmpleo = slots.tipo_empleo || 'dependiente';
    const antiguedadLaboral = slots.antiguedad_laboral || 0;

    let tasaDesde = relacionBanco === 'cliente'
      ? rules.tasa_base_cliente
      : rules.tasa_base_prospecto;

    if (tipoEmpleo === 'independiente') {
      tasaDesde += rules.ajuste_independiente;
    }

    let plazoSugerido = 36;
    if (montoDeseado > ingreso * 10) {
      plazoSugerido = 48;
    }
    if (montoDeseado > ingreso * 15) {
      plazoSugerido = 60;
    }
    plazoSugerido = Math.min(plazoSugerido, rules.plazo_max_meses);

    if (antiguedadLaboral < rules.antiguedad_min_meses) {
      plazoSugerido = Math.min(24, plazoSugerido);
    }

    const cuotaInicial = this.calculateCuota(montoDeseado, tasaDesde, plazoSugerido);
    const riskScore = this.riskScorer.score(slots, rules, cuotaInicial);

    let montoMin = montoDeseado * 0.7;
    let montoMax = montoDeseado;

    if (riskScore.adjustments?.reduce_monto) {
      montoMax = montoDeseado * 0.75;
      montoMin = montoDeseado * 0.5;
    }

    if (riskScore.adjustments?.reduce_plazo) {
      plazoSugerido = Math.min(24, plazoSugerido);
    }

    const cuotaMaxIngresoPermitida = ingreso * rules.ratio_cuota_ingreso_max;
    const otrosCreditosCuota = slots.otros_creditos ? (slots.otros_creditos_cuota || 0) : 0;
    const cuotaDisponible = cuotaMaxIngresoPermitida - otrosCreditosCuota;

    if (cuotaDisponible > 0) {
      const montoMaxPorCuota = (cuotaDisponible * (1 - Math.pow(1 + tasaDesde / 12, -plazoSugerido))) / (tasaDesde / 12);
      montoMax = Math.min(montoMax, montoMaxPorCuota);
    }

    montoMin = Math.max(rules.salario_minimo_nacional, Math.round(montoMin));
    montoMax = Math.max(montoMin, Math.round(montoMax));

    const cuotaEstimada = this.calculateCuota(montoMax, tasaDesde, plazoSugerido);

    const offer: Offer = {
      monto_min: montoMin,
      monto_max: montoMax,
      plazo_sugerido: plazoSugerido,
      tasa_desde: Math.round(tasaDesde * 10000) / 100,
      cuota_estimada: cuotaEstimada,
      disclaimer: 'Estimación referencial; no constituye propuesta formal. Sujeta a verificación y políticas vigentes.',
    };

    return { offer, riskScore };
  }
}
