import { Navigate, Route, Routes } from 'react-router-dom';
import RutaProtegida from './nucleo/autenticacion/RutaProtegida.jsx';
import Layout from './compartido/componentes/Layout.jsx';
import PaginaInicio from './modulos/inicio/PaginaInicio.jsx';
import PaginaIniciarSesion from './modulos/autenticacion/PaginaIniciarSesion.jsx';
import NoEncontrado from './modulos/NoEncontrado.jsx';
import ModuloProductos from './modulos/productos/ModuloProductos.jsx';
import PaginaUnidades from './modulos/unidades/PaginaUnidades.jsx';
import PaginaInventario from './modulos/inventario/PaginaInventario.jsx';
import ModuloCompras from './modulos/compras/ModuloCompras.jsx';
import ModuloSalidas from './modulos/salidas/ModuloSalidas.jsx';
import ModuloConsumos from './modulos/salidas/ModuloConsumos.jsx';
import ModuloGastos from './modulos/gastos/ModuloGastos.jsx';
import ModuloCostos from './modulos/costos/ModuloCostos.jsx';
import ModuloMovimientos from './modulos/movimientos/ModuloMovimientos.jsx';
import ModuloReportes from './modulos/reportes/ModuloReportes.jsx';
import ModuloConteos from './modulos/conteos/ModuloConteos.jsx';

// Aquí se registran las rutas de cada módulo al construirlo (Versión 7 en adelante).
export default function App() {
  return (
    <Routes>
      <Route path="/iniciar-sesion" element={<PaginaIniciarSesion />} />
      <Route element={<RutaProtegida />}>
        <Route element={<Layout />}>
          <Route index element={<PaginaInicio />} />
          <Route path="productos/*" element={<ModuloProductos />} />
          <Route path="unidades" element={<PaginaUnidades />} />
          <Route path="inventario" element={<PaginaInventario />} />
          <Route path="compras/*" element={<ModuloCompras />} />
          <Route path="salidas/*" element={<ModuloSalidas />} />
          <Route path="consumos/*" element={<ModuloConsumos />} />
          <Route path="gastos/*" element={<ModuloGastos />} />
          <Route path="costos/*" element={<ModuloCostos />} />
          <Route path="movimientos/*" element={<ModuloMovimientos />} />
          <Route path="reportes/*" element={<ModuloReportes />} />
          <Route path="conteos/*" element={<ModuloConteos />} />
        </Route>
      </Route>
      <Route path="/inicio" element={<Navigate to="/" replace />} />
      <Route path="*" element={<NoEncontrado />} />
    </Routes>
  );
}
