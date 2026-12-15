import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import App from '../App.jsx';
import { ProveedorAutenticacion } from '../nucleo/autenticacion/ContextoAutenticacion.jsx';
import { ProveedorNotificaciones } from '../compartido/componentes/Notificaciones.jsx';
import { ErrorDatos } from '../nucleo/datos/errores.js';
import { crearAdaptadorDemo, USUARIO_DEMO, CLAVE_DEMO } from '../nucleo/datos/adaptadorDemo.js';

function UbicacionActual() {
  const u = useLocation();
  return <output data-testid="ubicacion">{u.pathname}{u.search}</output>;
}

async function prepararDatos(datos) {
  const unidades = await datos.unidades.listarUnidades();
  const por = Object.fromEntries(unidades.map((u) => [u.abreviatura, u]));
  let n = 0;
  const mover = (p, extra) => datos.inventario.registrarMovimiento({ productoId: p.id, unidadId: p.unidadBaseId, claveIdempotencia: `mov-${++n}`, ...extra });
  return {
    por,
    crear: (nombre, unidad = por.kg) => datos.productos.crearProducto({ nombre, unidadBaseId: unidad.id }),
    ingresar: (p, cantidad) => mover(p, { tipo: 'ingreso', subtipo: 'compra', cantidad }),
    sacar: (p, cantidad) => datos.salidas.registrarSalida({ productoId: p.id, cantidad, unidadId: p.unidadBaseId, motivo: 'Donación', claveIdempotencia: `sal-${++n}` }),
    iniciar: async (nota) => (await datos.conteos.iniciarConteo({ nota, claveIdempotencia: `conteo-${++n}` })).conteo,
    contar: (conteo, p, cantidad) => datos.conteos.registrarCantidadFisica({ conteoId: conteo.id, productoId: p.id, cantidad, unidadId: p.unidadBaseId }),
  };
}

async function montar(ruta, { datos, preparar } = {}) {
  const adaptador = datos ?? crearAdaptadorDemo({ retardoMs: 0 });
  await adaptador.autenticacion.iniciarSesion(USUARIO_DEMO.correo, CLAVE_DEMO);
  const contexto = await prepararDatos(adaptador);
  const sembrado = preparar ? await preparar(adaptador, contexto) : undefined;
  await act(async () => {
    render(
      <MemoryRouter initialEntries={[typeof ruta === 'function' ? ruta(sembrado) : ruta]}>
        <ProveedorNotificaciones>
          <ProveedorAutenticacion datos={adaptador}><App /><UbicacionActual /></ProveedorAutenticacion>
        </ProveedorNotificaciones>
      </MemoryRouter>,
    );
  });
  return { datos: adaptador, ...contexto, sembrado };
}

const ubicacion = () => screen.getByTestId('ubicacion').textContent;
const resumen = () => document.querySelector('.resumen-lista');
const filas = () => within(screen.getByRole('table')).getAllByRole('row').slice(1);
const celdas = (fila) => within(fila).getAllByRole('cell').map((c) => c.textContent);
const filaDe = (nombre) => filas().find((f) => celdas(f)[0].startsWith(nombre));
async function elegirProducto(u, nombre) {
  await u.click(screen.getByRole('combobox', { name: 'Producto' }));
  await u.click(await screen.findByRole('option', { name: nombre }));
}
// Papa 10, Arroz 5, Sal 4: y un conteo con Papa 8 (faltante), Arroz 5 (coincide) y Sal 6 (sobrante).
async function sembrarConteo(_d, c) {
  const papa = await c.crear('Papa'); const arroz = await c.crear('Arroz'); const sal = await c.crear('Sal');
  await c.ingresar(papa, '10'); await c.ingresar(arroz, '5'); await c.ingresar(sal, '4');
  const conteo = await c.iniciar('Bodega seca');
  await c.contar(conteo, papa, '8'); await c.contar(conteo, arroz, '5'); await c.contar(conteo, sal, '6');
  return { papa, arroz, sal, conteo };
}
const estadoDelInventario = async (datos, productos) => ({
  movimientos: (await datos.movimientos.listarMovimientos({ tamanoPagina: 100 })).total,
  existencias: await Promise.all(productos.map(async (p) => (await datos.inventario.obtenerExistencia(p.id)).cantidadBase)),
});

