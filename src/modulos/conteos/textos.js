import { formatearCantidad } from '../../compartido/utilidades/formato.js';

export const ETIQUETAS_ESTADO_CONTEO = { en_curso: 'En curso', finalizado: 'Finalizado' };
export const ETIQUETAS_ESTADO_LINEA = { coincide: 'Coincide', faltante: 'Faltante', sobrante: 'Sobrante' };

/** «3 kg» o «2 × Caja (24 u)»: lo contado tal como se contó y, si fue por presentación, su equivalente en la unidad base. */
export function cantidadContada(linea) {
  const base = linea.unidadBase?.abreviatura ?? '';
  if (linea.presentacion) return `${formatearCantidad(linea.cantidadFisica)} × ${linea.presentacion.nombre} (${formatearCantidad(linea.cantidadFisicaBase, base)})`;
  const contado = formatearCantidad(linea.cantidadFisica, linea.unidad?.abreviatura ?? '');
  // Si se contó en otra unidad (por ejemplo gramos de algo que se controla en kilos), también se muestra en la unidad base.
  return linea.unidad && linea.unidadBase && linea.unidad.id !== linea.unidadBase.id ? `${contado} (${formatearCantidad(linea.cantidadFisicaBase, base)})` : contado;
}

/** «+2 kg», «−3 kg» o «0 kg»: el signo deja claro si sobra o falta. */
export function diferenciaConSigno(diferencia, abreviatura) {
  if (String(diferencia).startsWith('-')) return `−${formatearCantidad(String(diferencia).slice(1), abreviatura)}`;
  return Number(diferencia) === 0 ? formatearCantidad(diferencia, abreviatura) : `+${formatearCantidad(diferencia, abreviatura)}`;
}
