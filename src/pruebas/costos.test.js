import * as costos from '../nucleo/costos/index.js';

const {
  calcularCostoPromedio, costoPromedioParaMostrar, FormulaPendiente, periodoCerrado, TEXTO_COSTO_PENDIENTE,
  calcularPromedioMensualPreliminar, ROTULO_PRELIMINAR,
} = costos;

describe('módulo aislado de costos (costo promedio BLOQUEADO)', () => {
  it('calcularCostoPromedio lanza FormulaPendiente, con o sin datos', () => {
    expect(() => calcularCostoPromedio()).toThrow(FormulaPendiente);
    expect(() => calcularCostoPromedio([])).toThrow(FormulaPendiente);
    expect(() => calcularCostoPromedio([
      { cantidad: '10', costoUnitario: '800.00', costoTotal: '8000.00' },
      { cantidad: '10', costoUnitario: '1000.00', costoTotal: '10000.00' },
    ])).toThrow(FormulaPendiente);
  });

  it('FormulaPendiente es un error identificable y explica que falta la aprobación del hogar', () => {
    let capturado;
    try { calcularCostoPromedio([]); } catch (e) { capturado = e; }
    expect(capturado).toBeInstanceOf(Error);
    expect(capturado).toMatchObject({ name: 'FormulaPendiente', codigo: 'FORMULA_PENDIENTE' });
    expect(capturado.message).toMatch(/pendiente de aprobación del hogar/i);
  });

  it('la pantalla recibe «Pendiente de definición», nunca un número', () => {
    expect(TEXTO_COSTO_PENDIENTE).toBe('Pendiente de definición');
    expect(costoPromedioParaMostrar([{ costoUnitario: '800.00' }])).toEqual({ pendiente: true, texto: 'Pendiente de definición' });
  });

  it('el módulo solo ofrece el costo promedio bloqueado y el promedio mensual PRELIMINAR; ninguna otra fórmula (ponderado, último costo ni costo por unidad base)', () => {
    expect(Object.keys(costos).sort()).toEqual([
      'FormulaPendiente', 'ROTULO_PRELIMINAR', 'TEXTO_COSTO_PENDIENTE', 'calcularCostoPromedio', 'calcularPromedioMensualPreliminar',
      'costoPromedioParaMostrar', 'periodoCerrado',
    ]);
  });

  it('el cierre todavía no existe: ningún período está cerrado', () => {
    expect(periodoCerrado('2026-10-31')).toBe(false);
    expect(periodoCerrado('2020-01-01')).toBe(false);
  });
});

describe('promedio mensual PRELIMINAR (V10, RF-035): vista de referencia, nunca una cifra oficial', () => {
  const mes = (nombre, totalPreliminar, sinRegistros = false) => ({ mes: nombre, totalPreliminar, sinRegistros });

  it('está rotulado como preliminar y con la fórmula pendiente de aprobación', () => {
    expect(ROTULO_PRELIMINAR).toBe('Preliminar, fórmula pendiente de aprobación');
    expect(calcularPromedioMensualPreliminar([mes('2026-01', '100.00')]).rotulo).toBe(ROTULO_PRELIMINAR);
    expect(calcularPromedioMensualPreliminar([]).rotulo).toBe(ROTULO_PRELIMINAR);
  });

  it('es el promedio simple de los totales de los meses CON registros, con decimales exactos', () => {
    const r = calcularPromedioMensualPreliminar([mes('2026-01', '10000.10'), mes('2026-02', '20000.20'), mes('2026-03', '0.00', true), mes('2026-04', '30000.00')]);
    expect(r).toEqual({ disponible: true, promedio: '20000.10', mesesIncluidos: 3, mesesSinRegistros: 1, rotulo: ROTULO_PRELIMINAR });
    // sin errores de coma flotante: 0,1 + 0,2 promediado entre dos meses es exactamente 0,15
    expect(calcularPromedioMensualPreliminar([mes('2026-01', '0.10'), mes('2026-02', '0.20')]).promedio).toBe('0.15');
  });

  it('los meses sin registros NO se incluyen en el promedio y se cuentan aparte (su tratamiento queda pendiente)', () => {
    const r = calcularPromedioMensualPreliminar([mes('2026-01', '500.00'), mes('2026-02', '0.00', true), mes('2026-03', '0.00', true)]);
    expect(r).toMatchObject({ promedio: '500.00', mesesIncluidos: 1, mesesSinRegistros: 2 });
  });

  it('redondea a 2 decimales (half-up)', () => {
    expect(calcularPromedioMensualPreliminar([mes('2026-01', '100.00'), mes('2026-02', '100.00'), mes('2026-03', '100.01')]).promedio).toBe('100.00');
    expect(calcularPromedioMensualPreliminar([mes('2026-01', '0.01'), mes('2026-02', '0.00')]).promedio).toBe('0.01'); // 0,005 -> 0,01
  });

  it('sin meses con registros no hay promedio (disponible: false), nunca un cero inventado', () => {
    for (const entrada of [[], undefined, [mes('2026-01', '0.00', true), mes('2026-02', '0.00', true)]]) {
      const r = calcularPromedioMensualPreliminar(entrada);
      expect(r).toMatchObject({ disponible: false, promedio: null, mesesIncluidos: 0 });
    }
    expect(calcularPromedioMensualPreliminar([mes('2026-01', '0.00', true), mes('2026-02', '0.00', true)]).mesesSinRegistros).toBe(2);
  });

  it('un mes con registros pero total 0 (por ejemplo, solo consumos sin costo) SÍ entra en el promedio', () => {
    expect(calcularPromedioMensualPreliminar([mes('2026-01', '0.00'), mes('2026-02', '300.00')]).promedio).toBe('150.00');
  });

  it('el costo promedio por producto sigue BLOQUEADO: no se confunde con el promedio mensual preliminar', () => {
    expect(() => calcularCostoPromedio([{ costoUnitario: '800.00' }])).toThrow(FormulaPendiente);
    expect(costoPromedioParaMostrar([]).pendiente).toBe(true);
  });
});

