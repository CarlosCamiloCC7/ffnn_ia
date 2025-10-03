import { describe, it, expect } from 'vitest';
import { OfferEngine } from '../services/OfferEngine';
import { Slots, Rules } from '../types';

const TEST_RULES: Rules = {
  salario_minimo_nacional: 2362,
  tasa_base_cliente: 0.18,
  tasa_base_prospecto: 0.22,
  ajuste_independiente: 0.02,
  plazo_max_meses: 60,
  ratio_cuota_ingreso_max: 0.30,
  antiguedad_min_meses: 3,
};

describe('OfferEngine', () => {
  const engine = new OfferEngine();

  it('should calculate basic offer for a client', () => {
    const slots: Slots = {
      monto_deseado: 10000,
      ingreso_mensual: 5000,
      tipo_empleo: 'dependiente',
      antiguedad_laboral: 12,
      otros_creditos: false,
      relacion_banco: 'cliente',
    };

    const { offer } = engine.computeOffer(slots, TEST_RULES);

    expect(offer.monto_min).toBeGreaterThan(0);
    expect(offer.monto_max).toBeGreaterThanOrEqual(offer.monto_min);
    expect(offer.plazo_sugerido).toBeGreaterThan(0);
    expect(offer.plazo_sugerido).toBeLessThanOrEqual(TEST_RULES.plazo_max_meses);
    expect(offer.tasa_desde).toBe(TEST_RULES.tasa_base_cliente * 100);
    expect(offer.cuota_estimada).toBeGreaterThan(0);
  });

  it('should apply higher rate for prospecto', () => {
    const clientSlots: Slots = {
      monto_deseado: 10000,
      ingreso_mensual: 5000,
      tipo_empleo: 'dependiente',
      antiguedad_laboral: 12,
      otros_creditos: false,
      relacion_banco: 'cliente',
    };

    const prospectoSlots: Slots = {
      ...clientSlots,
      relacion_banco: 'prospecto',
    };

    const { offer: clientOffer } = engine.computeOffer(clientSlots, TEST_RULES);
    const { offer: prospectoOffer } = engine.computeOffer(prospectoSlots, TEST_RULES);

    expect(prospectoOffer.tasa_desde).toBeGreaterThan(clientOffer.tasa_desde);
  });

  it('should apply additional rate for independiente', () => {
    const dependienteSlots: Slots = {
      monto_deseado: 10000,
      ingreso_mensual: 5000,
      tipo_empleo: 'dependiente',
      antiguedad_laboral: 12,
      otros_creditos: false,
      relacion_banco: 'cliente',
    };

    const independienteSlots: Slots = {
      ...dependienteSlots,
      tipo_empleo: 'independiente',
    };

    const { offer: depOffer } = engine.computeOffer(dependienteSlots, TEST_RULES);
    const { offer: indOffer } = engine.computeOffer(independienteSlots, TEST_RULES);

    expect(indOffer.tasa_desde).toBeGreaterThan(depOffer.tasa_desde);
  });

  it('should reduce plazo for low antiguedad', () => {
    const lowAntiguedadSlots: Slots = {
      monto_deseado: 50000,
      ingreso_mensual: 5000,
      tipo_empleo: 'dependiente',
      antiguedad_laboral: 2,
      otros_creditos: false,
      relacion_banco: 'cliente',
    };

    const { offer } = engine.computeOffer(lowAntiguedadSlots, TEST_RULES);

    expect(offer.plazo_sugerido).toBeLessThanOrEqual(24);
  });

  it('should respect DTI ratio and adjust monto', () => {
    const slots: Slots = {
      monto_deseado: 100000,
      ingreso_mensual: 3000,
      tipo_empleo: 'dependiente',
      antiguedad_laboral: 12,
      otros_creditos: true,
      otros_creditos_cuota: 500,
      relacion_banco: 'cliente',
    };

    const { offer } = engine.computeOffer(slots, TEST_RULES);

    const ingresoMensual = slots.ingreso_mensual!;
    const totalCuota = offer.cuota_estimada + 500;
    const dti = totalCuota / ingresoMensual;

    expect(dti).toBeLessThanOrEqual(TEST_RULES.ratio_cuota_ingreso_max + 0.05);
  });

  it('should include disclaimer in offer', () => {
    const slots: Slots = {
      monto_deseado: 10000,
      ingreso_mensual: 5000,
      tipo_empleo: 'dependiente',
      antiguedad_laboral: 12,
      otros_creditos: false,
      relacion_banco: 'cliente',
    };

    const { offer } = engine.computeOffer(slots, TEST_RULES);

    expect(offer.disclaimer).toContain('referencial');
    expect(offer.disclaimer).toContain('verificación');
  });
});
