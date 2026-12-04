// PRUEBAS DE CONTRATO DE LOS REPORTES MENSUALES: GASTOS, CONSUMO Y COSTOS TOTALES (Versión 10)
// Cualquier adaptador (demo o de la base real) debe pasarlas. Ninguna cifra económica es oficial.
import { describe, it, expect, vi, afterEach } from 'vitest';

export function ejecutarPruebasContratoReportesCostos(nombre, crearAdaptador, credenciales) {
  describe(`Contrato de reportes mensuales (gastos, consumo y costos): ${nombre}`, () => {
    afterEach(() => { vi.useRealTimers(); });
    let n = 0;

    async function conSesion() {
      const a = crearAdaptador();
      await a.autenticacion.iniciarSesion(credenciales.correo, credenciales.clave);
      const unidades = await a.unidades.listarUnidades({ estado: 'todas' });
      const un = Object.fromEntries(unidades.map((u) => [u.abreviatura, u.id]));
      const producto = (nombreProducto, unidad = 'kg') => a.productos.crearProducto({ nombre: nombreProducto, unidadBaseId: un[unidad] });
      const comprar = (p, cantidad, costoUnitario, fechaCompra, extra = {}) => a.compras.registrarCompra({
        fechaCompra, claveIdempotencia: `compra-${++n}`,
        lineas: [{ productoId: p.id, unidadId: p.unidadBaseId, cantidad, costoUnitario, ...extra }],
      });
      const gastar = (fechaGasto, concepto, importe, extra = {}) => a.gastos.registrarGasto({ fechaGasto, concepto, importe, claveIdempotencia: `gasto-${++n}`, ...extra });
      const consumir = (p, cantidad, costoImporte, extra = {}) => a.consumos.registrarConsumo({
        productoId: p.id, unidadId: p.unidadBaseId, cantidad, claveIdempotencia: `consumo-${++n}`, ...(costoImporte === undefined ? {} : { costoImporte }), ...extra,
      });
      return { a, r: a.reportes, un, producto, comprar, gastar, consumir };
    }
    // Reloj falso SOLO para la fecha: permite registrar cosas «en otro mes» sin esperar. 18:00 UTC = 12:00 en Costa Rica.
    const congelarReloj = () => vi.useFakeTimers({ toFake: ['Date'] });
    const enFecha = (iso) => vi.setSystemTime(new Date(iso));
    const suma = (valores) => valores.reduce((t, v) => t + Math.round(Number(v) * 100), 0) / 100;

    // Escenario: febrero, marzo y abril de 2026 (enero queda vacío). Hoy es 20 de abril de 2026.
    //   Marzo:  compras 3000 + 7200 | gastos Flete 1000 + 500 (relacionado con la compra de arroz) + 100 y Empaque 250,50 | consumos papa 1200 + sin costo + 300, arroz 800
    async function escenario() {
      const c = await conSesion();
      const papa = await c.producto('Papa');
      const arroz = await c.producto('Arroz');
      congelarReloj();
      enFecha('2026-02-10T18:00:00Z'); await c.comprar(papa, '10', '500', '2026-02-10'); await c.gastar('2026-02-10', 'Flete', '700');
      enFecha('2026-03-05T18:00:00Z');
      const compraPapa = await c.comprar(papa, '5', '600', '2026-03-05');
      const compraArroz = await c.comprar(arroz, '8', '900', '2026-03-05');
      enFecha('2026-03-06T18:00:00Z'); await c.gastar('2026-03-06', 'Flete', '1000');
      enFecha('2026-03-12T18:00:00Z'); await c.gastar('2026-03-12', 'Empaque', '250,5');
      enFecha('2026-03-15T18:00:00Z'); await c.consumir(papa, '2', '1200');
      enFecha('2026-03-16T18:00:00Z'); await c.consumir(papa, '1'); // sin costo registrado
      enFecha('2026-03-17T18:00:00Z'); await c.consumir(arroz, '1', '800');
      enFecha('2026-03-20T18:00:00Z'); await c.gastar('2026-03-20', 'flete', '500', { compraId: compraArroz.compra.id }); // relacionado con una compra
      enFecha('2026-03-31T18:00:00Z'); await c.gastar('2026-03-31', 'Flete', '100');
      enFecha('2026-04-01T05:30:00Z'); await c.consumir(papa, '1', '300'); // 23:30 del 31 de marzo en Costa Rica: es de MARZO
      enFecha('2026-04-01T06:30:00Z'); await c.consumir(arroz, '1', '900'); // 00:30 del 1 de abril en Costa Rica: es de ABRIL
      enFecha('2026-04-01T18:00:00Z'); await c.gastar('2026-04-01', 'Flete', '50');
      enFecha('2026-04-02T18:00:00Z'); await c.comprar(papa, '7', '650', '2026-04-02');
      enFecha('2026-04-20T18:00:00Z');
      return { ...c, papa, arroz, compraPapa, compraArroz };
    }
    const grupoDe = (reporte, concepto) => reporte.grupos.find((g) => g.concepto.toLowerCase() === concepto.toLowerCase());
    const productoDe = (reporte, nombreProducto) => reporte.grupos.find((g) => g.producto.nombre === nombreProducto);

    it('exige sesión en todas las operaciones', async () => {
      const a = crearAdaptador();
      for (const operacion of ['gastosMensuales', 'consumoMensual', 'costosMensuales']) {
        await expect(a.reportes[operacion]({ mes: '2026-03' })).rejects.toMatchObject({ codigo: 'SIN_SESION' });
      }
      await expect(a.reportes.costosDelAnio({ anio: '2026' })).rejects.toMatchObject({ codigo: 'SIN_SESION' });
    });

    it('es solo lectura y no ofrece ninguna operación de promedio ni de exportación', async () => {
      const { r } = await conSesion();
      for (const clave of Object.keys(r)) expect(clave).not.toMatch(/promedio|oficial|exportar|pdf|excel|editar|modificar|eliminar|borrar/i);
    });

    it('rechaza un mes que falta o no es válido, con el mensaje en campos.mes (VALIDACION)', async () => {
      const { r } = await conSesion();
      for (const mes of [undefined, null, '', '2026-13', '2026-00', '2026-3', 'marzo', '03-2026', '1999-12', '2101-01', 202603]) {
        for (const operacion of ['gastosMensuales', 'consumoMensual', 'costosMensuales']) {
          await expect(r[operacion]({ mes })).rejects.toMatchObject({ codigo: 'VALIDACION', campos: { mes: expect.any(String) } });
        }
      }
      await expect(r.gastosMensuales()).rejects.toMatchObject({ codigo: 'VALIDACION', campos: { mes: expect.any(String) } });
    });

    it('rechaza un año que falta o no es válido, con el mensaje en campos.anio (VALIDACION)', async () => {
      const { r } = await conSesion();
      for (const anio of [undefined, null, '', '26', 'abcd', '2026-03', '1999', '2101', 2026.5]) {
        await expect(r.costosDelAnio({ anio })).rejects.toMatchObject({ codigo: 'VALIDACION', campos: { anio: expect.any(String) } });
      }
      await expect(r.costosDelAnio()).rejects.toMatchObject({ codigo: 'VALIDACION', campos: { anio: expect.any(String) } });
      expect((await r.costosDelAnio({ anio: 2025 })).anio).toBe('2025'); // un año como número también se acepta
    });

    // -------------------------------------------------------------------------------- GASTOS (RF-033)
    describe('gastos mensuales', () => {
      it('agrupa por concepto (sin distinguir mayúsculas), con cada gasto una sola vez, subtotales y total exactos', async () => {
        const { r } = await escenario();
        const g = await r.gastosMensuales({ mes: '2026-03' });
        expect(g).toMatchObject({ mes: '2026-03', desde: '2026-03-01', hasta: '2026-03-31', totalGeneral: '1850.50', cantidadGastos: 4 });
        expect(g.grupos.map((x) => x.concepto)).toEqual(['Empaque', 'Flete']); // orden por concepto; «flete» y «Flete» son el mismo concepto
        const flete = grupoDe(g, 'Flete');
        expect(flete).toMatchObject({ subtotal: '1600.00', cantidadGastos: 3, relacionados: { cantidad: 1, total: '500.00' } });
        expect(flete.gastos.map((x) => [x.fechaGasto, x.importe])).toEqual([['2026-03-06', '1000.00'], ['2026-03-20', '500.00'], ['2026-03-31', '100.00']]);
        expect(grupoDe(g, 'Empaque')).toMatchObject({ subtotal: '250.50', cantidadGastos: 1, relacionados: { cantidad: 0, total: '0.00' } });
        // total = suma de los subtotales = suma de todos los registros
        expect(suma(g.grupos.map((x) => x.subtotal))).toBe(Number(g.totalGeneral));
        expect(suma(g.grupos.flatMap((x) => x.gastos.map((y) => y.importe)))).toBe(Number(g.totalGeneral));
        expect(g.grupos.reduce((t, x) => t + x.cantidadGastos, 0)).toBe(g.cantidadGastos);
      });

      it('el mes se cuenta por la fecha del gasto: ni febrero ni abril entran en marzo, y los límites del mes sí', async () => {
        const { r } = await escenario();
        const feb = await r.gastosMensuales({ mes: '2026-02' });
        expect(feb).toMatchObject({ totalGeneral: '700.00', cantidadGastos: 1 });
        const abr = await r.gastosMensuales({ mes: '2026-04' });
        expect(abr).toMatchObject({ totalGeneral: '50.00', cantidadGastos: 1 });
        const marzo = await r.gastosMensuales({ mes: '2026-03' });
        const fechas = marzo.grupos.flatMap((x) => x.gastos.map((y) => y.fechaGasto));
        expect(fechas).toContain('2026-03-31');
        expect(fechas).not.toContain('2026-04-01');
        expect(fechas).not.toContain('2026-02-10');
      });

      it('un gasto relacionado con una compra aparece marcado, una sola vez, y no cambia el total de la compra', async () => {
        const { a, r, compraArroz } = await escenario();
        const g = await r.gastosMensuales({ mes: '2026-03' });
        const relacionados = g.grupos.flatMap((x) => x.gastos).filter((x) => x.relacionadoConCompra);
        expect(relacionados).toHaveLength(1);
        expect(relacionados[0]).toMatchObject({ importe: '500.00', compra: { id: compraArroz.compra.id, fechaCompra: '2026-03-05' } });
        expect(g.relacionados).toEqual({ cantidad: 1, total: '500.00' });
        // el importe se cuenta UNA vez en gastos y la compra no lo absorbe
        expect(g.grupos.flatMap((x) => x.gastos).filter((x) => x.importe === '500.00')).toHaveLength(1);
        expect((await a.compras.obtenerCompra(compraArroz.compra.id)).total).toBe('7200.00');
        expect((await r.comprasMensuales({ mes: '2026-03' })).totalGeneral).toBe('10200.00');
      });

      it('cada registro se puede rastrear: coincide con el gasto de origen y con el listado de gastos del período', async () => {
        const { a, r } = await escenario();
        const g = await r.gastosMensuales({ mes: '2026-03' });
        for (const gasto of g.grupos.flatMap((x) => x.gastos)) expect(await a.gastos.obtenerGasto(gasto.id)).toEqual(gasto);
        const lista = await a.gastos.listarGastos({ desde: g.desde, hasta: g.hasta, tamanoPagina: 100 });
        expect(lista.total).toBe(g.cantidadGastos);
        expect(lista.items.map((x) => x.id).sort()).toEqual(g.grupos.flatMap((x) => x.gastos.map((y) => y.id)).sort());
        expect(suma(lista.items.map((x) => x.importe))).toBe(Number(g.totalGeneral));
      });

      it('un mes sin gastos devuelve un reporte vacío válido, con ceros explícitos', async () => {
        const { r } = await escenario();
        expect(await r.gastosMensuales({ mes: '2026-01' })).toMatchObject({
          grupos: [], totalGeneral: '0.00', cantidadGastos: 0, relacionados: { cantidad: 0, total: '0.00' },
        });
      });
    });

    // -------------------------------------------------------------------------------- CONSUMO (RF-034)
    describe('consumo mensual', () => {
      it('agrupa por producto con cantidades y unidades, y los costos registrados manualmente van aparte', async () => {
        const { r } = await escenario();
        const k = await r.consumoMensual({ mes: '2026-03' });
        expect(k).toMatchObject({ mes: '2026-03', totalCostosRegistrados: '2300.00', cantidadConsumos: 4, consumosSinCosto: 1 });
        expect(k.grupos.map((g) => g.producto.nombre)).toEqual(['Arroz', 'Papa']); // orden por nombre
        const papa = productoDe(k, 'Papa');
        expect(papa).toMatchObject({ unidadBase: { abreviatura: 'kg' }, subtotalCantidadBase: '4', costosRegistrados: '1500.00', cantidadConsumos: 3, consumosSinCosto: 1 });
        expect(papa.consumos.map((c) => [c.cantidad, c.unidad.abreviatura, c.cantidadBase, c.costoImporte, c.costoOrigen])).toEqual([
          ['2', 'kg', '2', '1200.00', 'manual'], ['1', 'kg', '1', null, null], ['1', 'kg', '1', '300.00', 'manual'],
        ]);
        expect(productoDe(k, 'Arroz')).toMatchObject({ subtotalCantidadBase: '1', costosRegistrados: '800.00', cantidadConsumos: 1, consumosSinCosto: 0 });
      });

      it('un consumo sin costo es un valor FALTANTE: null, no suma y nunca aparece como cero', async () => {
        const { r } = await escenario();
        const k = await r.consumoMensual({ mes: '2026-03' });
        const sinCosto = k.grupos.flatMap((g) => g.consumos).filter((c) => c.costoImporte === null);
        expect(sinCosto).toHaveLength(1);
        expect(sinCosto[0].costoOrigen).toBeNull();
        expect(JSON.stringify(k)).not.toContain('"costoImporte":"0.00"');
        // el total son solo los costos registrados
        expect(suma(k.grupos.flatMap((g) => g.consumos).map((c) => c.costoImporte ?? 0))).toBe(Number(k.totalCostosRegistrados));
        expect(suma(k.grupos.map((g) => g.costosRegistrados))).toBe(Number(k.totalCostosRegistrados));
      });

      it('el mes se cuenta por el día de registro en hora de Costa Rica (23:30 del 31 es de marzo; 00:30 del 1 es de abril)', async () => {
        const { r } = await escenario();
        const marzo = await r.consumoMensual({ mes: '2026-03' });
        const abril = await r.consumoMensual({ mes: '2026-04' });
        expect(marzo.grupos.flatMap((g) => g.consumos).map((c) => c.costoImporte)).toContain('300.00');
        expect(abril).toMatchObject({ totalCostosRegistrados: '900.00', cantidadConsumos: 1, consumosSinCosto: 0 });
        expect(abril.grupos.flatMap((g) => g.consumos).map((c) => c.costoImporte)).toEqual(['900.00']);
      });

      it('cada registro se puede rastrear: coincide con el consumo de origen y con el listado de consumos del período', async () => {
        const { a, r } = await escenario();
        const k = await r.consumoMensual({ mes: '2026-03' });
        for (const c of k.grupos.flatMap((g) => g.consumos)) {
          const origen = await a.consumos.obtenerConsumo(c.id);
          expect(origen).toMatchObject({ id: c.id, movimientoId: c.movimientoId, costoImporte: c.costoImporte, costoOrigen: c.costoOrigen, cantidad: c.cantidad });
        }
        const lista = await a.consumos.listarConsumos({ desde: k.desde, hasta: k.hasta, tamanoPagina: 100 });
        expect(lista.total).toBe(k.cantidadConsumos);
        expect(lista.items.map((x) => x.id).sort()).toEqual(k.grupos.flatMap((g) => g.consumos.map((c) => c.id)).sort());
      });

      it('un consumo en una presentación muestra lo que se ingresó (2 cajas) y lo descontado en la unidad base (24 unidades)', async () => {
        const { a, r, un, producto } = await conSesion();
        const huevos = await producto('Huevos', 'u');
        const caja = await a.presentaciones.crearPresentacion(huevos.id, { nombre: 'Caja', unidadId: un.u, cantidadContenida: '12' });
        congelarReloj();
        enFecha('2026-03-05T18:00:00Z');
        await a.compras.registrarCompra({ fechaCompra: '2026-03-05', claveIdempotencia: 'c-huevos', lineas: [{ productoId: huevos.id, presentacionId: caja.id, cantidad: '5', costoUnitario: '2400' }] });
        enFecha('2026-03-10T18:00:00Z');
        await a.consumos.registrarConsumo({ productoId: huevos.id, presentacionId: caja.id, cantidad: '2', costoImporte: '4000', claveIdempotencia: 'k-huevos' });
        const k = await r.consumoMensual({ mes: '2026-03' });
        expect(k.grupos[0].consumos[0]).toMatchObject({ cantidad: '2', presentacion: { nombre: 'Caja' }, cantidadBase: '24', costoImporte: '4000.00' });
        expect(k.grupos[0]).toMatchObject({ unidadBase: { abreviatura: 'u' }, subtotalCantidadBase: '24' });
      });

      it('un mes sin consumos devuelve un reporte vacío válido', async () => {
        const { r } = await escenario();
        expect(await r.consumoMensual({ mes: '2026-01' })).toMatchObject({ grupos: [], totalCostosRegistrados: '0.00', cantidadConsumos: 0, consumosSinCosto: 0 });
      });
    });

    // -------------------------------------------------------------------------------- COSTOS TOTALES (RF-036)
    describe('costos totales mensuales', () => {
      it('cada componente mensual es igual a la suma de sus registros, y el total preliminar es la suma de los tres', async () => {
        const { r } = await escenario();
        const c = await r.costosMensuales({ mes: '2026-03' });
        const compras = await r.comprasMensuales({ mes: '2026-03' });
        const gastos = await r.gastosMensuales({ mes: '2026-03' });
        const consumo = await r.consumoMensual({ mes: '2026-03' });
        expect(c.componentes.compras).toEqual({ total: '10200.00', cantidadCompras: 2, cantidadLineas: 2 });
        expect(c.componentes.gastos).toEqual({ total: '1850.50', cantidadGastos: 4, relacionados: { cantidad: 1, total: '500.00' } });
        expect(c.componentes.consumo).toEqual({ total: '2300.00', cantidadConsumos: 4, consumosSinCosto: 1 });
        // = suma de los registros de origen
        expect(c.componentes.compras.total).toBe(compras.totalGeneral);
        expect(suma(compras.grupos.flatMap((g) => g.lineas.map((l) => l.costoTotal)))).toBe(Number(c.componentes.compras.total));
        expect(c.componentes.gastos.total).toBe(gastos.totalGeneral);
        expect(suma(gastos.grupos.flatMap((g) => g.gastos.map((x) => x.importe)))).toBe(Number(c.componentes.gastos.total));
        expect(c.componentes.consumo.total).toBe(consumo.totalCostosRegistrados);
        expect(suma(consumo.grupos.flatMap((g) => g.consumos.map((x) => x.costoImporte ?? 0)))).toBe(Number(c.componentes.consumo.total));
        expect(c.totalPreliminar).toBe('14350.50');
        expect(suma([c.componentes.compras.total, c.componentes.gastos.total, c.componentes.consumo.total])).toBe(Number(c.totalPreliminar));
        expect(c.sinRegistros).toBe(false);
      });

      it('el total es PRELIMINAR por diseño: nunca se llama total ni promedio, y el gasto relacionado se cuenta una sola vez', async () => {
        const { r } = await escenario();
        const c = await r.costosMensuales({ mes: '2026-03' });
        expect(Object.keys(c)).toEqual(['mes', 'desde', 'hasta', 'componentes', 'totalPreliminar', 'sinRegistros']);
        expect(Object.keys(c.componentes)).toEqual(['compras', 'gastos', 'consumo']);
        expect(JSON.stringify(c)).not.toMatch(/promedio|oficial/i);
        // los 500 del gasto relacionado están en Gastos (una vez) y la compra de arroz sigue en 7200
        expect(c.componentes.gastos.total).toBe('1850.50');
        expect(c.componentes.compras.total).toBe('10200.00');
      });

      it('cada mes se calcula por su propio período: febrero y abril no se mezclan con marzo', async () => {
        const { r } = await escenario();
        expect((await r.costosMensuales({ mes: '2026-02' })).totalPreliminar).toBe('5700.00'); // 5000 + 700
        const abril = await r.costosMensuales({ mes: '2026-04' });
        expect(abril.componentes).toEqual({
          compras: { total: '4550.00', cantidadCompras: 1, cantidadLineas: 1 },
          gastos: { total: '50.00', cantidadGastos: 1, relacionados: { cantidad: 0, total: '0.00' } },
          consumo: { total: '900.00', cantidadConsumos: 1, consumosSinCosto: 0 },
        });
        expect(abril.totalPreliminar).toBe('5500.00');
      });

      it('un mes sin registros se muestra explícitamente: sinRegistros y todo en cero', async () => {
        const { r } = await escenario();
        expect(await r.costosMensuales({ mes: '2026-01' })).toEqual({
          mes: '2026-01', desde: '2026-01-01', hasta: '2026-01-31',
          componentes: {
            compras: { total: '0.00', cantidadCompras: 0, cantidadLineas: 0 },
            gastos: { total: '0.00', cantidadGastos: 0, relacionados: { cantidad: 0, total: '0.00' } },
            consumo: { total: '0.00', cantidadConsumos: 0, consumosSinCosto: 0 },
          },
          totalPreliminar: '0.00', sinRegistros: true,
        });
      });

      it('un mes con solo consumos sin costo NO es un mes sin registros, aunque su total sea cero', async () => {
        const { a, r, producto, consumir } = await conSesion();
        const papa = await producto('Papa');
        congelarReloj();
        enFecha('2026-05-10T18:00:00Z');
        await a.inventario.registrarMovimiento({ productoId: papa.id, tipo: 'ingreso', subtipo: 'inventario_inicial', cantidad: 5, unidadId: papa.unidadBaseId, claveIdempotencia: 'ini-1' });
        await consumir(papa, '2');
        const c = await r.costosMensuales({ mes: '2026-05' });
        expect(c).toMatchObject({ sinRegistros: false, totalPreliminar: '0.00' });
        expect(c.componentes.consumo).toEqual({ total: '0.00', cantidadConsumos: 1, consumosSinCosto: 1 });
      });

      it('los importes son exactos: sin errores de coma flotante al sumar decimales', async () => {
        const { r, gastar } = await conSesion();
        congelarReloj();
        enFecha('2026-03-10T18:00:00Z');
        await gastar('2026-03-10', 'Flete', '0,1');
        await gastar('2026-03-10', 'Flete', '0,2');
        const c = await r.costosMensuales({ mes: '2026-03' });
        expect(c.componentes.gastos.total).toBe('0.30');
        expect(c.totalPreliminar).toBe('0.30');
      });
    });

    // -------------------------------------------------------------------------------- COSTOS POR AÑO (apoyo al promedio preliminar)
    describe('costos del año', () => {
      it('devuelve los meses del año que ya empezaron, con los meses sin registros marcados, y cada mes coincide con costosMensuales', async () => {
        const { r } = await escenario();
        const anual = await r.costosDelAnio({ anio: '2026' });
        expect(anual).toMatchObject({ anio: '2026', mesesConRegistros: 3, mesesSinRegistros: 1 });
        expect(anual.meses.map((m) => m.mes)).toEqual(['2026-01', '2026-02', '2026-03', '2026-04']); // hoy es 20 de abril: no hay meses futuros
        expect(anual.meses.map((m) => [m.mes, m.totalPreliminar, m.sinRegistros])).toEqual([
          ['2026-01', '0.00', true], ['2026-02', '5700.00', false], ['2026-03', '14350.50', false], ['2026-04', '5500.00', false],
        ]);
        for (const m of anual.meses) {
          const mensual = await r.costosMensuales({ mes: m.mes });
          expect(m).toEqual({
            mes: m.mes, compras: mensual.componentes.compras.total, gastos: mensual.componentes.gastos.total, consumo: mensual.componentes.consumo.total,
            totalPreliminar: mensual.totalPreliminar, sinRegistros: mensual.sinRegistros,
          });
        }
      });

      it('un año terminado trae los doce meses; un año que todavía no empezó, ninguno', async () => {
        const { r } = await escenario();
        const pasado = await r.costosDelAnio({ anio: '2025' });
        expect(pasado.meses).toHaveLength(12);
        expect(pasado).toMatchObject({ mesesConRegistros: 0, mesesSinRegistros: 12 });
        expect(pasado.meses.every((m) => m.sinRegistros && m.totalPreliminar === '0.00')).toBe(true);
        expect(await r.costosDelAnio({ anio: '2027' })).toEqual({ anio: '2027', meses: [], mesesConRegistros: 0, mesesSinRegistros: 0 });
      });
    });

    it('los reportes son de solo lectura: consultarlos no cambia existencias, movimientos ni registros', async () => {
      const { a, r } = await escenario();
      const antes = await a.inventario.verificarConsistencia();
      const gastosAntes = (await a.gastos.listarGastos({ tamanoPagina: 100 })).total;
      const consumosAntes = (await a.consumos.listarConsumos({ tamanoPagina: 100 })).total;
      await r.gastosMensuales({ mes: '2026-03' });
      await r.consumoMensual({ mes: '2026-03' });
      await r.costosMensuales({ mes: '2026-03' });
      await r.costosDelAnio({ anio: '2026' });
      expect(await a.inventario.verificarConsistencia()).toEqual(antes);
      expect((await a.gastos.listarGastos({ tamanoPagina: 100 })).total).toBe(gastosAntes);
      expect((await a.consumos.listarConsumos({ tamanoPagina: 100 })).total).toBe(consumosAntes);
    });
  });
}
