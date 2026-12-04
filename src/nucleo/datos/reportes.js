// REGLAS DE LOS REPORTES MENSUALES (Versión 9: RF-031, RF-032, RNF-086; Versión 10: RF-033, RF-034, RF-036)
// Funciones puras, sin acceso a datos. Las usa el adaptador de demostración y las debe reutilizar
// (o replicar en la base, como consultas) cualquier adaptador real. Todo es de SOLO LECTURA: los reportes
// salen de los movimientos y las compras guardados, así que solo reflejan operaciones confirmadas.
import { ErrorDatos, CODIGOS } from './errores.js';
import { diaEnCostaRica } from './movimientos.js';
import { Decimal } from '../../compartido/utilidades/decimales.js';
import { normalizarNombre } from '../../compartido/utilidades/texto.js';

export const ANIO_MINIMO = 2000;
export const ANIO_MAXIMO = 2100;

/**
 * Valida un mes 'AAAA-MM' y devuelve { mes, desde, hasta }: el primer y el último día del mes ('AAAA-MM-DD').
 * Lanza VALIDACION con campos.mes si falta o no es válido.
 */
export function validarMes(mes) {
  const falla = (mensaje) => { throw new ErrorDatos(CODIGOS.VALIDACION, mensaje, { mes: mensaje }); };
  if (typeof mes !== 'string' || !mes) falla('Elegí un mes.');
  const partes = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(mes);
  if (!partes) falla('El mes no es válido. Usá el formato AAAA-MM, por ejemplo 2026-03.');
  const anio = Number(partes[1]);
  const numeroDeMes = Number(partes[2]);
  if (anio < ANIO_MINIMO || anio > ANIO_MAXIMO) falla(`El año debe estar entre ${ANIO_MINIMO} y ${ANIO_MAXIMO}.`);
  const ultimoDia = new Date(Date.UTC(anio, numeroDeMes, 0)).getUTCDate();
  return { mes, desde: `${mes}-01`, hasta: `${mes}-${String(ultimoDia).padStart(2, '0')}` };
}

/**
 * Existencia de cada producto AL CIERRE de un día (`hasta`, inclusive, en hora de Costa Rica): la suma de
 * sentido × cantidad base de todos sus movimientos hasta ese día. En la unidad base del producto, como texto decimal exacto.
 * Devuelve [{ productoId, unidadBaseId, existencia, cantidadMovimientos }] (sin ordenar) para los productos que
 * tienen al menos un movimiento hasta esa fecha (la existencia puede ser 0).
 */
export function inventarioAlCierre(movimientos, { hasta }) {
  const grupos = new Map();
  for (const m of movimientos) {
    if (diaEnCostaRica(m.fechaHora) > hasta) continue;
    let g = grupos.get(m.productoId);
    if (!g) {
      g = { productoId: m.productoId, unidadBaseId: m.unidadBaseId, existencia: new Decimal(0), cantidadMovimientos: 0 };
      grupos.set(m.productoId, g);
    }
    g.existencia = g.existencia.plus(new Decimal(m.cantidadBase).times(m.sentido));
    g.cantidadMovimientos += 1;
  }
  return [...grupos.values()].map((g) => ({
    productoId: g.productoId, unidadBaseId: g.unidadBaseId, existencia: g.existencia.toFixed(), cantidadMovimientos: g.cantidadMovimientos,
  }));
}

/**
 * Resumen de movimientos de un período (`desde` y `hasta` inclusivos, en hora de Costa Rica), por producto:
 *   saldoInicial = existencia al cierre del día anterior a `desde`
 *   ingresos     = suma de los ingresos del período
 *   salidas      = salidas generales + consumos (se conserva cada subtotal)
 *   ajustes      = suma con signo de los ajustes del período
 *   saldoFinal   = saldoInicial + ingresos − salidas + ajustes   (siempre; es la existencia al cierre del período)
 * Incluye un producto si tuvo movimientos en el período o si empezó con saldo distinto de cero (así el saldo no «desaparece»).
 * Devuelve [{ productoId, unidadBaseId, saldoInicial, ingresos, salidas, salidasGenerales, consumos, ajustes, saldoFinal,
 *             cantidadIngresos, cantidadSalidas, cantidadAjustes }] (sin ordenar).
 */
