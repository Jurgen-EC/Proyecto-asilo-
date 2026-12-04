import { validarAnio, gastosDelMes, consumoDelMes, costosDelMes, mesesDelReporteAnual } from '../nucleo/datos/reportes.js';

const gasto = (i, fechaGasto, concepto, importe, extra = {}) => ({
  id: `g-${i}`, fechaGasto, concepto, importe, compraId: null, registradoEn: `${fechaGasto}T18:00:00.000Z`, ...extra,
});
const mov = (i, extra = {}) => ({ id: `m-${i}`, productoId: 'p1', unidadBaseId: 'u1', cantidadBase: '1', ...extra });
const consumo = (i, fechaRegistro, costoImporte, extra = {}) => ({ id: `k-${i}`, movimientoId: `m-${i}`, fechaRegistro, costoImporte, ...extra });
const marzo = { desde: '2026-03-01', hasta: '2026-03-31' };

describe('validarAnio', () => {
  it('devuelve los doce meses del año, aceptando texto o número', () => {
    const r = validarAnio('2026');
    expect(r.anio).toBe('2026');
    expect(r.meses).toHaveLength(12);
    expect(r.meses[0]).toBe('2026-01');
    expect(r.meses[11]).toBe('2026-12');
    expect(validarAnio(2025).anio).toBe('2025');
  });
  it('rechaza lo que no es un año de cuatro cifras razonable, con el mensaje en campos.anio', () => {
    for (const malo of [undefined, null, '', '26', 'abcd', '2026-03', '1999', '2101', 2026.5, {}]) {
      expect(() => validarAnio(malo)).toThrowError(expect.objectContaining({ codigo: 'VALIDACION', campos: { anio: expect.any(String) } }));
    }
  });
});

describe('gastosDelMes', () => {
  it('agrupa por concepto sin distinguir mayúsculas ni tildes, con subtotales y total exactos', () => {
    const r = gastosDelMes([
      gasto(1, '2026-03-02', 'Pasaje', '0.10'), gasto(2, '2026-03-03', 'pasaje', '0.20'), gasto(3, '2026-03-04', 'PASAJE', '10.00'),
      gasto(4, '2026-03-05', 'Papelería', '5.50'), gasto(5, '2026-03-06', 'papeleria', '1.25'),
    ], marzo);
    expect(r.grupos.map((g) => [g.concepto, g.subtotal, g.cantidadGastos]).sort()).toEqual([['Papelería', '6.75', 2], ['Pasaje', '10.30', 3]]);
    expect(r.total).toBe('17.05');
    expect(r.cantidadGastos).toBe(5);
  });

  it('cuenta cada gasto una sola vez, del más antiguo al más reciente dentro de su concepto', () => {
    const r = gastosDelMes([gasto(1, '2026-03-20', 'Flete', '3'), gasto(2, '2026-03-05', 'Flete', '1'), gasto(3, '2026-03-12', 'Flete', '2')], marzo);
    expect(r.grupos).toHaveLength(1);
    expect(r.grupos[0].gastos.map((g) => g.id)).toEqual(['g-2', 'g-3', 'g-1']);
    expect(r.grupos.flatMap((g) => g.gastos)).toHaveLength(3);
  });

  it('el mes se cuenta por la fecha del gasto, con los límites incluidos', () => {
    const r = gastosDelMes([
      gasto(1, '2026-02-28', 'Flete', '100'), gasto(2, '2026-03-01', 'Flete', '1'), gasto(3, '2026-03-31', 'Flete', '2'), gasto(4, '2026-04-01', 'Flete', '100'),
    ], marzo);
    expect(r.total).toBe('3.00');
    expect(r.cantidadGastos).toBe(2);
  });

  it('señala los gastos relacionados con una compra, sin cambiar el total (cada importe cuenta una vez)', () => {
    const r = gastosDelMes([gasto(1, '2026-03-02', 'Flete', '1000'), gasto(2, '2026-03-03', 'Flete', '500', { compraId: 'c-1' }), gasto(3, '2026-03-04', 'Empaque', '250', { compraId: 'c-2' })], marzo);
    expect(r.total).toBe('1750.00');
    expect(r.cantidadRelacionados).toBe(2);
    expect(r.totalRelacionados).toBe('750.00');
    const flete = r.grupos.find((g) => g.concepto === 'Flete');
    expect(flete).toMatchObject({ subtotal: '1500.00', cantidadRelacionados: 1, totalRelacionados: '500.00' });
  });

  it('un mes sin gastos devuelve ceros explícitos', () => {
    expect(gastosDelMes([gasto(1, '2026-04-01', 'Flete', '5')], marzo)).toEqual({
      grupos: [], total: '0.00', cantidadGastos: 0, totalRelacionados: '0.00', cantidadRelacionados: 0,
    });
  });
});