describe('conteos: acceso y navegación', () => {
  it('desde el menú se llega al historial; sin conteos ofrece empezar uno', async () => {
    const u = userEvent.setup();
    await montar('/');
    await screen.findByRole('heading', { name: 'Inicio' });
    await u.click(screen.getByRole('link', { name: 'Conteos y ajustes' }));
    expect(await screen.findByRole('heading', { name: 'Conteos físicos', level: 1 })).toBeInTheDocument();
    expect(ubicacion()).toBe('/conteos');
    expect(await screen.findByText('Todavía no hay conteos')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Empezar un conteo' })).toHaveAttribute('href', '/conteos/nuevo');
    expect(screen.getByRole('link', { name: 'Conteos y ajustes' })).toHaveClass('menu__enlace--activo');
  });

  it('sin sesión redirige al inicio de sesión', async () => {
    const datos = crearAdaptadorDemo({ retardoMs: 0 });
    await act(async () => {
      render(
        <MemoryRouter initialEntries={['/conteos']}>
          <ProveedorNotificaciones><ProveedorAutenticacion datos={datos}><App /></ProveedorAutenticacion></ProveedorNotificaciones>
        </MemoryRouter>,
      );
    });
    expect(await screen.findByLabelText('Correo')).toBeInTheDocument();
  });

  it('una dirección que no existe dentro del módulo no rompe la pantalla; un conteo que no existe se explica', async () => {
    await montar('/conteos/a/b/c');
    expect(await screen.findByText(/página no encontrada/i)).toBeInTheDocument();
  });

  it('un conteo inexistente muestra un mensaje claro, en el registro y en la comparación', async () => {
    const { datos } = await montar('/conteos/no-existe');
    expect(await screen.findByText('No se encontró el conteo')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver a los conteos' })).toHaveAttribute('href', '/conteos');
    expect((await datos.conteos.listarConteos()).total).toBe(0);
  });
});

describe('empezar un conteo', () => {
  it('con una nota, abre el conteo en curso y lleva a registrar lo contado', async () => {
    const u = userEvent.setup();
    const { datos } = await montar('/conteos/nuevo');
    await u.type(await screen.findByLabelText('Nota (opcional)'), 'Bodega seca');
    await u.click(screen.getByRole('button', { name: 'Empezar conteo' }));
    expect(await screen.findByRole('heading', { name: 'Conteo físico', level: 1 })).toBeInTheDocument();
    expect(ubicacion()).toMatch(/^\/conteos\/.+/);
    expect(screen.getByText('Nota: Bodega seca')).toBeInTheDocument();
    expect(screen.getByText('En curso')).toBeInTheDocument();
    const { items } = await datos.conteos.listarConteos();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ estado: 'en_curso', nota: 'Bodega seca' });
  });

  it('tocar «Empezar conteo» dos veces abre un solo conteo', async () => {
    const u = userEvent.setup();
    const { datos } = await montar('/conteos/nuevo');
    await u.dblClick(await screen.findByRole('button', { name: 'Empezar conteo' }));
    await screen.findByRole('heading', { name: 'Conteo físico', level: 1 });
    expect((await datos.conteos.listarConteos()).total).toBe(1);
  });

  it('una nota demasiado larga se avisa junto al campo y no abre ningún conteo', async () => {
    const u = userEvent.setup();
    const { datos } = await montar('/conteos/nuevo');
    fireEvent.change(await screen.findByLabelText('Nota (opcional)'), { target: { value: 'x'.repeat(501) } });
    await u.click(screen.getByRole('button', { name: 'Empezar conteo' }));
    expect(await screen.findByText(/La nota no puede pasar de 500 caracteres/)).toBeInTheDocument();
    expect((await datos.conteos.listarConteos()).total).toBe(0);
  });
});