export function resumenDelMes(movimientos, { desde, hasta }) {
  const grupos = new Map();
  for (const m of movimientos) {
    const dia = diaEnCostaRica(m.fechaHora);
    if (dia > hasta) continue;
    let g = grupos.get(m.productoId);
    if (!g) {
      g = {
        productoId: m.productoId, unidadBaseId: m.unidadBaseId,
        saldoInicial: new Decimal(0), ingresos: new Decimal(0), salidasGenerales: new Decimal(0), consumos: new Decimal(0), ajustes: new Decimal(0),
        cantidadIngresos: 0, cantidadSalidas: 0, cantidadAjustes: 0,
      };
      grupos.set(m.productoId, g);
    }
    const cantidad = new Decimal(m.cantidadBase);
    if (dia < desde) {
      g.saldoInicial = g.saldoInicial.plus(cantidad.times(m.sentido));
    } else if (m.tipo === 'ingreso') {
      g.ingresos = g.ingresos.plus(cantidad);
      g.cantidadIngresos += 1;
    } else if (m.tipo === 'salida') {
      if (m.subtipo === 'consumo') g.consumos = g.consumos.plus(cantidad);
      else g.salidasGenerales = g.salidasGenerales.plus(cantidad);
      g.cantidadSalidas += 1;
    } else {
      g.ajustes = g.ajustes.plus(cantidad.times(m.sentido));
      g.cantidadAjustes += 1;
    }
  }
  return [...grupos.values()]
    .filter((g) => g.cantidadIngresos + g.cantidadSalidas + g.cantidadAjustes > 0 || !g.saldoInicial.isZero())
    .map((g) => {
      const salidas = g.salidasGenerales.plus(g.consumos);
      return {
        productoId: g.productoId, unidadBaseId: g.unidadBaseId,
        saldoInicial: g.saldoInicial.toFixed(), ingresos: g.ingresos.toFixed(), salidas: salidas.toFixed(),
        salidasGenerales: g.salidasGenerales.toFixed(), consumos: g.consumos.toFixed(), ajustes: g.ajustes.toFixed(),
        saldoFinal: g.saldoInicial.plus(g.ingresos).minus(salidas).plus(g.ajustes).toFixed(),
        cantidadIngresos: g.cantidadIngresos, cantidadSalidas: g.cantidadSalidas, cantidadAjustes: g.cantidadAjustes,
      };
    });
}

/**
 * Compras de un período, agrupadas por producto. El período se cuenta por la FECHA DE LA COMPRA (`fechaCompra`, la que eligió
 * el usuario), no por el día en que se registró. Los costos son los registrados en cada línea: no se promedian ni se convierten.
 * Cada grupo trae sus líneas (de la más antigua a la más reciente), el subtotal del costo y la cantidad total en la unidad base
 * del producto (la del ingreso que generó cada línea). Devuelve { grupos, totalGeneral, cantidadCompras, cantidadLineas } (grupos sin ordenar).
 */
export function comprasDelMes(compras, lineas, movimientos, { desde, hasta }) {
  const delPeriodo = new Map();
  for (const c of compras) if (c.fechaCompra >= desde && c.fechaCompra <= hasta) delPeriodo.set(c.id, c);
  const movimientoPorId = new Map(movimientos.map((m) => [m.id, m]));
  const grupos = new Map();
  const comprasConLineas = new Set();
  lineas.forEach((linea, posicion) => {
    const compra = delPeriodo.get(linea.compraId);
    if (!compra) return;
    comprasConLineas.add(compra.id);
    const m = movimientoPorId.get(linea.movimientoId);
    let g = grupos.get(linea.productoId);
    if (!g) {
      g = { productoId: linea.productoId, unidadBaseId: m?.unidadBaseId ?? null, lineas: [], subtotalCosto: new Decimal(0), subtotalCantidadBase: new Decimal(0) };
      grupos.set(linea.productoId, g);
    }
    const cantidadBase = m ? m.cantidadBase : '0';
    g.lineas.push({
      lineaId: linea.id, compraId: compra.id, fechaCompra: compra.fechaCompra, cantidad: linea.cantidad, unidadId: linea.unidadId,
      presentacionId: linea.presentacionId ?? null, costoUnitario: linea.costoUnitario, costoTotal: linea.costoTotal, cantidadBase,
      _orden: [compra.fechaCompra, compra.registradaEn ?? '', posicion],
    });
    g.subtotalCosto = g.subtotalCosto.plus(linea.costoTotal);
    g.subtotalCantidadBase = g.subtotalCantidadBase.plus(cantidadBase);
  });
  let totalGeneral = new Decimal(0);
  const resultado = [...grupos.values()].map((g) => {
    totalGeneral = totalGeneral.plus(g.subtotalCosto);
    const ordenadas = g.lineas
      .sort((a, b) => (a._orden[0] < b._orden[0] ? -1 : a._orden[0] > b._orden[0] ? 1 : 0)
        || (a._orden[1] < b._orden[1] ? -1 : a._orden[1] > b._orden[1] ? 1 : 0) || a._orden[2] - b._orden[2])
      .map(({ _orden, ...linea }) => linea);
    return {
      productoId: g.productoId, unidadBaseId: g.unidadBaseId, lineas: ordenadas,
      subtotalCosto: g.subtotalCosto.toFixed(2), subtotalCantidadBase: g.subtotalCantidadBase.toFixed(), cantidadLineas: ordenadas.length,
    };
  });
  return {
    grupos: resultado, totalGeneral: totalGeneral.toFixed(2),
    cantidadCompras: comprasConLineas.size, cantidadLineas: resultado.reduce((t, g) => t + g.cantidadLineas, 0),
  };
}