describe('consumoDelMes', () => {
  const movimientos = [
    mov(1, { cantidadBase: '2' }), mov(2, { cantidadBase: '1' }), mov(3, { cantidadBase: '0.1', productoId: 'p2', unidadBaseId: 'u2' }),
    mov(4, { cantidadBase: '0.2', productoId: 'p2', unidadBaseId: 'u2' }), mov(5), mov(6),
  ];

  it('agrupa por producto: cantidades exactas aparte y costos registrados manualmente aparte', () => {
    const r = consumoDelMes([
      consumo(1, '2026-03-10T18:00:00.000Z', '1200.00'), consumo(2, '2026-03-11T18:00:00.000Z', null),
      consumo(3, '2026-03-12T18:00:00.000Z', '10.10'), consumo(4, '2026-03-13T18:00:00.000Z', '20.20'),
    ], movimientos, marzo);
    const p1 = r.grupos.find((g) => g.productoId === 'p1');
    const p2 = r.grupos.find((g) => g.productoId === 'p2');
    expect(p1).toMatchObject({ subtotalCantidadBase: '3', subtotalCosto: '1200.00', cantidadConsumos: 2, consumosSinCosto: 1, unidadBaseId: 'u1' });
    expect(p2).toMatchObject({ subtotalCantidadBase: '0.3', subtotalCosto: '30.30', cantidadConsumos: 2, consumosSinCosto: 0 }); // 0,1 + 0,2 exacto
    expect(r).toMatchObject({ totalCostosRegistrados: '1230.30', cantidadConsumos: 4, consumosSinCosto: 1 });
  });

  it('un consumo sin costo es un faltante: se cuenta aparte y no suma ni aparece como cero', () => {
    const r = consumoDelMes([consumo(1, '2026-03-10T18:00:00.000Z', null), consumo(2, '2026-03-11T18:00:00.000Z', undefined)], movimientos, marzo);
    expect(r).toMatchObject({ totalCostosRegistrados: '0.00', cantidadConsumos: 2, consumosSinCosto: 2 });
    expect(r.grupos[0].consumos.map(({ consumo: c }) => c.costoImporte ?? null)).toEqual([null, null]);
  });

  it('el mes se cuenta por el día de registro en hora de Costa Rica (23:30 del 31 es de marzo; 00:30 del 1 es de abril)', () => {
    const r = consumoDelMes([
      consumo(1, '2026-04-01T05:30:00.000Z', '10.00'), // 23:30 del 31 de marzo en Costa Rica
      consumo(2, '2026-04-01T06:30:00.000Z', '99.00'), // 00:30 del 1 de abril en Costa Rica
      consumo(3, '2026-03-01T06:00:00.000Z', '5.00'), // 00:00 del 1 de marzo en Costa Rica
      consumo(4, '2026-03-01T05:59:00.000Z', '7.00'), // 23:59 del 28 de febrero en Costa Rica
    ], movimientos, marzo);
    expect(r.totalCostosRegistrados).toBe('15.00');
    expect(r.cantidadConsumos).toBe(2);
  });

  it('un consumo cuyo movimiento no existe se ignora (nunca se inventa una cantidad)', () => {
    const r = consumoDelMes([consumo(1, '2026-03-10T18:00:00.000Z', '10.00', { movimientoId: 'no-existe' })], movimientos, marzo);
    expect(r).toEqual({ grupos: [], totalCostosRegistrados: '0.00', cantidadConsumos: 0, consumosSinCosto: 0 });
  });
});

