import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useDatos } from '../../nucleo/datos/useDatos.js';
import { mensajeParaUsuario } from '../../nucleo/datos/errores.js';
import { formatearCantidad, formatearDinero, formatearFechaHora } from '../../compartido/utilidades/formato.js';
import { mesDeHoy, nombreDelMes } from '../../compartido/utilidades/periodo.js';
import Cargando from '../../compartido/componentes/Cargando.jsx';
import EstadoVacio from '../../compartido/componentes/EstadoVacio.jsx';
import SelectorDePeriodo from '../../compartido/componentes/SelectorDePeriodo.jsx';
import NavegacionReportes from './NavegacionReportes.jsx';
import EncabezadoDeImpresion from './EncabezadoDeImpresion.jsx';
import BotonImprimir from './BotonImprimir.jsx';
import ReglasDelReporte from './ReglasDelReporte.jsx';
import { enlaceA } from './formatoReportes.js';

const REGLAS = [
  'El mes se cuenta por el día en que se registró el consumo (hora de Costa Rica).',
  'Las cantidades descontadas están en la unidad base de cada producto; lo que se ingresó (por ejemplo, cajas) se muestra en la columna Cantidad.',
  'El costo es el que se registró manualmente en cada consumo: no se calcula de ningún promedio y va en una columna aparte.',
  'Un consumo sin costo se muestra como «Sin costo registrado»: no suma al total y no se estima. Ninguna cifra de este reporte es oficial.',
];

// «2 × Caja» o «6 kg»: lo que se ingresó, tal como se ingresó.
const cantidadIngresada = (c) => (c.presentacion ? `${formatearCantidad(c.cantidad)} × ${c.presentacion.nombre}` : formatearCantidad(c.cantidad, c.unidad?.abreviatura ?? ''));

