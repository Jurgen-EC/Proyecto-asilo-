import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach } from 'vitest';
import { montar, sembrarEscenario, ubicacion, resumen, sinEspacios, filasDelReporte, aNumero } from './ayudasReportesCostos.jsx';

afterEach(() => { vi.useRealTimers(); });

describe('reporte de gastos: acceso y meses sin datos', () => {
  it('se llega desde la navegación de los reportes', async () => {
    const u = userEvent.setup();
    await montar('/reportes/inventario');
    await screen.findByRole('heading', { name: 'Reporte de inventario' });
    await u.click(within(screen.getByRole('navigation', { name: 'Reportes mensuales' })).getByRole('link', { name: 'Gastos' }));
    expect(await screen.findByRole('heading', { name: 'Reporte de gastos', level: 1 })).toBeInTheDocument();
    expect(ubicacion()).toBe('/reportes/gastos');
  });

  it('un mes sin gastos muestra un mensaje claro de que no hay registros en ese período, y no deja imprimir', async () => {
    await montar('/reportes/gastos?mes=2026-01');
    expect(await screen.findByText('No hay gastos en enero de 2026')).toBeInTheDocument();
    expect(screen.getByText(/No hay registros de gastos en este período/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Imprimir' })).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Registrar un gasto' })).toHaveAttribute('href', '/gastos/nuevo');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('al elegir un mes sin datos desde el selector, el reporte pasa a mostrar el mensaje de que no hay registros', async () => {
    const u = userEvent.setup();
    await montar('/reportes/gastos?mes=2026-03', { preparar: async (d, ctx) => { await sembrarEscenario(d, ctx); } });
    await screen.findByRole('table');
    await u.selectOptions(screen.getByLabelText('Mes'), 'Enero');
    expect(await screen.findByText('No hay gastos en enero de 2026')).toBeInTheDocument();
    expect(screen.getByText(/No hay registros de gastos en este período/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    await u.selectOptions(screen.getByLabelText('Mes'), 'Marzo');
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });
});

describe('reporte de gastos: contenido', () => {
  const abrir = () => montar('/reportes/gastos?mes=2026-03', { preparar: async (d, ctx) => { await sembrarEscenario(d, ctx); } });

  it('agrupa por concepto, con cada gasto, los subtotales y el total general', async () => {
    await abrir();
    await screen.findByRole('table');
    expect(filasDelReporte()).toEqual([
      'Empaque',
      '12/03/2026———₡250,50',
      'SubtotaldeEmpaque₡250,50',
      'Flete',
      '06/03/2026———₡1000,00',
      '20/03/2026—Compradel05/03/2026Relacionadoconcompra—₡500,00',
      'SubtotaldeFlete·incluye1relacionadoconcompra(₡500,00)₡1500,00',
      'Totalgeneral₡1750,50',
    ]);
    expect(resumen()).toHaveTextContent('3 gastos · 2 conceptos · marzo de 2026');
  });

  it('cada gasto aparece una sola vez y el total es la suma de los subtotales', async () => {
    await abrir();
    await screen.findByRole('table');
    const subtotalDe = (concepto) => aNumero(within(screen.getByRole('row', { name: new RegExp(`Subtotal de ${concepto}`) })).getAllByRole('cell').at(-1).textContent);
    const total = aNumero(within(screen.getByRole('row', { name: /Total general/ })).getByRole('link').textContent);
    expect(subtotalDe('Empaque') + subtotalDe('Flete')).toBe(total);
    expect(screen.getAllByText('₡500,00', { exact: false }).filter((e) => e.tagName === 'TD')).toHaveLength(1); // el gasto relacionado no se repite
  });

  it('el gasto relacionado con una compra aparece marcado, con enlace a su compra, y se explica que no se suma a ella', async () => {
    await abrir();
    await screen.findByRole('table');
    const fila = screen.getByText('Relacionado con compra', { selector: '.etiqueta' }).closest('tr');
    expect(fila).toHaveClass('fila-relacionada');
    expect(within(fila).getByRole('link', { name: 'Compra del 05/03/2026' })).toHaveAttribute('href', expect.stringMatching(/^\/compras\//));
    expect(sinEspacios(document.querySelector('.nota-consolidado').textContent)).toContain(sinEspacios('De este total, ₡500,00 (1 gasto) están relacionados con compras'));
    expect(screen.getByText(/no están incluidos en el total de ninguna compra/)).toBeInTheDocument();
  });

  it('el total general abre los gastos del período', async () => {
    const u = userEvent.setup();
    await abrir();
    await screen.findByRole('table');
    await u.click(screen.getByRole('link', { name: 'Ver todos los gastos de marzo de 2026' }));
    expect(await screen.findByRole('heading', { name: 'Gastos', level: 1 })).toBeInTheDocument();
    expect(ubicacion()).toBe('/gastos?desde=2026-03-01&hasta=2026-03-31');
    await waitFor(() => expect(screen.getByText('Mostrando 1–3 de 3 gastos')).toBeInTheDocument());
  });

  it('muestra las reglas del reporte y no afirma ninguna cifra como oficial', async () => {
    await abrir();
    await screen.findByRole('table');
    const reglas = screen.getByRole('complementary', { name: 'Reglas de este reporte' });
    expect(reglas).toHaveTextContent('El mes se cuenta por la fecha del gasto.');
    expect(reglas).toHaveTextContent('No lo sumes otra vez al costo de la compra.');
    expect(reglas).toHaveTextContent('Ninguna cifra de este reporte es oficial.');
  });

  it('en la impresión solo queda el reporte: la navegación y el selector no se imprimen, y el encabezado de impresión lo identifica', async () => {
    await abrir();
    await screen.findByRole('table');
    expect(screen.getByRole('navigation', { name: 'Reportes mensuales' })).toHaveClass('no-imprimir');
    expect(document.querySelector('.encabezado-impresion')).toHaveTextContent('Reporte de gastos');
    expect(document.querySelector('.encabezado-impresion')).toHaveTextContent('Período: marzo de 2026');
    expect(screen.getByRole('button', { name: 'Imprimir' }).closest('.no-imprimir')).not.toBeNull();
  });
});
