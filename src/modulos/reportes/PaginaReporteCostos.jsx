import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useDatos } from '../../nucleo/datos/useDatos.js';
import { mensajeParaUsuario } from '../../nucleo/datos/errores.js';
import { calcularPromedioMensualPreliminar, ROTULO_PRELIMINAR } from '../../nucleo/costos/index.js';
import { formatearDinero } from '../../compartido/utilidades/formato.js';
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
  'Compras, gastos y costos de consumo son componentes separados: no son intercambiables y cada uno muestra el detalle de su origen.',
  'Compras: costo total de las líneas de compra del mes (por la fecha de la compra). Gastos: por la fecha del gasto. Costos de consumo: solo los registrados manualmente en los consumos (por el día de registro, hora de Costa Rica).',
  'Un gasto relacionado con una compra está dentro del componente Gastos (marcado como relacionado) y no cambia el componente Compras: no lo sumes otra vez.',
  'Un consumo sin costo registrado es un dato faltante: no suma y no se estima.',
  'El total mensual es preliminar: el hogar todavía no definió qué categorías lo forman ni cómo se valora el consumo, y compras y costos de consumo pueden contar dos veces el mismo dinero (lo comprado y lo consumido).',
  'El promedio mensual es solo una vista preliminar en pantalla: no es una cifra oficial y no aparece en la vista imprimible. Los meses sin registros se muestran como tales; su tratamiento en el promedio está pendiente.',
];

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// Reporte mensual de costos (solo lectura, RF-036): TRES COMPONENTES SEPARADOS (compras, gastos y costos de consumo) con el detalle de su origen.
// «Total mensual (preliminar)» y el promedio mensual son vistas de pantalla con aviso: NINGUNA cifra económica de este reporte es oficial, y
// el total preliminar y el promedio NO aparecen en la impresión. El mes vive en la dirección (?mes=AAAA-MM).
export default function PaginaReporteCostos() {
  const datos = useDatos();
  const [params, setParams] = useSearchParams();
  const mes = params.get('mes') || mesDeHoy();
  const anio = mes.slice(0, 4);
  const [carga, setCarga] = useState({ cargando: true, error: '', errores: {}, reporte: null, generadoEn: null });
  const [anual, setAnual] = useState({ cargando: true, error: '', datos: null });
  const peticion = useRef(0);
  const peticionAnual = useRef(0);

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
    datos.reportes.costosMensuales({ mes })
      .then((reporte) => { if (numero === peticion.current) setCarga({ cargando: false, error: '', errores: {}, reporte, generadoEn: new Date().toISOString() }); })
      .catch((e) => {
        if (numero !== peticion.current) return;
        if (e?.campos) setCarga({ cargando: false, error: '', errores: e.campos, reporte: null, generadoEn: null });
        else setCarga((c) => ({ ...c, cargando: false, error: mensajeParaUsuario(e) }));
      });
  }, [datos, mes]);

  const cargarAnual = useCallback(() => {
    const numero = ++peticionAnual.current;
    setAnual((a) => ({ ...a, cargando: true, error: '' }));
    datos.reportes.costosDelAnio({ anio })
      .then((r) => { if (numero === peticionAnual.current) setAnual({ cargando: false, error: '', datos: r }); })
      .catch((e) => { if (numero === peticionAnual.current) setAnual({ cargando: false, error: e?.campos ? '' : mensajeParaUsuario(e), datos: null }); });
  }, [datos, anio]);

  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => { cargarAnual(); }, [cargarAnual]);

  const { reporte, cargando, error, errores, generadoEn } = carga;
  const nombreMes = nombreDelMes(mes);
  const vacio = Boolean(reporte) && reporte.sinRegistros;

  function seccionDelMes() {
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
        <EstadoVacio titulo={`No hay registros en ${nombreMes}`} mensaje="No hay registros de compras, gastos ni consumos en este período. Probá con otro mes.">
          <Link className="boton boton--secundario" to="/compras/nueva">Registrar una compra</Link>
        </EstadoVacio>
      );
    }
    const { compras, gastos, consumo } = reporte.componentes;
    const alMes = (ruta) => enlaceA(ruta, { desde: reporte.desde, hasta: reporte.hasta });
    const delMes = (ruta) => `${ruta}?mes=${mes}`;
    return (
      <div className="tabla-contenedor" aria-busy={cargando}>
        <table className="tabla">
          <caption className="solo-lectores">Componentes del costo de {nombreMes}</caption>
          <thead>
            <tr>
              <th scope="col">Componente</th>
              <th scope="col">Registros</th>
              <th scope="col" className="tabla__numero">Importe</th>
              <th scope="col">Detalle de origen</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Compras</th>
              <td>{plural(compras.cantidadCompras, 'compra', 'compras')} · {plural(compras.cantidadLineas, 'línea', 'líneas')}</td>
              <td className="tabla__numero">{formatearDinero(compras.total)}</td>
              <td>
                <Link to={delMes('/reportes/compras')}>Reporte de compras</Link>{' · '}
                <Link to={alMes('/compras')} aria-label={`Ver las compras de ${nombreMes}`}>Compras del mes</Link>
              </td>
            </tr>
            <tr>
              <th scope="row">Gastos</th>
              <td>
                {plural(gastos.cantidadGastos, 'gasto', 'gastos')}
                {gastos.relacionados.cantidad > 0 && (
                  <>
                    {' · '}{plural(gastos.relacionados.cantidad, 'relacionado', 'relacionados')} con compra ({formatearDinero(gastos.relacionados.total)})
                    <span className="etiqueta etiqueta--aviso">Relacionado con compra</span>
                  </>
                )}
              </td>
              <td className="tabla__numero">{formatearDinero(gastos.total)}</td>
              <td>
                <Link to={delMes('/reportes/gastos')}>Reporte de gastos</Link>{' · '}
                <Link to={alMes('/gastos')} aria-label={`Ver los gastos de ${nombreMes}`}>Gastos del mes</Link>
              </td>
            </tr>
            <tr>
              <th scope="row">Costos de consumo</th>
              <td>
                {plural(consumo.cantidadConsumos, 'consumo', 'consumos')}
                {' · '}{consumo.cantidadConsumos - consumo.consumosSinCosto} con costo registrado manualmente
                {consumo.consumosSinCosto > 0 && <> · {consumo.consumosSinCosto} sin costo registrado</>}
              </td>
              <td className="tabla__numero">{formatearDinero(consumo.total)}</td>
              <td>
                <Link to={delMes('/reportes/consumo')}>Reporte de consumo</Link>{' · '}
                <Link to={alMes('/consumos')} aria-label={`Ver los consumos de ${nombreMes}`}>Consumos del mes</Link>
              </td>
            </tr>
          </tbody>
          <tfoot>
            <tr className="no-imprimir fila-preliminar">
              <th scope="row">Total mensual (preliminar)</th>
              <td><span className="etiqueta etiqueta--aviso">Preliminar</span></td>
              <td className="tabla__numero">{formatearDinero(reporte.totalPreliminar)}</td>
              <td className="texto-suave">Suma de los tres componentes</td>
            </tr>
          </tfoot>
        </table>
      </div>
    );
  }

  function seccionAnual() {
    if (anual.cargando && !anual.datos) return <Cargando mensaje="Cargando los meses del año…" />;
    if (anual.error && !anual.datos) {
      return (
        <div role="alert" className="estado-vacio">
          <h3>No se pudieron cargar los meses del año</h3>
          <p>{anual.error}</p>
          <button type="button" className="boton" onClick={cargarAnual}>Reintentar</button>
        </div>
      );
    }
    if (!anual.datos) return null;
    const { meses } = anual.datos;
    if (meses.length === 0) {
      return <p className="texto-suave">El año {anio} todavía no empezó: no hay meses para mostrar.</p>;
    }
    const promedio = calcularPromedioMensualPreliminar(meses);
    return (
      <>
        <div className="tabla-contenedor">
          <table className="tabla">
            <caption className="solo-lectores">Costos mensuales de {anio}</caption>
            <thead>
              <tr>
                <th scope="col">Mes</th>
                <th scope="col" className="tabla__numero">Compras</th>
                <th scope="col" className="tabla__numero">Gastos</th>
                <th scope="col" className="tabla__numero">Costos de consumo</th>
                <th scope="col" className="tabla__numero">Total mensual (preliminar)</th>
              </tr>
            </thead>
            <tbody>
              {meses.map((m) => (
                <tr key={m.mes} aria-current={m.mes === mes ? 'true' : undefined}>
                  <th scope="row"><Link to={`/reportes/costos?mes=${m.mes}`}>{nombreDelMes(m.mes)}</Link></th>
                  {m.sinRegistros ? (
                    <td colSpan={4} className="texto-suave">Sin registros</td>
                  ) : (
                    <>
                      <td className="tabla__numero">{formatearDinero(m.compras)}</td>
                      <td className="tabla__numero">{formatearDinero(m.gastos)}</td>
                      <td className="tabla__numero">{formatearDinero(m.consumo)}</td>
                      <td className="tabla__numero">{formatearDinero(m.totalPreliminar)}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="promedio-preliminar" role="note" aria-labelledby="promedio-preliminar-titulo">
          <h3 id="promedio-preliminar-titulo">Promedio de los costos totales mensuales <span className="etiqueta etiqueta--aviso">Preliminar</span></h3>
          {promedio.disponible ? (
            <>
              <p className="promedio-preliminar__cifra">{formatearDinero(promedio.promedio)}</p>
              <p>
                {promedio.rotulo}. Promedio simple de {plural(promedio.mesesIncluidos, 'mes', 'meses')} con registros de {anio}
                {promedio.mesesSinRegistros > 0 && <>; no incluye {plural(promedio.mesesSinRegistros, 'mes sin registros', 'meses sin registros')} (su tratamiento está pendiente)</>}.
                {' '}No es una cifra oficial y no aparece en la vista imprimible.
              </p>
            </>
          ) : (
            <p>
              {promedio.rotulo}. Todavía no hay meses con registros en {anio} para calcular un promedio preliminar. No es una cifra oficial.
            </p>
          )}
        </div>
      </>
    );
  }

  const resumen = reporte && !vacio ? `Componentes del costo de ${nombreMes}` : '';

  return (
    <section>
      <NavegacionReportes />
      <EncabezadoDeImpresion titulo="Reporte de costos" periodo={nombreMes} generadoEn={generadoEn} />
      <div className="encabezado-pagina no-imprimir">
        <h1>Reporte de costos</h1>
        <BotonImprimir deshabilitado={!reporte || vacio} />
      </div>
      <p className="texto-suave no-imprimir">
        Los costos del mes con tres componentes separados (compras, gastos y costos de consumo), cada uno con el detalle de su origen.
        Ninguna cifra de este reporte es oficial.
      </p>

      <div className="herramientas no-imprimir">
        <SelectorDePeriodo id="rep-costos-periodo" valor={mes} error={errores.mes} onChange={elegirMes} />
      </div>

      <p className="texto-suave resumen-lista" role="status" aria-live="polite">{resumen}</p>
      {reporte && error && (
        <p className="error-formulario" role="alert">{error} <button type="button" className="boton boton--secundario" onClick={cargar}>Reintentar</button></p>
      )}

      {seccionDelMes()}

      {reporte && !vacio && (
        <>
          <p className="aviso-lista no-imprimir" role="note">
            <strong>Componentes por confirmar.</strong> El total mensual es solo una suma preliminar: el hogar todavía no definió qué categorías lo forman ni cómo se valora el consumo,
            y compras y costos de consumo pueden contar dos veces el mismo dinero. No lo uses como cifra oficial.
          </p>
          <p className="nota-impresion">
            Los componentes del costo total mensual están por confirmar. Este reporte no incluye totales ni promedios oficiales: cada importe es el registrado en su componente.
          </p>
        </>
      )}

      <section className="no-imprimir" aria-labelledby="meses-del-anio-titulo">
        <h2 id="meses-del-anio-titulo">Meses de {anio}</h2>
        <p className="texto-suave">{ROTULO_PRELIMINAR}. Los meses sin registros se muestran como tales.</p>
        {seccionAnual()}
      </section>

      <ReglasDelReporte id="reglas-costos" reglas={REGLAS} />
    </section>
  );
}