// Reporte mensual de consumo (solo lectura, RF-034): productos consumidos, cantidades y unidades, y los costos registrados manualmente
// en una columna aparte. El mes se cuenta por el día de registro del consumo. El mes vive en la dirección (?mes=AAAA-MM).
export default function PaginaReporteConsumo() {
  const datos = useDatos();
  const [params, setParams] = useSearchParams();
  const mes = params.get('mes') || mesDeHoy();
  const [carga, setCarga] = useState({ cargando: true, error: '', errores: {}, reporte: null, generadoEn: null });
  const peticion = useRef(0);

  const elegirMes = useCallback((nuevo) => {
    setParams((actuales) => {
      const nuevos = new URLSearchParams(actuales);
      if (nuevo) nuevos.set('mes', nuevo); else nuevos.delete('mes');
      return nuevos;
    }, { replace: true });
  }, [setParams]);

  const cargar = useCallback(() => {
    const numero = ++peticion.current;
    setCarga((c) => ({ ...c, cargando: true, error: '', errores: {} }));
    datos.reportes.consumoMensual({ mes })
      .then((reporte) => { if (numero === peticion.current) setCarga({ cargando: false, error: '', errores: {}, reporte, generadoEn: new Date().toISOString() }); })
      .catch((e) => {
        if (numero !== peticion.current) return;
        if (e?.campos) setCarga({ cargando: false, error: '', errores: e.campos, reporte: null, generadoEn: null });
        else setCarga((c) => ({ ...c, cargando: false, error: mensajeParaUsuario(e) }));
      });
  }, [datos, mes]);

  useEffect(() => { cargar(); }, [cargar]);

  const { reporte, cargando, error, errores, generadoEn } = carga;
  const nombreMes = nombreDelMes(mes);
  const vacio = Boolean(reporte) && reporte.grupos.length === 0;

  function contenido() {
    if (!reporte && cargando) return <Cargando mensaje="Preparando el reporte…" />;
    if (!reporte && error) {
      return (
        <div role="alert" className="estado-vacio">
          <h3>No se pudo preparar el reporte</h3>
          <p>{error}</p>
          <button type="button" className="boton" onClick={cargar}>Reintentar</button>
        </div>
      );
    }
    if (!reporte) return null;
    if (vacio) {
      return (
        <EstadoVacio titulo={`No hay consumos en ${nombreMes}`} mensaje="No hay registros de consumo en este período: no se registraron consumos en este mes. Probá con otro mes.">
          <Link className="boton boton--secundario" to="/consumos/nuevo">Registrar un consumo</Link>
        </EstadoVacio>
      );
    }
    const alMes = (extra) => enlaceA('/consumos', { ...extra, desde: reporte.desde, hasta: reporte.hasta });
    return (
      <div className="tabla-contenedor" aria-busy={cargando}>
        <table className="tabla">
          <caption className="solo-lectores">Consumos de {nombreMes} por producto</caption>
          <thead>
            <tr>
              <th scope="col">Fecha y hora</th>
              <th scope="col">Consumo</th>
              <th scope="col" className="tabla__numero">Cantidad</th>
              <th scope="col" className="tabla__numero">Descontado</th>
              <th scope="col" className="tabla__numero">Costo registrado manualmente</th>
            </tr>
          </thead>
          {reporte.grupos.map((g) => {
            const nombre = g.producto.nombre;
            const base = g.unidadBase?.abreviatura ?? '';
            return (
              <tbody key={g.producto.id}>
                <tr className="fila-grupo">
                  <th scope="rowgroup" colSpan={5}>
                    <Link to={`/productos/${g.producto.id}`}>{nombre}</Link>
                    {!g.producto.activo && <span className="etiqueta etiqueta--inactivo">Inactivo</span>}
                  </th>
                </tr>
                {g.consumos.map((c) => (
                  <tr key={c.id}>
                    <td>{formatearFechaHora(c.fechaRegistro)}</td>
                    <td><Link to={`/consumos/${c.id}`} aria-label={`Ver el consumo de ${nombre} del ${formatearFechaHora(c.fechaRegistro)}`}>Ver consumo</Link></td>
                    <td className="tabla__numero">{cantidadIngresada(c)}</td>
                    <td className="tabla__numero">{formatearCantidad(c.cantidadBase, base)}</td>
                    <td className="tabla__numero">
                      {c.costoImporte === null ? <span className="texto-suave">Sin costo registrado</span> : formatearDinero(c.costoImporte)}
                    </td>
                  </tr>
                ))}
                <tr className="fila-subtotal">
                  <th scope="row" colSpan={3}>
                    Subtotal de {nombre}
                    {g.consumosSinCosto > 0 && <span className="texto-suave"> · {g.consumosSinCosto} sin costo registrado</span>}
                  </th>
                  <td className="tabla__numero">
                    <Link to={alMes({ productoId: g.producto.id })} aria-label={`Ver los consumos de ${nombre} de ${nombreMes}`}>{formatearCantidad(g.subtotalCantidadBase, base)}</Link>
                  </td>
                  <td className="tabla__numero">{formatearDinero(g.costosRegistrados)}</td>
                </tr>
              </tbody>
            );
          })}
          <tfoot>
            <tr>
              <th scope="row" colSpan={4}>
                Total de costos registrados
                {reporte.consumosSinCosto > 0 && <span className="texto-suave"> · {reporte.consumosSinCosto} de {reporte.cantidadConsumos} consumos sin costo registrado</span>}
              </th>
              <td className="tabla__numero">
                <Link to={alMes({})} aria-label={`Ver todos los consumos de ${nombreMes}`}>{formatearDinero(reporte.totalCostosRegistrados)}</Link>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    );
  }

  const resumen = reporte && !vacio
    ? `${reporte.cantidadConsumos} ${reporte.cantidadConsumos === 1 ? 'consumo' : 'consumos'} · ${reporte.grupos.length} ${reporte.grupos.length === 1 ? 'producto' : 'productos'} · ${nombreMes}`
    : '';

  return (
    <section>
      <NavegacionReportes />
      <EncabezadoDeImpresion titulo="Reporte de consumo" periodo={nombreMes} generadoEn={generadoEn} />
      <div className="encabezado-pagina no-imprimir">
        <h1>Reporte de consumo</h1>
        <BotonImprimir deshabilitado={!reporte || vacio} />
      </div>
      <p className="texto-suave no-imprimir">
        Los productos consumidos en el mes, con sus cantidades y unidades. Los costos de consumo registrados aparecen en una columna aparte y son costos registrados manualmente.
      </p>

      <div className="herramientas no-imprimir">
        <SelectorDePeriodo id="rep-consumo-periodo" valor={mes} error={errores.mes} onChange={elegirMes} />
      </div>

      <p className="texto-suave resumen-lista" role="status" aria-live="polite">{resumen}</p>
      {reporte && error && (
        <p className="error-formulario" role="alert">{error} <button type="button" className="boton boton--secundario" onClick={cargar}>Reintentar</button></p>
      )}

      {contenido()}

      {reporte && !vacio && (
        <p className="texto-suave nota-consolidado no-imprimir">Tocá un subtotal de cantidad o el total para ver los consumos que lo componen.</p>
      )}

      <ReglasDelReporte id="reglas-consumo" reglas={REGLAS} />
    </section>
  );
}
