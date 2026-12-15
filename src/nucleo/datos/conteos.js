// REGLAS DEL CONTEO FÍSICO Y LA CONCILIACIÓN (Versión 11: RF-037, RNF-078)
// Funciones puras, sin acceso a datos. Las usa el adaptador de demostración y las debe reutilizar (o replicar dentro de la
// base) cualquier adaptador real.
//
// REGLA CENTRAL: CONTAR NO MODIFICA EL INVENTARIO. Un conteo solo registra lo que se contó y lo compara con la existencia digital;
// nunca crea movimientos ni toca existencias. Corregir una diferencia es un ajuste (V12), que es otra operación y siempre pasa por
// `registrarMovimiento`.
import { lanzarSiHayCampos, TAMANO_PAGINA_DEFECTO, TAMANO_PAGINA_MAX } from './productos.js';
import { esFechaValida } from './compras.js';
import { diaEnCostaRica } from './movimientos.js';
import { limpiarEspacios } from '../../compartido/utilidades/texto.js';
import { Decimal, leerDecimal } from '../../compartido/utilidades/decimales.js';

export const ESTADOS_CONTEO = Object.freeze(['en_curso', 'finalizado']);
export const ESTADOS_DE_LINEA = Object.freeze(['coincide', 'faltante', 'sobrante']);
export const NOTA_CONTEO_MAX = 500;
export const CLAVE_CONTEO_MAX = 100;
export const CANTIDAD_FISICA_MAX = new Decimal('1000000000'); // PROVISIONAL

const textoOpcional = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);

/**
 * Valida la entrada de `iniciarConteo`: { nota?, claveIdempotencia }. Lanza VALIDACION con todos los mensajes por campo juntos.
 * El usuario, la hora de inicio y el id los asigna la capa de datos.
 */
export function validarInicioDeConteo(entrada) {
  const e = entrada && typeof entrada === 'object' ? entrada : {};
  const campos = {};
  const claveIdempotencia = typeof e.claveIdempotencia === 'string' ? limpiarEspacios(e.claveIdempotencia) : '';
  if (!claveIdempotencia) campos.claveIdempotencia = 'Falta la clave de idempotencia de la operación.';
  else if (claveIdempotencia.length > CLAVE_CONTEO_MAX) campos.claveIdempotencia = `La clave de idempotencia no puede pasar de ${CLAVE_CONTEO_MAX} caracteres.`;
  let nota = null;
  if (e.nota !== undefined && e.nota !== null) {
    if (typeof e.nota !== 'string') campos.nota = 'La nota debe ser texto.';
    else {
      nota = textoOpcional(e.nota);
      if (nota && nota.length > NOTA_CONTEO_MAX) campos.nota = `La nota no puede pasar de ${NOTA_CONTEO_MAX} caracteres.`;
    }
  }
  lanzarSiHayCampos(campos);
  return { nota, claveIdempotencia };
}

/**
 * Valida la entrada de `registrarCantidadFisica`: { conteoId, productoId, cantidad, unidadId | presentacionId }.
 * A diferencia de un movimiento, la cantidad contada PUEDE SER CERO («no queda nada»), pero no negativa.
 * Devuelve la cantidad como texto decimal exacto.
 */
export function validarCantidadFisica(entrada) {
  const e = entrada && typeof entrada === 'object' ? entrada : {};
  const campos = {};
  if (typeof e.conteoId !== 'string' || !e.conteoId) campos.conteoId = 'Falta el conteo.';
  if (typeof e.productoId !== 'string' || !e.productoId) campos.productoId = 'Elegí el producto.';

  let cantidad = null;
  if (e.cantidad === undefined || e.cantidad === null || String(e.cantidad).trim() === '') campos.cantidad = 'Escribí la cantidad contada (si no queda nada, escribí 0).';
  else {
    const c = leerDecimal(e.cantidad);
    if (c === null) campos.cantidad = 'Escribí la cantidad con números (por ejemplo 3, 0,5 o 0).';
    else if (c.greaterThan(CANTIDAD_FISICA_MAX)) campos.cantidad = 'La cantidad es demasiado grande.';
    else cantidad = c;
  }

  const unidadId = typeof e.unidadId === 'string' && e.unidadId ? e.unidadId : null;
  const presentacionId = typeof e.presentacionId === 'string' && e.presentacionId ? e.presentacionId : null;
  if (!unidadId && !presentacionId) campos.unidadId = 'Elegí en qué se contó (la unidad o la presentación).';
  else if (unidadId && presentacionId) campos.unidadId = 'Indicá la unidad o la presentación, no las dos.';

  lanzarSiHayCampos(campos);
  return { conteoId: e.conteoId, productoId: e.productoId, cantidad: cantidad.toFixed(), unidadId, presentacionId };
}

/**
 * Compara lo contado con la existencia digital (las dos en la unidad base):
 *   diferencia = contado − digital;  coincide (0) · faltante (contado menor que digital) · sobrante (contado mayor que digital)
 */
export function calcularDiferencia(cantidadFisicaBase, existenciaDigitalBase) {
  const d = new Decimal(cantidadFisicaBase).minus(existenciaDigitalBase);
  return { diferencia: d.toFixed(), estado: d.isZero() ? 'coincide' : d.isNegative() ? 'faltante' : 'sobrante' };
}

/** Cuenta cuántos productos se contaron y cuántos coinciden, faltan o sobran. */
export function resumenDeLineas(lineas) {
  const r = { productosContados: lineas.length, coinciden: 0, faltantes: 0, sobrantes: 0 };
  for (const l of lineas) {
    if (l.estado === 'coincide') r.coinciden += 1;
    else if (l.estado === 'faltante') r.faltantes += 1;
    else r.sobrantes += 1;
  }
  return r;
}

/** Completa y valida los parámetros de `listarConteos`. Lanza VALIDACION con todos los mensajes por campo juntos. */
export function normalizarConsultaConteos({ estado = '', desde = '', hasta = '', productoId = '', pagina = 1, tamanoPagina = TAMANO_PAGINA_DEFECTO } = {}) {
  const campos = {};
  if (estado && !ESTADOS_CONTEO.includes(estado)) campos.estado = 'El estado del conteo no es válido.';
  if (desde && !esFechaValida(desde)) campos.desde = 'La fecha «desde» no es válida.';
  if (hasta && !esFechaValida(hasta)) campos.hasta = 'La fecha «hasta» no es válida.';
  if (!campos.desde && !campos.hasta && desde && hasta && desde > hasta) campos.hasta = 'La fecha «hasta» no puede ser anterior a «desde».';
  lanzarSiHayCampos(campos);
  return {
    estado: estado || '', desde: desde || '', hasta: hasta || '', productoId: productoId || '',
    pagina: Math.max(1, Math.floor(Number(pagina)) || 1),
    tamanoPagina: Math.min(TAMANO_PAGINA_MAX, Math.max(1, Math.floor(Number(tamanoPagina)) || TAMANO_PAGINA_DEFECTO)),
  };
}

/** ¿El conteo cumple los filtros de fecha (por el día en que se inició, hora de Costa Rica) y de producto? */
export function conteoCumpleFiltros(conteo, lineasDelConteo, { desde, hasta, productoId }) {
  if (desde || hasta) {
    const dia = diaEnCostaRica(conteo.iniciadoEn);
    if ((desde && dia < desde) || (hasta && dia > hasta)) return false;
  }
  return !productoId || lineasDelConteo.some((l) => l.productoId === productoId);
}