/**
 * Valida un año 'AAAA' (texto o número) y devuelve { anio, meses }: los doce meses 'AAAA-MM'.
 * Lanza VALIDACION con campos.anio si falta o no es válido.
 */
export function validarAnio(anio) {
  const falla = (mensaje) => { throw new ErrorDatos(CODIGOS.VALIDACION, mensaje, { anio: mensaje }); };
  const texto = typeof anio === 'number' && Number.isInteger(anio) ? String(anio) : anio;
  if (typeof texto !== 'string' || !texto) falla('Elegí un año.');
  if (!/^\d{4}$/.test(texto)) falla('El año no es válido. Usá cuatro cifras, por ejemplo 2026.');
  const numero = Number(texto);
  if (numero < ANIO_MINIMO || numero > ANIO_MAXIMO) falla(`El año debe estar entre ${ANIO_MINIMO} y ${ANIO_MAXIMO}.`);
  return { anio: texto, meses: Array.from({ length: 12 }, (_, i) => `${texto}-${String(i + 1).padStart(2, '0')}`) };
}

const comparar = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * (V10, RF-033) Gastos de un período, agrupados por CONCEPTO (sin distinguir mayúsculas ni tildes). El período se cuenta por la
 * FECHA DEL GASTO (`fechaGasto`, la que eligió el usuario). Cada gasto aparece UNA sola vez, con sus registros dentro de su concepto.
 * Los gastos con `compraId` se cuentan como RELACIONADOS con una compra: siguen siendo un importe aparte (NO cambian el total de la
 * compra) y se señalan para que nadie los sume dos veces por error. Importes exactos.
 * Devuelve { grupos: [{ concepto, gastos, subtotal, cantidadGastos, totalRelacionados, cantidadRelacionados }], total, cantidadGastos,
 *            totalRelacionados, cantidadRelacionados } (grupos sin ordenar; `gastos` son los registros originales, de la fecha más antigua a la más reciente).
 */
export function gastosDelMes(gastos, { desde, hasta }) {
  const delPeriodo = gastos
    .map((gasto, posicion) => ({ gasto, posicion }))
    .filter(({ gasto }) => gasto.fechaGasto >= desde && gasto.fechaGasto <= hasta)
    .sort((a, b) => comparar(a.gasto.fechaGasto, b.gasto.fechaGasto) || comparar(a.gasto.registradoEn ?? '', b.gasto.registradoEn ?? '') || a.posicion - b.posicion);
  const grupos = new Map();
  let total = new Decimal(0);
  let totalRelacionados = new Decimal(0);
  let cantidadRelacionados = 0;
  for (const { gasto } of delPeriodo) {
    const clave = normalizarNombre(gasto.concepto);
    let g = grupos.get(clave);
    if (!g) {
      g = { concepto: gasto.concepto, gastos: [], subtotal: new Decimal(0), totalRelacionados: new Decimal(0), cantidadRelacionados: 0 };
      grupos.set(clave, g);
    }
    g.gastos.push(gasto);
    g.subtotal = g.subtotal.plus(gasto.importe);
    total = total.plus(gasto.importe);
    if (gasto.compraId) {
      g.totalRelacionados = g.totalRelacionados.plus(gasto.importe);
      g.cantidadRelacionados += 1;
      totalRelacionados = totalRelacionados.plus(gasto.importe);
      cantidadRelacionados += 1;
    }
  }
  return {
    grupos: [...grupos.values()].map((g) => ({
      concepto: g.concepto, gastos: g.gastos, subtotal: g.subtotal.toFixed(2), cantidadGastos: g.gastos.length,
      totalRelacionados: g.totalRelacionados.toFixed(2), cantidadRelacionados: g.cantidadRelacionados,
    })),
    total: total.toFixed(2), cantidadGastos: delPeriodo.length, totalRelacionados: totalRelacionados.toFixed(2), cantidadRelacionados,
  };
}

/**
 * (V10, RF-034) Consumos de un período, agrupados por producto. El período se cuenta por el DÍA de registro del consumo en hora de
 * Costa Rica. Cada grupo trae las cantidades (en la unidad base del producto) y, APARTE, los costos registrados MANUALMENTE: un
 * consumo sin costo es un valor FALTANTE (se cuenta en `consumosSinCosto`), nunca un cero ni un costo inventado.
 * Devuelve { grupos: [{ productoId, unidadBaseId, consumos, subtotalCantidadBase, subtotalCosto, cantidadConsumos, consumosSinCosto }],
 *            totalCostosRegistrados, cantidadConsumos, consumosSinCosto } (grupos sin ordenar; `consumos` = [{ consumo, movimiento }]).
 */