describe('registrar lo contado', () => {
  const preparar = async (_d, c) => {
    const papa = await c.crear('Papa'); const arroz = await c.crear('Arroz'); const huevos = await c.crear('Huevos', c.por.u);
    await c.ingresar(papa, '10'); await c.ingresar(arroz, '5'); await c.ingresar(huevos, '30');
    const caja = await _d.presentaciones.crearPresentacion(huevos.id, { nombre: 'Caja', unidadId: c.por.u.id, cantidadContenida: '12' });
    const conteo = await c.iniciar('Prueba');
    return { papa, arroz, huevos, caja, conteo };
  };
  const ruta = (s) => `/conteos/${s.conteo.id}`;

  it('guarda lo contado de un producto, lo lista y NO modifica el inventario ni muestra lo que dice el sistema', async () => {
    const u = userEvent.setup();
    const { datos, sembrado } = await montar(ruta, { preparar });
    await screen.findByRole('heading', { name: 'Conteo físico' });
    const antes = await estadoDelInventario(datos, [sembrado.papa]);
    await elegirProducto(u, 'Papa');
    await u.type(screen.getByLabelText('Cantidad contada'), '8');
    await u.click(screen.getByRole('button', { name: 'Guardar lo contado' }));
    expect(await screen.findByText('Se guardó lo contado de «Papa»: 8 kg.')).toBeInTheDocument();
    expect(celdas(filas()[0]).slice(0, 2)).toEqual(['Papa', '8 kg']);
    expect(resumen()).toHaveTextContent('1 producto contado');
    expect(screen.queryByText('10 kg')).toBeNull(); // el conteo no se influye con la existencia digital
    expect(screen.getByRole('combobox', { name: 'Producto' })).toBeInTheDocument(); // el formulario quedó listo para el siguiente
    expect(await estadoDelInventario(datos, [sembrado.papa])).toEqual(antes);
    expect(antes.existencias).toEqual(['10']);
  });

  it('se puede contar por presentación: 2 cajas de 12 unidades se muestran con su equivalente', async () => {
    const u = userEvent.setup();
    await montar(ruta, { preparar });
    await screen.findByRole('heading', { name: 'Conteo físico' });
    await elegirProducto(u, 'Huevos');
    await u.selectOptions(await screen.findByLabelText('Se contó en'), 'Caja (12 u)');
    await u.type(screen.getByLabelText('Cantidad contada'), '2');
    await u.click(screen.getByRole('button', { name: 'Guardar lo contado' }));
    expect(await screen.findByText(/Se guardó lo contado de «Huevos»/)).toBeInTheDocument();
    expect(celdas(filas()[0]).slice(0, 2)).toEqual(['Huevos', '2 × Caja (24 u)']);
  });

  it('contar CERO es válido («no queda nada»)', async () => {
    const u = userEvent.setup();
    await montar(ruta, { preparar });
    await screen.findByRole('heading', { name: 'Conteo físico' });
    await elegirProducto(u, 'Arroz');
    await u.type(screen.getByLabelText('Cantidad contada'), '0');
    await u.click(screen.getByRole('button', { name: 'Guardar lo contado' }));
    expect(await screen.findByText('Se guardó lo contado de «Arroz»: 0 kg.')).toBeInTheDocument();
    expect(celdas(filas()[0]).slice(0, 2)).toEqual(['Arroz', '0 kg']);
  });

  it('muestra los mensajes de validación junto a cada campo y no guarda nada', async () => {
    const u = userEvent.setup();
    const { datos, sembrado } = await montar(ruta, { preparar });
    await screen.findByRole('heading', { name: 'Conteo físico' });
    await u.click(screen.getByRole('button', { name: 'Guardar lo contado' }));
    expect(await screen.findByText('Elegí el producto.')).toBeInTheDocument();
    expect(screen.getByText(/Escribí la cantidad contada/, { selector: '.campo__error' })).toBeInTheDocument();
    await elegirProducto(u, 'Papa');
    await u.type(screen.getByLabelText('Cantidad contada'), '-3');
    await u.click(screen.getByRole('button', { name: 'Guardar lo contado' }));
    expect(await screen.findByText(/Escribí la cantidad con números/)).toBeInTheDocument();
    expect(screen.getByLabelText('Cantidad contada')).toHaveAttribute('aria-invalid', 'true');
    expect((await datos.conteos.obtenerConteo(sembrado.conteo.id)).lineas).toEqual([]);
  });

  it('«Corregir» vuelve a cargar lo contado en el formulario y guardar lo reemplaza (una sola línea)', async () => {
    const u = userEvent.setup();
    const { datos, sembrado } = await montar(ruta, {
      preparar: async (d, c) => { const s = await preparar(d, c); await c.contar(s.conteo, s.papa, '8'); return s; },
    });
    await screen.findByRole('table');
    await u.click(screen.getByRole('button', { name: 'Corregir lo contado de Papa' }));
    await waitFor(() => expect(screen.getByLabelText('Cantidad contada')).toHaveValue('8'));
    expect(document.querySelector('.selector__nombre')).toHaveTextContent('Papa');
    await u.clear(screen.getByLabelText('Cantidad contada'));
    await u.type(screen.getByLabelText('Cantidad contada'), '10');
    await u.click(screen.getByRole('button', { name: 'Guardar lo contado' }));
    await waitFor(() => expect(celdas(filas()[0])[1]).toBe('10 kg'));
    expect(filas()).toHaveLength(1);
    expect((await datos.conteos.obtenerConteo(sembrado.conteo.id)).lineas).toHaveLength(1);
  });

  it('«Quitar» saca lo contado de un producto', async () => {
    const u = userEvent.setup();
    const { datos, sembrado } = await montar(ruta, {
      preparar: async (d, c) => { const s = await preparar(d, c); await c.contar(s.conteo, s.papa, '8'); return s; },
    });
    await screen.findByRole('table');
    await u.click(screen.getByRole('button', { name: 'Quitar lo contado de Papa' }));
    expect(await screen.findByText('Se quitó lo contado de «Papa».')).toBeInTheDocument();
    expect(await screen.findByText('Todavía no se contó ningún producto')).toBeInTheDocument();
    expect((await datos.conteos.obtenerConteo(sembrado.conteo.id)).lineas).toEqual([]);
  });

  it('finalizar pide confirmación; al confirmar lleva a la comparación y el conteo queda finalizado', async () => {
    const u = userEvent.setup();
    const { datos, sembrado } = await montar(ruta, {
      preparar: async (d, c) => { const s = await preparar(d, c); await c.contar(s.conteo, s.papa, '8'); return s; },
    });
    await screen.findByRole('table');
    await u.click(screen.getByRole('button', { name: 'Finalizar conteo' }));
    await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }));
    expect((await datos.conteos.obtenerConteo(sembrado.conteo.id)).estado).toBe('en_curso');
    await u.click(screen.getByRole('button', { name: 'Finalizar conteo' }));
    await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Finalizar conteo' }));
    expect(await screen.findByRole('heading', { name: 'Comparación del conteo', level: 1 })).toBeInTheDocument();
    expect(ubicacion()).toBe(`/conteos/${sembrado.conteo.id}/comparacion`);
    expect(screen.getByText('Finalizado')).toBeInTheDocument();
    expect((await datos.conteos.obtenerConteo(sembrado.conteo.id)).estado).toBe('finalizado');
  });

  it('sin productos contados no se puede finalizar', async () => {
    await montar(ruta, { preparar });
    await screen.findByRole('heading', { name: 'Conteo físico' });
    expect(screen.getByRole('button', { name: 'Finalizar conteo' })).toBeDisabled();
    expect(screen.getByText('Contá al menos un producto para poder finalizar.')).toBeInTheDocument();
  });

  it('un conteo finalizado NO se puede modificar: no hay formulario y avisa', async () => {
    await montar(ruta, {
      preparar: async (d, c) => { const s = await preparar(d, c); await c.contar(s.conteo, s.papa, '8'); await d.conteos.finalizarConteo(s.conteo.id); return s; },
    });
    expect(await screen.findByText(/Este conteo ya está finalizado y no se puede modificar/)).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Registrar lo contado' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Guardar lo contado' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Corregir|Quitar|Finalizar/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'Ver la comparación' }).getAttribute('href')).toMatch(/\/comparacion$/);
  });

  it('si el conteo se finaliza mientras se está en la pantalla, guardar avisa y recarga sin guardar nada', async () => {
    const u = userEvent.setup();
    const { datos, sembrado } = await montar(ruta, {
      preparar: async (d, c) => { const s = await preparar(d, c); await c.contar(s.conteo, s.papa, '8'); return s; },
    });
    await screen.findByRole('table');
    await datos.conteos.finalizarConteo(sembrado.conteo.id); // desde «otra pestaña»
    await elegirProducto(u, 'Arroz');
    await u.type(screen.getByLabelText('Cantidad contada'), '5');
    await u.click(screen.getByRole('button', { name: 'Guardar lo contado' }));
    expect(await screen.findByText('Este conteo ya está finalizado y no se puede modificar.', { selector: '[role="alert"], [role="status"] span, .notificacion span' })).toBeInTheDocument();
    expect(await screen.findByText(/Este conteo ya está finalizado y no se puede modificar\. /)).toBeInTheDocument();
    expect((await datos.conteos.obtenerConteo(sembrado.conteo.id)).lineas).toHaveLength(1);
  });
});

