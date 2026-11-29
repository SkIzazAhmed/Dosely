import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { homeFor, useAuth } from './auth';
import Layout from './components/Layout';
import Login from './pages/Login';
import DoctorFind from './pages/DoctorFind';
import DoctorRequests from './pages/DoctorRequests';
import ShopRequests from './pages/ShopRequests';
import ShopRequest from './pages/ShopRequest';
import ShopReferrals from './pages/ShopReferrals';
import ShopInventory from './pages/ShopInventory';
import AdminUsers from './pages/AdminUsers';
import AdminMedicines from './pages/AdminMedicines';
import AdminShops from './pages/AdminShops';
import Patients from './pages/Patients';

function Only({ role, children }) {
  const { me, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return null;
  if (!me) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  if (role && me.user.role !== role) return <Navigate to={homeFor(me)} replace />;
  return children;
}

function NoShop() {
  return <div className="panel" style={{ padding: 28 }}><h1>No shop yet</h1><p className="sub">Your account isn't linked to a pharmacy. Ask an admin to add you to your shop's staff.</p></div>;
}
function ShopOnly({ children }) {
  const { me } = useAuth();
  return me && me.shops && me.shops.length === 0 ? <NoShop /> : children;
}

export default function App() {
  const { me, ready } = useAuth();
  if (!ready) return null;
  return (
    <Routes>
      <Route path="/login" element={me ? <Navigate to={homeFor(me)} replace /> : <Login />} />
      <Route element={<Only><Layout /></Only>}>
        <Route index element={<Navigate to={homeFor(me)} replace />} />
        <Route path="doctor/find" element={<Only role="DOCTOR"><DoctorFind /></Only>} />
        <Route path="doctor/requests" element={<Only role="DOCTOR"><DoctorRequests /></Only>} />
        <Route path="doctor/requests/:id" element={<Only role="DOCTOR"><DoctorRequests /></Only>} />
        <Route path="shop/requests" element={<Only role="SHOPKEEPER"><ShopOnly><ShopRequests /></ShopOnly></Only>} />
        <Route path="shop/requests/:id" element={<Only role="SHOPKEEPER"><ShopOnly><ShopRequest /></ShopOnly></Only>} />
        <Route path="shop/referrals" element={<Only role="SHOPKEEPER"><ShopOnly><ShopReferrals /></ShopOnly></Only>} />
        <Route path="shop/inventory" element={<Only role="SHOPKEEPER"><ShopOnly><ShopInventory /></ShopOnly></Only>} />
        <Route path="admin/users" element={<Only role="ADMIN"><AdminUsers /></Only>} />
        <Route path="patients" element={<Patients />} />
        <Route path="admin/shops" element={<Only role="ADMIN"><AdminShops /></Only>} />
        <Route path="admin/medicines" element={<Only role="ADMIN"><AdminMedicines /></Only>} />
        <Route path="*" element={<div className="panel" style={{ padding: 28 }}><h1>Page not found</h1><p className="sub">That address doesn't match a Dosely page. Use the menu above.</p></div>} />
      </Route>
    </Routes>
  );
}