export function consumoDelMes(consumos, movimientos, { desde, hasta }) {
  const movimientoPorId = new Map(movimientos.map((m) => [m.id, m]));
  const delPeriodo = consumos
    .map((consumo, posicion) => ({ consumo, posicion, movimiento: movimientoPorId.get(consumo.movimientoId) }))
    .filter(({ consumo, movimiento }) => {
      if (!movimiento) return false;
      const dia = diaEnCostaRica(consumo.fechaRegistro);
      return dia >= desde && dia <= hasta;
    })
    .sort((a, b) => comparar(a.consumo.fechaRegistro, b.consumo.fechaRegistro) || a.posicion - b.posicion);
  const grupos = new Map();
  let totalCostos = new Decimal(0);
  let sinCosto = 0;
  for (const { consumo, movimiento } of delPeriodo) {
    let g = grupos.get(movimiento.productoId);
    if (!g) {
      g = { productoId: movimiento.productoId, unidadBaseId: movimiento.unidadBaseId, consumos: [], subtotalCantidadBase: new Decimal(0), subtotalCosto: new Decimal(0), consumosSinCosto: 0 };
      grupos.set(movimiento.productoId, g);
    }
    g.consumos.push({ consumo, movimiento });
    g.subtotalCantidadBase = g.subtotalCantidadBase.plus(movimiento.cantidadBase);
    if (consumo.costoImporte === null || consumo.costoImporte === undefined) {
      g.consumosSinCosto += 1;
      sinCosto += 1;
    } else {
      g.subtotalCosto = g.subtotalCosto.plus(consumo.costoImporte);
      totalCostos = totalCostos.plus(consumo.costoImporte);
    }
  }
  return {
    grupos: [...grupos.values()].map((g) => ({
      productoId: g.productoId, unidadBaseId: g.unidadBaseId, consumos: g.consumos, subtotalCantidadBase: g.subtotalCantidadBase.toFixed(),
      subtotalCosto: g.subtotalCosto.toFixed(2), cantidadConsumos: g.consumos.length, consumosSinCosto: g.consumosSinCosto,
    })),
    totalCostosRegistrados: totalCostos.toFixed(2), cantidadConsumos: delPeriodo.length, consumosSinCosto: sinCosto,
  };
}

/**
 * (V10, RF-036) Costos de un mes con TRES COMPONENTES SEPARADOS que no son intercambiables:
 *   compras  = costo total de las líneas de compra del mes (por fecha de la compra)
 *   gastos   = importe de los gastos del mes (por fecha del gasto), con los relacionados con una compra señalados
 *   consumo  = costos registrados manualmente en los consumos del mes (los consumos sin costo son faltantes y NO suman)
 * `totalPreliminar` es la suma de los tres y NUNCA es una cifra oficial: el hogar no definió qué categorías forman el total ni cómo se valora
 * el consumo, y compras y costo de consumo pueden contar dos veces el mismo dinero (lo comprado y lo consumido).
 * Un mes `sinRegistros` no tiene compras, gastos ni consumos.
 */
export function costosDelMes({ compras, lineas, movimientos, gastos, consumos }, { desde, hasta }) {
  const c = comprasDelMes(compras, lineas, movimientos, { desde, hasta });
  const g = gastosDelMes(gastos, { desde, hasta });
  const k = consumoDelMes(consumos, movimientos, { desde, hasta });
  const totalPreliminar = new Decimal(c.totalGeneral).plus(g.total).plus(k.totalCostosRegistrados);
  return {
    compras: { total: c.totalGeneral, cantidadCompras: c.cantidadCompras, cantidadLineas: c.cantidadLineas },
    gastos: { total: g.total, cantidadGastos: g.cantidadGastos, relacionados: { cantidad: g.cantidadRelacionados, total: g.totalRelacionados } },
    consumo: { total: k.totalCostosRegistrados, cantidadConsumos: k.cantidadConsumos, consumosSinCosto: k.consumosSinCosto },
    totalPreliminar: totalPreliminar.toFixed(2),
    sinRegistros: c.cantidadCompras + g.cantidadGastos + k.cantidadConsumos === 0,
  };
}

/**
 * Los meses 'AAAA-MM' de un año que ya empezaron: los doce si el año ya terminó; solo hasta el mes actual (`mesActual`, en hora de
 * Costa Rica) si es el año en curso; ninguno si el año todavía no empezó (no se inventan meses futuros «vacíos»).
 */
export function mesesDelReporteAnual(meses, mesActual) {
  return meses.filter((mes) => mes <= mesActual);
}

