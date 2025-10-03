import { describe, it, expect } from 'vitest';
import { RiskScorer } from '../services/RiskScorer';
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

describe('RiskScorer', () => {
  const scorer = new RiskScorer();

  it('should calculate risk score', () => {
    const slots: Slots = {
      monto_deseado: 10000,
      ingreso_mensual: 5000,
      tipo_empleo: 'dependiente',
      antiguedad_laboral: 12,
      otros_creditos: false,
      relacion_banco: 'cliente',
    };

    const cuotaEstimada = 400;
    const result = scorer.score(slots, TEST_RULES, cuotaEstimada);

    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(100);
    expect(result.factors).toHaveProperty('dti');
    expect(result.factors).toHaveProperty('estabilidad');
    expect(result.factors).toHaveProperty('relacion');
    expect(result.factors).toHaveProperty('empleo');
  });

  it('should penalize high DTI', () => {
    const lowDtiSlots: Slots = {
      monto_deseado: 5000,
      ingreso_mensual: 5000,
      tipo_empleo: 'dependiente',
      antiguedad_laboral: 12,
      otros_creditos: false,
      relacion_banco: 'cliente',
    };

    const highDtiSlots: Slots = {
      monto_deseado: 5000,
      ingreso_mensual: 5000,
      tipo_empleo: 'dependiente',
      antiguedad_laboral: 12,
      otros_creditos: true,
      otros_creditos_cuota: 1200,
      relacion_banco: 'cliente',
    };

    const lowDtiScore = scorer.score(lowDtiSlots, TEST_RULES, 300);
    const highDtiScore = scorer.score(highDtiSlots, TEST_RULES, 300);

    expect(highDtiScore.score).toBeLessThan(lowDtiScore.score);
  });

  it('should bonus for high antiguedad', () => {
    const lowAntiguedadSlots: Slots = {
      monto_deseado: 10000,
      ingreso_mensual: 5000,
      tipo_empleo: 'dependiente',
      antiguedad_laboral: 3,
      otros_creditos: false,
      relacion_banco: 'cliente',
    };

    const highAntiguedadSlots: Slots = {
      ...lowAntiguedadSlots,
      antiguedad_laboral: 24,
    };

    const lowScore = scorer.score(lowAntiguedadSlots, TEST_RULES, 400);
    const highScore = scorer.score(highAntiguedadSlots, TEST_RULES, 400);

    expect(highScore.score).toBeGreaterThan(lowScore.score);
  });

  it('should bonus for cliente relation', () => {
    const prospectoSlots: Slots = {
      monto_deseado: 10000,
      ingreso_mensual: 5000,
      tipo_empleo: 'dependiente',
      antiguedad_laboral: 12,
      otros_creditos: false,
      relacion_banco: 'prospecto',
    };

    const clienteSlots: Slots = {
      ...prospectoSlots,
      relacion_banco: 'cliente',
    };

    const prospectoScore = scorer.score(prospectoSlots, TEST_RULES, 400);
    const clienteScore = scorer.score(clienteSlots, TEST_RULES, 400);

    expect(clienteScore.score).toBeGreaterThan(prospectoScore.score);
  });

  it('should penalize independiente employment', () => {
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

    const depScore = scorer.score(dependienteSlots, TEST_RULES, 400);
    const indScore = scorer.score(independienteSlots, TEST_RULES, 400);

    expect(indScore.score).toBeLessThan(depScore.score);
  });

  it('should provide adjustments for low score', () => {
    const poorSlots: Slots = {
      monto_deseado: 50000,
      ingreso_mensual: 3000,
      tipo_empleo: 'independiente',
      antiguedad_laboral: 1,
      otros_creditos: true,
      otros_creditos_cuota: 800,
      relacion_banco: 'prospecto',
    };

    const result = scorer.score(poorSlots, TEST_RULES, 2000);

    if (result.score < 55) {
      expect(result.adjustments).toBeDefined();
      expect(result.adjustments?.explanation).toBeTruthy();
    }
  });

  it('should cap score between 0 and 100', () => {
    const extremeSlots: Slots = {
      monto_deseado: 200000,
      ingreso_mensual: 2500,
      tipo_empleo: 'independiente',
      antiguedad_laboral: 0,
      otros_creditos: true,
      otros_creditos_cuota: 2000,
      relacion_banco: 'prospecto',
    };

    const result = scorer.score(extremeSlots, TEST_RULES, 5000);

    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(100);
  });
});
