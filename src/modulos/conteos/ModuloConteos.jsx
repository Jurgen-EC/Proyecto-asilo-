import { Route, Routes } from 'react-router-dom';
import PaginaConteos from './PaginaConteos.jsx';
import PaginaNuevoConteo from './PaginaNuevoConteo.jsx';
import PaginaConteo from './PaginaConteo.jsx';
import PaginaComparacionConteo from './PaginaComparacionConteo.jsx';
import NoEncontrado from '../NoEncontrado.jsx';

// Rutas del módulo (Versión 11): /conteos (historial), /conteos/nuevo, /conteos/:id (registrar lo contado) y /conteos/:id/comparacion.
// CONTAR NO MODIFICA EL INVENTARIO: ninguna de estas pantallas crea movimientos.
export default function ModuloConteos() {
  return (
    <Routes>
      <Route index element={<PaginaConteos />} />
      <Route path="nuevo" element={<PaginaNuevoConteo />} />
      <Route path=":id" element={<PaginaConteo />} />
      <Route path=":id/comparacion" element={<PaginaComparacionConteo />} />
      <Route path="*" element={<NoEncontrado />} />
    </Routes>
  );
}
