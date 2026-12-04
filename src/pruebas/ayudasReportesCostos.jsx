// Ayudas compartidas por las pruebas de pantalla de los reportes de gastos, consumo y costos (Versión 10). No es un archivo de pruebas.
import { act, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import App from '../App.jsx';
import { ProveedorAutenticacion } from '../nucleo/autenticacion/ContextoAutenticacion.jsx';
import { ProveedorNotificaciones } from '../compartido/componentes/Notificaciones.jsx';
import { crearAdaptadorDemo, USUARIO_DEMO, CLAVE_DEMO } from '../nucleo/datos/adaptadorDemo.js';

export function UbicacionActual() {
  const u = useLocation();
  return <output data-testid="ubicacion">{u.pathname}{u.search}</output>;
}

export async function prepararDatos(datos) {
  const unidades = await datos.unidades.listarUnidades();
  const por = Object.fromEntries(unidades.map((u) => [u.abreviatura, u]));
  let n = 0;
  return {
    por,
    crear: (nombre, unidad = por.kg) => datos.productos.crearProducto({ nombre, unidadBaseId: unidad.id }),
    comprar: (p, cantidad, costoUnitario, fechaCompra, extra = {}) => datos.compras.registrarCompra({
      fechaCompra, claveIdempotencia: `compra-${++n}`, lineas: [{ productoId: p.id, unidadId: p.unidadBaseId, cantidad, costoUnitario, ...extra }],
    }),
    gastar: (fechaGasto, concepto, importe, extra = {}) => datos.gastos.registrarGasto({ fechaGasto, concepto, importe, claveIdempotencia: `gasto-${++n}`, ...extra }),
    consumir: (p, cantidad, costoImporte, extra = {}) => datos.consumos.registrarConsumo({
      productoId: p.id, unidadId: p.unidadBaseId, cantidad, claveIdempotencia: `consumo-${++n}`, ...(costoImporte === undefined ? {} : { costoImporte }), ...extra,
    }),
  };
}

const enFecha = (iso) => vi.setSystemTime(new Date(iso));

// Febrero, marzo y abril de 2026 (se «viaja» en el tiempo solo mientras se siembra; al terminar, el reloj queda en `hoy`).
//   Marzo: compras 3000 + 7200 | gastos Flete 1000 + 500 (relacionado con la compra de arroz), Empaque 250,50 | consumos papa 1200 + sin costo, arroz 800
export async function sembrarEscenario(datos, ctx, { hoy = '2026-04-20T18:00:00Z' } = {}) {
  const { crear, comprar, gastar, consumir } = ctx;
  const papa = await crear('Papa');
  const arroz = await crear('Arroz');
  vi.useFakeTimers({ toFake: ['Date'] });
  enFecha('2026-02-10T18:00:00Z'); await comprar(papa, '10', '500', '2026-02-10'); await gastar('2026-02-10', 'Flete', '700');
  enFecha('2026-03-05T18:00:00Z'); await comprar(papa, '5', '600', '2026-03-05'); const compraArroz = await comprar(arroz, '8', '900', '2026-03-05');
  enFecha('2026-03-06T18:00:00Z'); await gastar('2026-03-06', 'Flete', '1000');
  enFecha('2026-03-12T18:00:00Z'); await gastar('2026-03-12', 'Empaque', '250,5');
  enFecha('2026-03-15T18:00:00Z'); await consumir(papa, '2', '1200');
  enFecha('2026-03-16T18:00:00Z'); await consumir(papa, '1');
  enFecha('2026-03-17T18:00:00Z'); await consumir(arroz, '1', '800');
  enFecha('2026-03-20T18:00:00Z'); await gastar('2026-03-20', 'flete', '500', { compraId: compraArroz.compra.id });
  enFecha('2026-04-01T18:00:00Z'); await gastar('2026-04-01', 'Flete', '50');
  enFecha('2026-04-02T18:00:00Z'); await comprar(papa, '7', '650', '2026-04-02');
  enFecha('2026-04-10T18:00:00Z'); await consumir(arroz, '1', '900');
  enFecha(hoy); // el reloj se queda en «hoy»: la pantalla se prueba con una fecha fija (el caller debe restaurarlo con vi.useRealTimers())
  return { papa, arroz, compraArroz };
}

export async function montar(ruta, { datos, preparar } = {}) {
  const adaptador = datos ?? crearAdaptadorDemo({ retardoMs: 0 });
  await adaptador.autenticacion.iniciarSesion(USUARIO_DEMO.correo, CLAVE_DEMO);
  const contexto = await prepararDatos(adaptador);
  const sembrado = preparar ? await preparar(adaptador, contexto) : undefined;
  await act(async () => {
    render(
      <MemoryRouter initialEntries={[ruta]}>
        <ProveedorNotificaciones>
          <ProveedorAutenticacion datos={adaptador}><App /><UbicacionActual /></ProveedorAutenticacion>
        </ProveedorNotificaciones>
      </MemoryRouter>,
    );
  });
  return { datos: adaptador, ...contexto, sembrado };
}

export const ubicacion = () => screen.getByTestId('ubicacion').textContent;
export const resumen = () => document.querySelector('.resumen-lista');
export const sinEspacios = (t) => t.replace(/[\s\u00a0\u202f]/g, '');
export const filasDelReporte = (tabla) => within(tabla ?? screen.getByRole('table')).getAllByRole('row').slice(1).map((f) => sinEspacios(f.textContent));
export const aNumero = (texto) => Number(texto.replace(/[^\d,]/g, '').replace(',', '.'));