describe('costosDelMes', () => {
  const compras = [{ id: 'c-1', fechaCompra: '2026-03-05', registradaEn: '2026-03-05T18:00:00.000Z' }, { id: 'c-2', fechaCompra: '2026-04-02', registradaEn: '2026-04-02T18:00:00.000Z' }];
  const lineas = [
    { id: 'l-1', compraId: 'c-1', productoId: 'p1', cantidad: '5', unidadId: 'u1', costoUnitario: '600.00', costoTotal: '3000.00', movimientoId: 'm-1' },
    { id: 'l-2', compraId: 'c-2', productoId: 'p1', cantidad: '7', unidadId: 'u1', costoUnitario: '650.00', costoTotal: '4550.00', movimientoId: 'm-2' },
  ];
  const movimientos = [mov(1, { cantidadBase: '5' }), mov(2, { cantidadBase: '7' }), mov(3), mov(4)];
  const base = { compras, lineas, movimientos, gastos: [], consumos: [] };

  it('suma tres componentes separados y el total preliminar es exactamente su suma', () => {
    const r = costosDelMes({
      ...base,
      gastos: [gasto(1, '2026-03-06', 'Flete', '1000.10'), gasto(2, '2026-03-07', 'Flete', '500.20', { compraId: 'c-1' })],
      consumos: [consumo(3, '2026-03-10T18:00:00.000Z', '800.30'), consumo(4, '2026-03-11T18:00:00.000Z', null)],
    }, marzo);
    expect(r.compras).toEqual({ total: '3000.00', cantidadCompras: 1, cantidadLineas: 1 });
    expect(r.gastos).toEqual({ total: '1500.30', cantidadGastos: 2, relacionados: { cantidad: 1, total: '500.20' } });
    expect(r.consumo).toEqual({ total: '800.30', cantidadConsumos: 2, consumosSinCosto: 1 });
    expect(r.totalPreliminar).toBe('5300.60');
    expect(r.sinRegistros).toBe(false);
  });

  it('el gasto relacionado con una compra no cambia el componente Compras (no se duplica)', () => {
    const sin = costosDelMes({ ...base, gastos: [gasto(1, '2026-03-06', 'Flete', '500')] }, marzo);
    const con = costosDelMes({ ...base, gastos: [gasto(1, '2026-03-06', 'Flete', '500', { compraId: 'c-1' })] }, marzo);
    expect(con.compras).toEqual(sin.compras);
    expect(con.gastos.total).toBe(sin.gastos.total);
    expect(con.totalPreliminar).toBe(sin.totalPreliminar);
  });

  it('un mes sin compras, gastos ni consumos es un mes sin registros', () => {
    const r = costosDelMes(base, { desde: '2026-01-01', hasta: '2026-01-31' });
    expect(r).toMatchObject({ totalPreliminar: '0.00', sinRegistros: true });
    expect(r.compras.cantidadCompras + r.gastos.cantidadGastos + r.consumo.cantidadConsumos).toBe(0);
  });

  it('un mes con solo consumos sin costo NO es un mes sin registros, aunque su total sea cero', () => {
    const r = costosDelMes({ ...base, consumos: [consumo(3, '2026-05-10T18:00:00.000Z', null)] }, { desde: '2026-05-01', hasta: '2026-05-31' });
    expect(r).toMatchObject({ totalPreliminar: '0.00', sinRegistros: false });
    expect(r.consumo).toEqual({ total: '0.00', cantidadConsumos: 1, consumosSinCosto: 1 });
  });
});

describe('mesesDelReporteAnual', () => {
  const meses = validarAnio('2026').meses;
  it('incluye solo los meses que ya empezaron: hasta el mes actual en el año en curso', () => {
    expect(mesesDelReporteAnual(meses, '2026-04')).toEqual(['2026-01', '2026-02', '2026-03', '2026-04']);
  });
  it('trae los doce meses si el año ya terminó y ninguno si todavía no empezó', () => {
    expect(mesesDelReporteAnual(meses, '2027-02')).toHaveLength(12);
    expect(mesesDelReporteAnual(meses, '2025-11')).toEqual([]);
  });
});

describe('rendimiento de los reportes de gastos y consumo', () => {
  it('calcula gastos y consumos de un año de uso intenso (10.000 registros) en un tiempo razonable', () => {
    const gastos = Array.from({ length: 5000 }, (_, i) => gasto(i, `2026-03-${String((i % 28) + 1).padStart(2, '0')}`, `Concepto ${i % 40}`, '10.55'));
    const movimientos = Array.from({ length: 5000 }, (_, i) => mov(i, { productoId: `p${i % 60}`, cantidadBase: '1.5' }));
    const consumos = movimientos.map((m, i) => consumo(i, `2026-03-${String((i % 28) + 1).padStart(2, '0')}T18:00:00.000Z`, i % 3 === 0 ? null : '25.00', { movimientoId: m.id }));
    const inicio = Date.now();
    const g = gastosDelMes(gastos, marzo);
    const k = consumoDelMes(consumos, movimientos, marzo);
    const c = costosDelMes({ compras: [], lineas: [], movimientos, gastos, consumos }, marzo);
    expect(Date.now() - inicio).toBeLessThan(3000);
    expect(g.cantidadGastos).toBe(5000);
    expect(g.total).toBe('52750.00');
    expect(k.cantidadConsumos).toBe(5000);
    expect(c.totalPreliminar).toBe((52750 + Number(k.totalCostosRegistrados)).toFixed(2));
  });
});