describe('comparación del conteo', () => {
  const ruta = (s) => `/conteos/${s.conteo.id}/comparacion`;

  it('muestra por producto la existencia digital, lo contado, la diferencia y el estado, con el resumen', async () => {
    const { datos, sembrado } = await montar(ruta, { preparar: async (d, c) => { const s = await sembrarConteo(d, c); await d.conteos.finalizarConteo(s.conteo.id); return s; } });
    await screen.findByRole('table');
    expect(screen.getByRole('list', { name: 'Resumen del conteo' }).textContent).toBe('3 productos contados1 coincide1 faltante1 sobrante');
    expect(filas().map((f) => celdas(f)[0].replace(/Conteos de este producto$/, ''))).toEqual(['Arroz', 'Papa', 'Sal']); // por nombre
    expect(celdas(filaDe('Papa')).slice(1, 5)).toEqual(['10 kg', '8 kg', '−2 kg', 'Faltante']);
    expect(celdas(filaDe('Arroz')).slice(1, 5)).toEqual(['5 kg', '5 kg', '0 kg', 'Coincide']);
    expect(celdas(filaDe('Sal')).slice(1, 5)).toEqual(['4 kg', '6 kg', '+2 kg', 'Sobrante']);
    expect(screen.getByText('Finalizado')).toBeInTheDocument();
    expect(await estadoDelInventario(datos, [sembrado.papa, sembrado.arroz, sembrado.sal])).toMatchObject({ existencias: ['10', '5', '4'] }); // contar no cambia nada
  });

  it('«Mostrar solo las diferencias» oculta lo que coincide', async () => {
    const u = userEvent.setup();
    await montar(ruta, { preparar: sembrarConteo });
    await screen.findByRole('table');
    await u.click(screen.getByLabelText('Mostrar solo las diferencias'));
    expect(filas()).toHaveLength(2);
    expect(filaDe('Papa')).toBeTruthy();
    expect(filaDe('Sal')).toBeTruthy();
    expect(filaDe('Arroz')).toBeUndefined(); // el que coincide se oculta
  });

  it('si todo coincide, «solo las diferencias» dice que no hay diferencias', async () => {
    const u = userEvent.setup();
    await montar(ruta, {
      preparar: async (_d, c) => {
        const papa = await c.crear('Papa'); await c.ingresar(papa, '3');
        const conteo = await c.iniciar(); await c.contar(conteo, papa, '3');
        return { conteo };
      },
    });
    await screen.findByRole('table');
    await u.click(screen.getByLabelText('Mostrar solo las diferencias'));
    expect(await screen.findByText('No hay diferencias')).toBeInTheDocument();
  });

  it('conserva la existencia digital de cuando se contó y avisa si el inventario cambió después', async () => {
    await montar(ruta, {
      preparar: async (d, c) => { const s = await sembrarConteo(d, c); await c.sacar(s.papa, '3'); return s; }, // salida DESPUÉS de contar
    });
    await screen.findByRole('table');
    expect(celdas(filaDe('Papa')).slice(1, 5)).toEqual(['10 kg', '8 kg', '−2 kg', 'Faltante']);
    expect(within(filaDe('Papa')).getByText('Cambió desde el conteo: ahora 7 kg')).toBeInTheDocument();
    expect(within(filaDe('Arroz')).queryByText(/Cambió desde el conteo/)).toBeNull();
  });

  it('un conteo en curso muestra una comparación provisional y permite seguir contando', async () => {
    const u = userEvent.setup();
    const { sembrado } = await montar(ruta, { preparar: sembrarConteo });
    await screen.findByRole('table');
    expect(screen.getByText(/la comparación es provisional/)).toBeInTheDocument();
    await u.click(screen.getByRole('link', { name: 'Seguir contando' }));
    expect(await screen.findByRole('heading', { name: 'Conteo físico', level: 1 })).toBeInTheDocument();
    expect(ubicacion()).toBe(`/conteos/${sembrado.conteo.id}`);
  });

  it('un conteo sin productos contados lo explica', async () => {
    await montar(ruta, { preparar: async (_d, c) => ({ conteo: await c.iniciar() }) });
    expect(await screen.findByText('Todavía no se contó ningún producto')).toBeInTheDocument();
  });

  it('desde cada producto se llega a sus conteos anteriores', async () => {
    const u = userEvent.setup();
    const { sembrado } = await montar(ruta, { preparar: sembrarConteo });
    await screen.findByRole('table');
    await u.click(screen.getByRole('link', { name: 'Ver los conteos de Papa' }));
    expect(await screen.findByRole('heading', { name: 'Conteos físicos' })).toBeInTheDocument();
    expect(ubicacion()).toBe(`/conteos?producto=${sembrado.papa.id}`);
    await waitFor(() => expect(filas()).toHaveLength(1));
  });
});

