import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useDatos } from '../../nucleo/datos/useDatos.js';
import { CODIGOS, mensajeParaUsuario } from '../../nucleo/datos/errores.js';
import { formatearFechaHora } from '../../compartido/utilidades/formato.js';
import { useNotificaciones } from '../../compartido/componentes/Notificaciones.jsx';
import Cargando from '../../compartido/componentes/Cargando.jsx';
import EstadoVacio from '../../compartido/componentes/EstadoVacio.jsx';
import DialogoConfirmacion from '../../compartido/componentes/DialogoConfirmacion.jsx';
import SelectorDeProducto from '../../compartido/componentes/SelectorDeProducto.jsx';
import { ETIQUETAS_ESTADO_CONTEO, cantidadContada } from './textos.js';

// Registrar lo contado de un conteo EN CURSO. Se puede guardar el avance y volver; contar un producto otra vez reemplaza lo anterior.
// Por diseño, aquí NO se muestra lo que dice el sistema: así el conteo no se influye (la comparación se ve aparte).
// CONTAR NO MODIFICA EL INVENTARIO. Todas las reglas viven en la capa de datos; aquí solo se capturan datos y se muestran sus mensajes.
export default function PaginaConteo() {
  const { id } = useParams();
  const datos = useDatos();
  const navegar = useNavigate();
  const notificaciones = useNotificaciones();
  const [carga, setCarga] = useState({ estado: 'cargando', codigo: '', mensaje: '', conteo: null });
  const peticion = useRef(0);
  const entradaCantidad = useRef(null);

  const [producto, setProducto] = useState(null);
  const [medida, setMedida] = useState('');
  const [cantidad, setCantidad] = useState('');
  const [unidades, setUnidades] = useState([]);
  const [presentaciones, setPresentaciones] = useState([]);
  const [errores, setErrores] = useState({});
  const [guardando, setGuardando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [finalizando, setFinalizando] = useState(false);

  const cargar = useCallback(() => {
    const numero = ++peticion.current;
    return datos.conteos.obtenerConteo(id)
      .then((conteo) => { if (numero === peticion.current) setCarga({ estado: 'listo', codigo: '', mensaje: '', conteo }); })
      .catch((e) => { if (numero === peticion.current) setCarga({ estado: 'error', codigo: e?.codigo ?? '', mensaje: mensajeParaUsuario(e), conteo: null }); });
  }, [datos, id]);

  useEffect(() => { setCarga({ estado: 'cargando', codigo: '', mensaje: '', conteo: null }); cargar(); return () => { peticion.current += 1; }; }, [cargar]);
  useEffect(() => {
    let activo = true;
    datos.unidades.listarUnidades({ estado: 'todas' }).then((l) => { if (activo) setUnidades(l); }).catch(() => { if (activo) setUnidades([]); });
    return () => { activo = false; };
  }, [datos]);

  function cargarPresentaciones(p) {
    return datos.presentaciones.listarPresentaciones(p.id, { estado: 'activas' }).then(setPresentaciones).catch(() => setPresentaciones([]));
  }
  function elegirProducto(p) {
    setErrores({});
    setProducto(p);
    setPresentaciones([]);
    if (!p) { setMedida(''); return; }
    setMedida(`u:${p.unidadBaseId}`); // por defecto, la unidad base del producto
    cargarPresentaciones(p);
  }
  function limpiarFormulario() { setProducto(null); setMedida(''); setCantidad(''); setPresentaciones([]); setErrores({}); }

  async function guardar(e) {
    e.preventDefault();
    if (guardando) return;
    setErrores({});
    setGuardando(true);
    try {
      const linea = await datos.conteos.registrarCantidadFisica({
        conteoId: id, productoId: producto?.id, cantidad,
        ...(medida.startsWith('p:') ? { presentacionId: medida.slice(2) } : { unidadId: medida.slice(2) || undefined }),
      });
      notificaciones.exito(`Se guardó lo contado de «${linea.producto.nombre}»: ${cantidadContada(linea)}.`);
      limpiarFormulario();
      await cargar();
    } catch (err) {
      if (err?.codigo === CODIGOS.CONTEO_FINALIZADO) { notificaciones.error(mensajeParaUsuario(err)); await cargar(); }
      else if (err?.campos) setErrores(err.campos);
      else notificaciones.error(mensajeParaUsuario(err));
    } finally {
      setGuardando(false);
    }
  }

  // Para corregir: se vuelve a cargar el producto en el formulario con lo que se había contado.
  async function corregir(linea) {
    try {
      const p = await datos.productos.obtenerProducto(linea.producto.id);
      setErrores({});
      setProducto(p);
      await cargarPresentaciones(p);
      setMedida(linea.presentacion ? `p:${linea.presentacion.id}` : `u:${linea.unidad.id}`);
      setCantidad(String(linea.cantidadFisica).replace('.', ','));
      entradaCantidad.current?.focus();
    } catch (err) {
      notificaciones.error(mensajeParaUsuario(err));
    }
  }

  async function quitar(linea) {
    try {
      await datos.conteos.quitarCantidadFisica({ conteoId: id, productoId: linea.producto.id });
      notificaciones.exito(`Se quitó lo contado de «${linea.producto.nombre}».`);
      await cargar();
    } catch (err) {
      notificaciones.error(mensajeParaUsuario(err));
      await cargar();
    }
  }

  async function finalizar() {
    setFinalizando(true);
    try {
      await datos.conteos.finalizarConteo(id);
      notificaciones.exito('Conteo finalizado. Esta es la comparación con el inventario.');
      navegar(`/conteos/${id}/comparacion`);
    } catch (err) {
      setConfirmando(false);
      notificaciones.error(err?.campos?.conteo ?? mensajeParaUsuario(err));
      await cargar();
      setFinalizando(false);
    }
  }

  if (carga.estado === 'cargando') return <Cargando mensaje="Cargando el conteo…" />;
  if (carga.estado === 'error') {
    return (
      <EstadoVacio titulo={carga.codigo === CODIGOS.NO_ENCONTRADO ? 'No se encontró el conteo' : 'No se pudo cargar el conteo'} mensaje={carga.mensaje}>
        {carga.codigo !== CODIGOS.NO_ENCONTRADO && <button type="button" className="boton" onClick={cargar}>Reintentar</button>}
        <Link className="boton boton--secundario" to="/conteos">Volver a los conteos</Link>
      </EstadoVacio>
    );
  }

  const conteo = carga.conteo;
  const enCurso = conteo.estado === 'en_curso';
  const presentacion = medida.startsWith('p:') ? presentaciones.find((p) => p.id === medida.slice(2)) : null;
  const unidadBase = producto ? unidades.find((u) => u.id === producto.unidadBaseId) : null;

  return (
    <section>
      <div className="encabezado-pagina">
        <h1>Conteo físico</h1>
        <Link className="boton boton--secundario" to="/conteos">Volver a los conteos</Link>
      </div>
      <p>
        <span className={`etiqueta etiqueta--${conteo.estado}`}>{ETIQUETAS_ESTADO_CONTEO[conteo.estado]}</span>{' '}
        Iniciado el {formatearFechaHora(conteo.iniciadoEn)}{conteo.iniciadoPor?.nombre ? ` por ${conteo.iniciadoPor.nombre}` : ''}.
      </p>
      {conteo.nota && <p className="texto-suave">Nota: {conteo.nota}</p>}

      {!enCurso ? (
        <div className="aviso-incompleto" role="note">
          Este conteo ya está finalizado y no se puede modificar. <Link to={`/conteos/${conteo.id}/comparacion`}>Ver la comparación</Link>.
        </div>
      ) : (
        <>
          <p className="texto-suave">
            Contá cada producto y registrá la cantidad. Podés guardar el avance y volver, y contar solo algunos productos. Si contás un producto otra vez, se reemplaza lo anterior.
            Acá no se muestra lo que dice el sistema, para que el conteo no se influya. <strong>Contar no modifica el inventario.</strong>
          </p>
          <form className="formulario-modulo" onSubmit={guardar} noValidate aria-label="Registrar lo contado">
            <SelectorDeProducto etiqueta="Producto" valor={producto} onChange={elegirProducto} error={errores.productoId} id="conteo-producto" deshabilitado={guardando} />
            <div className="campo">
              <label htmlFor="conteo-cantidad">Cantidad contada</label>
              <input
                id="conteo-cantidad" ref={entradaCantidad} type="text" inputMode="decimal" autoComplete="off" value={cantidad} disabled={guardando}
                onChange={(e) => { setErrores({}); setCantidad(e.target.value); }} aria-invalid={errores.cantidad ? 'true' : undefined}
                aria-describedby={errores.cantidad ? 'conteo-cantidad-error' : 'conteo-cantidad-ayuda'}
              />
              <p id="conteo-cantidad-ayuda" className="texto-suave campo__ayuda">Si no queda nada, escribí 0.</p>
              {errores.cantidad && <p id="conteo-cantidad-error" className="campo__error" role="alert">{errores.cantidad}</p>}
            </div>
            <div className="campo">
              <label htmlFor="conteo-medida">Se contó en</label>
              <select
                id="conteo-medida" value={medida} disabled={!producto || guardando} onChange={(e) => { setErrores({}); setMedida(e.target.value); }}
                aria-invalid={errores.unidadId ? 'true' : undefined}
              >
                {!producto && <option value="">Elegí primero el producto</option>}
                {producto && <option value={`u:${producto.unidadBaseId}`}>{unidadBase ? `${unidadBase.nombre} (${unidadBase.abreviatura})` : 'Unidad base'}</option>}
                {presentaciones.map((p) => <option key={p.id} value={`p:${p.id}`}>{p.nombre} ({p.cantidadContenida} {unidades.find((u) => u.id === p.unidadId)?.abreviatura ?? ''})</option>)}
              </select>
              {presentacion && <p className="texto-suave campo__ayuda">Una {presentacion.nombre} trae {presentacion.cantidadContenida} {unidades.find((u) => u.id === presentacion.unidadId)?.abreviatura ?? ''}.</p>}
              {errores.unidadId && <p className="campo__error" role="alert">{errores.unidadId}</p>}
            </div>
            <div className="acciones-formulario">
              <button type="submit" className="boton" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar lo contado'}</button>
              {(producto || cantidad) && <button type="button" className="boton boton--secundario" onClick={limpiarFormulario} disabled={guardando}>Limpiar</button>}
            </div>
          </form>
        </>
      )}

      <h2>Productos contados</h2>
      {conteo.lineas.length === 0 ? (
        <EstadoVacio titulo="Todavía no se contó ningún producto" mensaje={enCurso ? 'Elegí un producto, escribí la cantidad y guardala.' : ''} />
      ) : (
        <div className="tabla-contenedor">
          <table className="tabla">
            <caption className="solo-lectores">Productos contados en este conteo</caption>
            <thead>
              <tr>
                <th scope="col">Producto</th>
                <th scope="col" className="tabla__numero">Contado</th>
                <th scope="col">Hora</th>
                {enCurso && <th scope="col"><span className="solo-lectores">Acciones</span></th>}
              </tr>
            </thead>
            <tbody>
              {conteo.lineas.map((l) => (
                <tr key={l.id}>
                  <td>{l.producto.nombre}</td>
                  <td className="tabla__numero">{cantidadContada(l)}</td>
                  <td className="texto-suave">{formatearFechaHora(l.contadoEn)}</td>
                  {enCurso && (
                    <td className="tabla__acciones">
                      <button type="button" className="boton boton--secundario boton--chico" onClick={() => corregir(l)} aria-label={`Corregir lo contado de ${l.producto.nombre}`}>Corregir</button>
                      <button type="button" className="boton boton--secundario boton--chico" onClick={() => quitar(l)} aria-label={`Quitar lo contado de ${l.producto.nombre}`}>Quitar</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="texto-suave resumen-lista" role="status" aria-live="polite">
        {conteo.cantidadLineas > 0 && `${conteo.cantidadLineas} ${conteo.cantidadLineas === 1 ? 'producto contado' : 'productos contados'}`}
      </p>

      <div className="acciones-formulario">
        {enCurso && (
          <>
            <Link className="boton boton--secundario" to={`/conteos/${conteo.id}/comparacion`}>Ver la comparación</Link>
            <button type="button" className="boton" disabled={conteo.cantidadLineas === 0} onClick={() => setConfirmando(true)}>Finalizar conteo</button>
          </>
        )}
      </div>
      {enCurso && conteo.cantidadLineas === 0 && <p className="texto-suave campo__ayuda">Contá al menos un producto para poder finalizar.</p>}

      <DialogoConfirmacion
        abierto={confirmando} titulo="¿Finalizar el conteo?" textoConfirmar="Finalizar conteo" ocupado={finalizando}
        mensaje={`Se contaron ${conteo.cantidadLineas} ${conteo.cantidadLineas === 1 ? 'producto' : 'productos'}. Al finalizar ya no se podrá modificar el conteo y se mostrará la comparación con el inventario. El inventario no cambia.`}
        onConfirmar={finalizar} onCancelar={() => setConfirmando(false)}
      />
    </section>
  );
}
