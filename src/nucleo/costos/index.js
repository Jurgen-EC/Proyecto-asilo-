// MÓDULO AISLADO DE COSTOS (Versión 8)
//
// El COSTO PROMEDIO está BLOQUEADO (RF-027, RF-028, RF-029): depende de una fórmula que el hogar todavía NO aprobó.
// Este módulo deja esa lógica AISLADA y lista: cuando el hogar apruebe la fórmula, se implementa AQUÍ (y solo aquí) y las
// pantallas que ya la llaman empiezan a mostrar el valor sin cambiar nada más.
//
// NO asumir promedio ponderado, promedio simple, último costo ni costo por unidad base. Nada en el sistema presenta un
// promedio como oficial: hasta entonces la interfaz dice «Pendiente de definición».
//
// El historial de costos de adquisición (lo que costó cada línea de compra) es información REAL y se muestra tal cual, sin
// rotularla como promedio y sin promediarla.
//
// (V10) Aquí también vive el PROMEDIO PRELIMINAR de los costos totales mensuales (RF-035): una vista de referencia, siempre rotulada
// «Preliminar», que NUNCA es una cifra oficial y NO aparece en la vista imprimible.
import { Decimal } from '../../compartido/utilidades/decimales.js';

export const TEXTO_COSTO_PENDIENTE = 'Pendiente de definición';

/** Se lanza mientras el hogar no apruebe la fórmula del costo promedio. */
export class FormulaPendiente extends Error {
  constructor(mensaje = 'La fórmula del costo promedio está pendiente de aprobación del hogar.') {
    super(mensaje);
    this.name = 'FormulaPendiente';
    this.codigo = 'FORMULA_PENDIENTE';
  }
}

/**
 * Costo promedio de un producto. BLOQUEADO: siempre lanza `FormulaPendiente`.
 * `historial`: las líneas de compra del producto (lo que una fórmula aprobada necesitaría).
 */
// eslint-disable-next-line no-unused-vars
export function calcularCostoPromedio(historial) {
  throw new FormulaPendiente();
}

/**
 * Lo que la pantalla muestra en la columna «Costo promedio»: el valor si algún día existe la fórmula, o «Pendiente de definición».
 * La pantalla SIEMPRE pasa por aquí: así, al aprobarse la fórmula, solo cambia `calcularCostoPromedio`.
 */
export function costoPromedioParaMostrar(historial) {
  try {
    return { pendiente: false, valor: calcularCostoPromedio(historial) };
  } catch (error) {
    if (error instanceof FormulaPendiente) return { pendiente: true, texto: TEXTO_COSTO_PENDIENTE };
    throw error;
  }
}

/**
 * ¿Está cerrado el período al que pertenece un día ('AAAA-MM-DD')? El costo de un consumo solo se puede editar mientras NO haya cierre.
 * El «cierre» todavía NO existe como concepto (se define con los reportes mensuales, V9 y V10): por ahora ningún período está cerrado.
 */
// eslint-disable-next-line no-unused-vars
export function periodoCerrado(dia) {
  return false;
}

export const ROTULO_PRELIMINAR = 'Preliminar, fórmula pendiente de aprobación';

/**
 * PROMEDIO PRELIMINAR de los costos totales mensuales (RF-035). NO ES UNA CIFRA OFICIAL: la fórmula del hogar está pendiente.
 * `meses`: [{ mes, totalPreliminar (texto decimal), sinRegistros }] (los de un reporte anual).
 *
 * SUPUESTO PROVISIONAL (para tener una vista de referencia; el hogar debe confirmarlo): promedio simple (media aritmética) de los
 * totales de los meses CON registros. Los meses sin registros NO se incluyen y se cuentan aparte: qué se hace con ellos, qué período
 * usa el promedio y qué categorías forman el total están pendientes. Cada total mensual ya es preliminar (componentes por confirmar).
 * Redondeo a 2 decimales (half-up). Devuelve { disponible, promedio (texto con 2 decimales o null), mesesIncluidos, mesesSinRegistros, rotulo }.
 */
export function calcularPromedioMensualPreliminar(meses) {
  const lista = Array.isArray(meses) ? meses : [];
  const conRegistros = lista.filter((m) => !m.sinRegistros);
  const mesesSinRegistros = lista.length - conRegistros.length;
  const rotulo = ROTULO_PRELIMINAR;
  if (conRegistros.length === 0) return { disponible: false, promedio: null, mesesIncluidos: 0, mesesSinRegistros, rotulo };
  const suma = conRegistros.reduce((t, m) => t.plus(m.totalPreliminar), new Decimal(0));
  return {
    disponible: true, promedio: suma.div(conRegistros.length).toFixed(2, Decimal.ROUND_HALF_UP),
    mesesIncluidos: conRegistros.length, mesesSinRegistros, rotulo,
  };
}

