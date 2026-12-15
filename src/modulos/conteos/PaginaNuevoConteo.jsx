import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDatos } from '../../nucleo/datos/useDatos.js';
import { mensajeParaUsuario } from '../../nucleo/datos/errores.js';
import { generarClaveIdempotencia } from '../../nucleo/datos/inventario.js';
import { NOTA_CONTEO_MAX } from '../../nucleo/datos/conteos.js';
import { useNotificaciones } from '../../compartido/componentes/Notificaciones.jsx';

// Empezar un conteo. La clave de idempotencia se genera al abrir la pantalla: si se toca dos veces «Empezar conteo»
// (o se reintenta), se abre un solo conteo.
export default function PaginaNuevoConteo() {
  const datos = useDatos();
  const navegar = useNavigate();
  const notificaciones = useNotificaciones();
  const clave = useRef(generarClaveIdempotencia());
  const enviandoAhora = useRef(false);
  const [nota, setNota] = useState('');
  const [errores, setErrores] = useState({});
  const [enviando, setEnviando] = useState(false);

  async function empezar(e) {
    e.preventDefault();
    if (enviandoAhora.current) return;
    enviandoAhora.current = true;
    setErrores({});
    setEnviando(true);
    try {
      const { conteo } = await datos.conteos.iniciarConteo({ nota, claveIdempotencia: clave.current });
      notificaciones.exito('Conteo iniciado. Registrá lo que contés de cada producto.');
      navegar(`/conteos/${conteo.id}`);
    } catch (err) {
      if (err?.campos) setErrores(err.campos); else notificaciones.error(mensajeParaUsuario(err));
      enviandoAhora.current = false;
      setEnviando(false);
    }
  }

  return (
    <section>
      <div className="encabezado-pagina">
        <h1>Nuevo conteo</h1>
        <Link className="boton boton--secundario" to="/conteos">Volver a los conteos</Link>
      </div>
      <p className="texto-suave">
        Un conteo compara lo que contás en la bodega con lo que dice el sistema. Podés contar solo algunos productos y guardar el avance.
        <strong> Contar no modifica el inventario.</strong>
      </p>
      <form className="formulario-modulo" onSubmit={empezar} noValidate>
        <div className="campo">
          <label htmlFor="conteo-nota">Nota (opcional)</label>
          <textarea
            id="conteo-nota" rows={3} maxLength={NOTA_CONTEO_MAX + 50} value={nota} onChange={(e) => setNota(e.target.value)}
            aria-invalid={errores.nota ? 'true' : undefined} aria-describedby="conteo-nota-ayuda"
          />
          <p id="conteo-nota-ayuda" className="texto-suave campo__ayuda">Por ejemplo: «Bodega seca» o «Conteo de fin de mes».</p>
          {errores.nota && <p className="campo__error" role="alert">{errores.nota}</p>}
        </div>
        {errores.claveIdempotencia && <p className="campo__error" role="alert">{errores.claveIdempotencia}</p>}
        <div className="acciones-formulario">
          <button type="submit" className="boton" disabled={enviando}>{enviando ? 'Empezando…' : 'Empezar conteo'}</button>
          <Link className="boton boton--secundario" to="/conteos">Cancelar</Link>
        </div>
      </form>
    </section>
  );
}