describe('historial de conteos', () => {
  it('lista los conteos con su estado y resultado; cada uno abre su pantalla según el estado', async () => {
    await montar('/conteos', {
      preparar: async (d, c) => {
        const s = await sembrarConteo(d, c); await d.conteos.finalizarConteo(s.conteo.id);
        const vacio = await c.iniciar('Sin nada');
        return { ...s, vacio };
      },
    });
    await screen.findByRole('table');
    expect(filas()).toHaveLength(2);
    const [reciente, antiguo] = filas().map(celdas);
    expect(reciente.slice(1, 5)).toEqual(['En curso', 'Sin nada', '0', 'Sin productos contados']);
    expect(antiguo.slice(1, 5)).toEqual(['Finalizado', 'Bodega seca', '3', 'Coinciden 1 · Faltantes 1 · Sobrantes 1']);
    expect(within(filas()[0]).getByRole('link').getAttribute('href')).toMatch(/^\/conteos\/[^/]+$/);
    expect(within(filas()[1]).getByRole('link').getAttribute('href')).toMatch(/^\/conteos\/[^/]+\/comparacion$/);
    expect(resumen()).toHaveTextContent('Mostrando 1–2 de 2 conteos');
  });

  it('filtra por estado y la dirección conserva el filtro', async () => {
    const u = userEvent.setup();
    await montar('/conteos', {
      preparar: async (d, c) => { const s = await sembrarConteo(d, c); await d.conteos.finalizarConteo(s.conteo.id); await c.iniciar('Abierto'); return s; },
    });
    await screen.findByRole('table');
    await u.selectOptions(screen.getByLabelText('Estado'), 'Finalizado');
    await waitFor(() => expect(filas()).toHaveLength(1));
    expect(ubicacion()).toBe('/conteos?estado=finalizado');
    expect(celdas(filas()[0])[1]).toBe('Finalizado');
  });

  it('filtra por producto desde la dirección, mostrando su nombre', async () => {
    const { sembrado } = await montar((s) => `/conteos?producto=${s.arroz.id}`, {
      preparar: async (_d, c) => {
        const arroz = await c.crear('Arroz'); const papa = await c.crear('Papa');
        await c.ingresar(arroz, '5'); await c.ingresar(papa, '5');
        const a = await c.iniciar('Con arroz'); await c.contar(a, arroz, '5');
        const b = await c.iniciar('Con papa'); await c.contar(b, papa, '5');
        return { arroz, papa };
      },
    });
    await screen.findByRole('table');
    expect(filas().map((f) => celdas(f)[2])).toEqual(['Con arroz']);
    await waitFor(() => expect(document.querySelector('.selector__nombre')).toHaveTextContent('Arroz'));
    expect(sembrado.papa).toBeTruthy();
  });

  it('con filtros sin resultados lo dice y se pueden limpiar', async () => {
    const u = userEvent.setup();
    await montar('/conteos?estado=finalizado', { preparar: async (_d, c) => { await c.iniciar('Abierto'); } });
    expect(await screen.findByText('Sin resultados')).toBeInTheDocument();
    await u.click(screen.getAllByRole('button', { name: 'Limpiar filtros' })[0]);
    await waitFor(() => expect(filas()).toHaveLength(1));
    expect(ubicacion()).toBe('/conteos');
  });

  it('unas fechas invertidas se avisan junto al campo', async () => {
    await montar('/conteos?desde=2026-03-10&hasta=2026-03-01');
    expect(await screen.findByText('La fecha «hasta» no puede ser anterior a «desde».')).toBeInTheDocument();
    expect(screen.getByLabelText('Hasta')).toHaveAttribute('aria-invalid', 'true');
  });

  it('pagina de a 20 sin perder conteos', async () => {
    const u = userEvent.setup();
    await montar('/conteos', { preparar: async (_d, c) => { for (let i = 1; i <= 25; i += 1) await c.iniciar(`Conteo ${i}`); } });
    await screen.findByRole('table');
    expect(filas()).toHaveLength(20);
    expect(resumen()).toHaveTextContent('Mostrando 1–20 de 25 conteos');
    await u.click(screen.getByRole('button', { name: 'Siguiente' }));
    await waitFor(() => expect(filas()).toHaveLength(5));
    expect(ubicacion()).toBe('/conteos?pagina=2');
  });

  it('si falla la carga muestra el error con «Reintentar», y al reintentar aparece el historial', async () => {
    const u = userEvent.setup();
    const datos = crearAdaptadorDemo({ retardoMs: 0 });
    await datos.autenticacion.iniciarSesion(USUARIO_DEMO.correo, CLAVE_DEMO);
    const { iniciar } = await prepararDatos(datos);
    await iniciar('Uno');
    const original = datos.conteos.listarConteos;
    datos.conteos.listarConteos = vi.fn().mockRejectedValueOnce(new ErrorDatos('CONEXION')).mockImplementation(original);
    await montar('/conteos', { datos });
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('No se pudo cargar el historial de conteos');
    await u.click(within(alerta).getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(filas()).toHaveLength(1);
  });
});
