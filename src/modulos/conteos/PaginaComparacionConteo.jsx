import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useDatos } from '../../nucleo/datos/useDatos.js';
import { CODIGOS, mensajeParaUsuario } from '../../nucleo/datos/errores.js';
import { formatearCantidad, formatearFechaHora } from '../../compartido/utilidades/formato.js';
import Cargando from '../../compartido/componentes/Cargando.jsx';
import EstadoVacio from '../../compartido/componentes/EstadoVacio.jsx';
import { ETIQUETAS_ESTADO_CONTEO, ETIQUETAS_ESTADO_LINEA, cantidadContada, diferenciaConSigno } from './textos.js';

// Comparación de un conteo con la existencia digital (solo lectura). La existencia digital es la que había AL MOMENTO DE CONTAR cada producto;
// si después hubo movimientos, se avisa. NO modifica el inventario: corregir una diferencia es un ajuste, que es otra operación.
export default function PaginaComparacionConteo() {
  const { id } = useParams();
  const datos = useDatos();
  const [carga, setCarga] = useState({ estado: 'cargando', codigo: '', mensaje: '', conteo: null });
  const [soloDiferencias, setSoloDiferencias] = useState(false);
  const peticion = useRef(0);

  const cargar = useCallback(() => {
    const numero = ++peticion.current;
    setCarga({ estado: 'cargando', codigo: '', mensaje: '', conteo: null });
    datos.conteos.obtenerConteo(id)
      .then((conteo) => { if (numero === peticion.current) setCarga({ estado: 'listo', codigo: '', mensaje: '', conteo }); })
      .catch((e) => { if (numero === peticion.current) setCarga({ estado: 'error', codigo: e?.codigo ?? '', mensaje: mensajeParaUsuario(e), conteo: null }); });
  }, [datos, id]);

  useEffect(() => { cargar(); return () => { peticion.current += 1; }; }, [cargar]);

  if (carga.estado === 'cargando') return <Cargando mensaje="Cargando la comparación…" />;
  if (carga.estado === 'error') {
    return (
      <EstadoVacio titulo={carga.codigo === CODIGOS.NO_ENCONTRADO ? 'No se encontró el conteo' : 'No se pudo cargar la comparación'} mensaje={carga.mensaje}>
        {carga.codigo !== CODIGOS.NO_ENCONTRADO && <button type="button" className="boton" onClick={cargar}>Reintentar</button>}
        <Link className="boton boton--secundario" to="/conteos">Volver a los conteos</Link>
      </EstadoVacio>
    );
  }

  const conteo = carga.conteo;
  const r = conteo.resumen;
  const enCurso = conteo.estado === 'en_curso';
  const lineas = soloDiferencias ? conteo.lineas.filter((l) => l.estado !== 'coincide') : conteo.lineas;

  return (
    <section>
      <div className="encabezado-pagina">
        <h1>Comparación del conteo</h1>
        <Link className="boton boton--secundario" to="/conteos">Volver a los conteos</Link>
      </div>
      <p>
        <span className={`etiqueta etiqueta--${conteo.estado}`}>{ETIQUETAS_ESTADO_CONTEO[conteo.estado]}</span>{' '}
        Iniciado el {formatearFechaHora(conteo.iniciadoEn)}{conteo.iniciadoPor?.nombre ? ` por ${conteo.iniciadoPor.nombre}` : ''}
        {conteo.finalizadoEn ? `. Finalizado el ${formatearFechaHora(conteo.finalizadoEn)}.` : '.'}
      </p>
      {conteo.nota && <p className="texto-suave">Nota: {conteo.nota}</p>}
      {enCurso && (
        <div className="aviso-incompleto" role="note">
          Este conteo sigue en curso: la comparación es provisional. <Link to={`/conteos/${conteo.id}`}>Seguir contando</Link>.
        </div>
      )}

      <ul className="resumen-conteo" aria-label="Resumen del conteo">
        <li><strong>{r.productosContados}</strong> {r.productosContados === 1 ? 'producto contado' : 'productos contados'}</li>
        <li><strong>{r.coinciden}</strong> {r.coinciden === 1 ? 'coincide' : 'coinciden'}</li>
        <li><strong>{r.faltantes}</strong> {r.faltantes === 1 ? 'faltante' : 'faltantes'}</li>
        <li><strong>{r.sobrantes}</strong> {r.sobrantes === 1 ? 'sobrante' : 'sobrantes'}</li>
      </ul>

      {conteo.lineas.length === 0 ? (
        <EstadoVacio titulo="Todavía no se contó ningún producto" mensaje="La comparación aparece cuando se registra lo contado de algún producto.">
          {enCurso && <Link className="boton" to={`/conteos/${conteo.id}`}>Seguir contando</Link>}
        </EstadoVacio>
      ) : (
        <>
          <div className="herramientas">
            <label className="casilla">
              <input type="checkbox" checked={soloDiferencias} onChange={(e) => setSoloDiferencias(e.target.checked)} /> Mostrar solo las diferencias
            </label>
          </div>
          {lineas.length === 0 ? (
            <EstadoVacio titulo="No hay diferencias" mensaje="Todo lo contado coincide con la existencia digital." />
          ) : (
            <div className="tabla-contenedor">
              <table className="tabla">
                <caption className="solo-lectores">Comparación del conteo con la existencia digital</caption>
                <thead>
                  <tr>
                    <th scope="col">Producto</th>
                    <th scope="col" className="tabla__numero">Existencia digital al contar</th>
                    <th scope="col" className="tabla__numero">Cantidad contada</th>
                    <th scope="col" className="tabla__numero">Diferencia</th>
                    <th scope="col">Estado</th>
                    <th scope="col">Revisado</th>
                  </tr>
                </thead>
                <tbody>
                  {lineas.map((l) => {
                    const ab = l.unidadBase?.abreviatura ?? '';
                    return (
                      <tr key={l.id}>
                        <td>
                          <Link to={`/productos/${l.producto.id}`}>{l.producto.nombre}</Link>
                          {l.cambioPosterior && (
                            <div className="texto-suave tabla__detalle">Cambió desde el conteo: ahora {formatearCantidad(l.existenciaActual, ab)}</div>
                          )}
                          <div className="tabla__detalle"><Link to={`/conteos?producto=${l.producto.id}`} aria-label={`Ver los conteos de ${l.producto.nombre}`}>Conteos de este producto</Link></div>
                        </td>
                        <td className="tabla__numero">{formatearCantidad(l.existenciaDigital, ab)}</td>
                        <td className="tabla__numero">{cantidadContada(l)}</td>
                        <td className="tabla__numero">{diferenciaConSigno(l.diferencia, ab)}</td>
                        <td><span className={`etiqueta etiqueta--${l.estado}`}>{ETIQUETAS_ESTADO_LINEA[l.estado]}</span></td>
                        <td className="texto-suave">{formatearFechaHora(l.contadoEn)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <p className="texto-suave nota-consolidado">
        Faltante: se contó menos de lo que dice el sistema. Sobrante: se contó más. Esta comparación <strong>no modifica el inventario</strong>;
        corregir una diferencia se hará con un ajuste, más adelante. La existencia digital es la que había al momento de contar cada producto.
      </p>
    </section>
  );
}
