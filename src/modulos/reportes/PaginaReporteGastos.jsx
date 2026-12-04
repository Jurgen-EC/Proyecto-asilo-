import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useDatos } from '../../nucleo/datos/useDatos.js';
import { mensajeParaUsuario } from '../../nucleo/datos/errores.js';
import { formatearDinero, formatearFechaDia } from '../../compartido/utilidades/formato.js';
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
  'El mes se cuenta por la fecha del gasto.',
  'Los gastos se agrupan por concepto (sin distinguir mayúsculas ni tildes) y cada gasto aparece una sola vez, con su concepto.',
  'Un gasto relacionado con una compra se marca como relacionado: es un importe aparte y no está incluido en el total de esa compra. No lo sumes otra vez al costo de la compra.',
  'Los importes son los registrados, con decimales exactos. Ninguna cifra de este reporte es oficial.',
];

// Reporte mensual de gastos (solo lectura, RF-033): los gastos del mes por concepto, con subtotales y total. El mes vive en la dirección (?mes=AAAA-MM).
export default function PaginaReporteGastos() {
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
    datos.reportes.gastosMensuales({ mes })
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
        <EstadoVacio titulo={`No hay gastos en ${nombreMes}`} mensaje="No hay registros de gastos en este período: no se registraron gastos con fecha de este mes. Probá con otro mes.">
          <Link className="boton boton--secundario" to="/gastos/nuevo">Registrar un gasto</Link>
        </EstadoVacio>
      );
    }
    return (
      <div className="tabla-contenedor" aria-busy={cargando}>
        <table className="tabla">
          <caption className="solo-lectores">Gastos de {nombreMes} por concepto</caption>
          <thead>
            <tr>
              <th scope="col">Fecha del gasto</th>
              <th scope="col">Producto</th>
              <th scope="col">Compra relacionada</th>
              <th scope="col">Nota</th>
              <th scope="col" className="tabla__numero">Importe</th>
            </tr>
          </thead>
          {reporte.grupos.map((g) => (
            <tbody key={g.concepto}>
              <tr className="fila-grupo">
                <th scope="rowgroup" colSpan={5}>{g.concepto}</th>
              </tr>
              {g.gastos.map((x) => (
                <tr key={x.id} className={x.relacionadoConCompra ? 'fila-relacionada' : undefined}>
                  <td>{formatearFechaDia(x.fechaGasto)}</td>
                  <td>{x.producto ? <Link to={`/productos/${x.producto.id}`}>{x.producto.nombre}</Link> : <span className="texto-suave">—</span>}</td>
                  <td>
                    {x.relacionadoConCompra ? (
                      <>
                        <Link to={`/compras/${x.compra.id}`}>Compra del {formatearFechaDia(x.compra.fechaCompra)}</Link>
                        <span className="etiqueta etiqueta--aviso">Relacionado con compra</span>
                      </>
                    ) : <span className="texto-suave">—</span>}
                  </td>
                  <td className="texto-suave">{x.nota ?? '—'}</td>
                  <td className="tabla__numero">{formatearDinero(x.importe)}</td>
                </tr>
              ))}
              <tr className="fila-subtotal">
                <th scope="row" colSpan={4}>
                  Subtotal de {g.concepto}
                  {g.relacionados.cantidad > 0 && (
                    <span className="texto-suave"> · incluye {g.relacionados.cantidad} relacionado{g.relacionados.cantidad === 1 ? '' : 's'} con compra ({formatearDinero(g.relacionados.total)})</span>
                  )}
                </th>
                <td className="tabla__numero">{formatearDinero(g.subtotal)}</td>
              </tr>
            </tbody>
          ))}
          <tfoot>
            <tr>
              <th scope="row" colSpan={4}>Total general</th>
              <td className="tabla__numero">
                <Link to={enlaceA('/gastos', { desde: reporte.desde, hasta: reporte.hasta })} aria-label={`Ver todos los gastos de ${nombreMes}`}>{formatearDinero(reporte.totalGeneral)}</Link>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    );
  }

  const resumen = reporte && !vacio
    ? `${reporte.cantidadGastos} ${reporte.cantidadGastos === 1 ? 'gasto' : 'gastos'} · ${reporte.grupos.length} ${reporte.grupos.length === 1 ? 'concepto' : 'conceptos'} · ${nombreMes}`
    : '';

  return (
    <section>
      <NavegacionReportes />
      <EncabezadoDeImpresion titulo="Reporte de gastos" periodo={nombreMes} generadoEn={generadoEn} />
      <div className="encabezado-pagina no-imprimir">
        <h1>Reporte de gastos</h1>
        <BotonImprimir deshabilitado={!reporte || vacio} />
      </div>
      <p className="texto-suave no-imprimir">
        Los gastos del mes (según la fecha del gasto), por concepto, con su subtotal y el total general. Los gastos relacionados con una compra se marcan para no sumarlos dos veces.
      </p>

      <div className="herramientas no-imprimir">
        <SelectorDePeriodo id="rep-gastos-periodo" valor={mes} error={errores.mes} onChange={elegirMes} />
      </div>

      <p className="texto-suave resumen-lista" role="status" aria-live="polite">{resumen}</p>
      {reporte && error && (
        <p className="error-formulario" role="alert">{error} <button type="button" className="boton boton--secundario" onClick={cargar}>Reintentar</button></p>
      )}

      {contenido()}

      {reporte && !vacio && reporte.relacionados.cantidad > 0 && (
        <p className="texto-suave nota-consolidado">
          De este total, {formatearDinero(reporte.relacionados.total)} ({reporte.relacionados.cantidad} {reporte.relacionados.cantidad === 1 ? 'gasto' : 'gastos'}) están relacionados con compras y llevan la marca «Relacionado con compra».
          Son importes aparte: no están incluidos en el total de ninguna compra.
        </p>
      )}
      {reporte && !vacio && (
        <p className="texto-suave nota-consolidado no-imprimir">Tocá el total general para ver los gastos que lo componen.</p>
      )}

      <ReglasDelReporte id="reglas-gastos" reglas={REGLAS} />
    </section>
  );
}
