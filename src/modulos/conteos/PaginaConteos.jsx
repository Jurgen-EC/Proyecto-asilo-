import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useDatos } from '../../nucleo/datos/useDatos.js';
import { mensajeParaUsuario } from '../../nucleo/datos/errores.js';
import { ESTADOS_CONTEO } from '../../nucleo/datos/conteos.js';
import { formatearFechaHora } from '../../compartido/utilidades/formato.js';
import Cargando from '../../compartido/componentes/Cargando.jsx';
import EstadoVacio from '../../compartido/componentes/EstadoVacio.jsx';
import SelectorDeProducto from '../../compartido/componentes/SelectorDeProducto.jsx';
import { ETIQUETAS_ESTADO_CONTEO } from './textos.js';

// Historial de conteos físicos. Cada conteo en curso se abre para seguir contando; cada conteo finalizado, en su comparación.
// El estado de los filtros vive en la dirección (?estado=&desde=&hasta=&producto=&pagina=).
export default function PaginaConteos() {
  const datos = useDatos();
  const [params, setParams] = useSearchParams();
  const estado = params.get('estado') ?? '';
  const desde = params.get('desde') ?? '';
  const hasta = params.get('hasta') ?? '';
  const productoId = params.get('producto') ?? '';
  const pagina = Math.max(1, parseInt(params.get('pagina') ?? '1', 10) || 1);

  const [producto, setProducto] = useState(null);
  const [carga, setCarga] = useState({ cargando: true, error: '', errores: {}, resultado: null });
  const peticion = useRef(0);

  const cambiarParametros = useCallback((cambios) => {
    setParams((actuales) => {
      const nuevos = new URLSearchParams(actuales);
      for (const [clave, valor] of Object.entries(cambios)) {
        if (valor === null || valor === '' || (clave === 'pagina' && valor === 1)) nuevos.delete(clave); else nuevos.set(clave, String(valor));
      }
      return nuevos;
    }, { replace: true });
  }, [setParams]);

  useEffect(() => {
    if (!productoId) { setProducto(null); return undefined; }
    if (producto?.id === productoId) return undefined;
    let activo = true;
    datos.productos.obtenerProducto(productoId).then((p) => { if (activo) setProducto(p); }).catch(() => { if (activo) setProducto(null); });
    return () => { activo = false; };
  }, [datos, productoId]); // eslint-disable-line react-hooks/exhaustive-deps

  const cargar = useCallback(() => {
    const numero = ++peticion.current;
    setCarga((c) => ({ ...c, cargando: true, error: '', errores: {} }));
    datos.conteos.listarConteos({ estado, desde, hasta, productoId, pagina })
      .then((resultado) => { if (numero === peticion.current) setCarga({ cargando: false, error: '', errores: {}, resultado }); })
      .catch((e) => {
        if (numero !== peticion.current) return;
        if (e?.campos) setCarga({ cargando: false, error: '', errores: e.campos, resultado: null });
        else setCarga((c) => ({ ...c, cargando: false, error: mensajeParaUsuario(e) }));
      });
  }, [datos, estado, desde, hasta, productoId, pagina]);

  useEffect(() => { cargar(); }, [cargar]);

  const { resultado, cargando, error, errores } = carga;
  const hayFiltros = Boolean(estado || desde || hasta || productoId);
  const limpiarFiltros = () => { setProducto(null); cambiarParametros({ estado: '', desde: '', hasta: '', producto: '', pagina: 1 }); };

  function contenido() {
    if (!resultado && cargando) return <Cargando mensaje="Cargando conteos…" />;
    if (!resultado && error) {
      return (
        <div role="alert" className="estado-vacio">
          <h3>No se pudo cargar el historial de conteos</h3>
          <p>{error}</p>
          <button type="button" className="boton" onClick={cargar}>Reintentar</button>
        </div>
      );
    }
    if (!resultado) return null;
    if (resultado.total === 0) {
      return hayFiltros ? (
        <EstadoVacio titulo="Sin resultados" mensaje="No hay conteos que coincidan con los filtros elegidos.">
          <button type="button" className="boton boton--secundario" onClick={limpiarFiltros}>Limpiar filtros</button>
        </EstadoVacio>
      ) : (
        <EstadoVacio titulo="Todavía no hay conteos" mensaje="Un conteo sirve para comparar lo que hay en la bodega con lo que dice el sistema.">
          <Link className="boton" to="/conteos/nuevo">Empezar un conteo</Link>
        </EstadoVacio>
      );
    }
    return (
      <div className="tabla-contenedor" aria-busy={cargando}>
        <table className="tabla">
          <caption className="solo-lectores">Historial de conteos físicos</caption>
          <thead>
            <tr>
              <th scope="col">Iniciado</th>
              <th scope="col">Estado</th>
              <th scope="col">Nota</th>
              <th scope="col" className="tabla__numero">Productos contados</th>
              <th scope="col">Resultado</th>
              <th scope="col">Iniciado por</th>
            </tr>
          </thead>
          <tbody>
            {resultado.items.map((c) => {
              const destino = c.estado === 'finalizado' ? `/conteos/${c.id}/comparacion` : `/conteos/${c.id}`;
              const r = c.resumen;
              return (
                <tr key={c.id}>
                  <td><Link to={destino}>{formatearFechaHora(c.iniciadoEn)}</Link></td>
                  <td><span className={`etiqueta etiqueta--${c.estado}`}>{ETIQUETAS_ESTADO_CONTEO[c.estado]}</span></td>
                  <td>{c.nota ?? <span className="texto-suave">—</span>}</td>
                  <td className="tabla__numero">{c.cantidadLineas}</td>
                  <td>
                    {c.cantidadLineas === 0
                      ? <span className="texto-suave">Sin productos contados</span>
                      : `Coinciden ${r.coinciden} · Faltantes ${r.faltantes} · Sobrantes ${r.sobrantes}`}
                  </td>
                  <td className="texto-suave">{c.iniciadoPor?.nombre ?? '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  const primero = resultado && resultado.total > 0 ? (resultado.pagina - 1) * resultado.tamanoPagina + 1 : 0;
  const ultimo = resultado ? Math.min(resultado.total, resultado.pagina * resultado.tamanoPagina) : 0;

  return (
    <section>
      <div className="encabezado-pagina">
        <h1>Conteos físicos</h1>
        <Link className="boton" to="/conteos/nuevo">Nuevo conteo</Link>
      </div>
      <p className="texto-suave">
        Cada conteo compara lo que se contó en la bodega con lo que dice el sistema. <strong>Contar no modifica el inventario</strong>: solo muestra las diferencias.
      </p>

      <div className="herramientas">
        <div className="campo">
          <label htmlFor="conteos-estado">Estado</label>
          <select id="conteos-estado" value={estado} onChange={(e) => cambiarParametros({ estado: e.target.value, pagina: 1 })} aria-invalid={errores.estado ? 'true' : undefined}>
            <option value="">Todos</option>
            {ESTADOS_CONTEO.map((e) => <option key={e} value={e}>{ETIQUETAS_ESTADO_CONTEO[e]}</option>)}
          </select>
          {errores.estado && <p className="campo__error" role="alert">{errores.estado}</p>}
        </div>
        <div className="campo">
          <label htmlFor="conteos-desde">Desde</label>
          <input id="conteos-desde" type="date" value={desde} max={hasta || undefined} onChange={(e) => cambiarParametros({ desde: e.target.value, pagina: 1 })} aria-invalid={errores.desde ? 'true' : undefined} />
          {errores.desde && <p className="campo__error" role="alert">{errores.desde}</p>}
        </div>
        <div className="campo">
          <label htmlFor="conteos-hasta">Hasta</label>
          <input id="conteos-hasta" type="date" value={hasta} min={desde || undefined} onChange={(e) => cambiarParametros({ hasta: e.target.value, pagina: 1 })} aria-invalid={errores.hasta ? 'true' : undefined} />
          {errores.hasta && <p className="campo__error" role="alert">{errores.hasta}</p>}
        </div>
        <SelectorDeProducto
          etiqueta="Producto" valor={producto} incluirInactivos id="conteos-producto"
          onChange={(p) => { setProducto(p); cambiarParametros({ producto: p?.id ?? '', pagina: 1 }); }}
        />
        {hayFiltros && <button type="button" className="boton boton--secundario" onClick={limpiarFiltros}>Limpiar filtros</button>}
      </div>

      <p className="texto-suave resumen-lista" role="status" aria-live="polite">
        {resultado && resultado.total > 0 && `Mostrando ${primero}–${ultimo} de ${resultado.total} ${resultado.total === 1 ? 'conteo' : 'conteos'}`}
      </p>
      {resultado && error && (
        <p className="error-formulario" role="alert">{error} <button type="button" className="boton boton--secundario" onClick={cargar}>Reintentar</button></p>
      )}

      {contenido()}

      {resultado && resultado.totalPaginas > 1 && (
        <nav className="paginacion" aria-label="Paginación">
          <button type="button" className="boton boton--secundario" disabled={resultado.pagina <= 1} onClick={() => cambiarParametros({ pagina: resultado.pagina - 1 })}>Anterior</button>
          <span>Página {resultado.pagina} de {resultado.totalPaginas}</span>
          <button type="button" className="boton boton--secundario" disabled={resultado.pagina >= resultado.totalPaginas} onClick={() => cambiarParametros({ pagina: resultado.pagina + 1 })}>Siguiente</button>
        </nav>
      )}
    </section>
  );
}
