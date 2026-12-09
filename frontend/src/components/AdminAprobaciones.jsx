import React, { useState, useEffect } from 'react';

const RAW_URL = import.meta.env.VITE_API_URL || 'https://menu-ya-production.up.railway.app';
const API_URL = RAW_URL.replace(/\/api\/?$/, '');

export default function AdminAprobaciones() {
  const [adminKey, setAdminKey] = useState(localStorage.getItem('menuya_admin_key') || '');
  const [autenticado, setAutenticado] = useState(false);
  const [pendientes, setPendientes] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');

  const cargarPendientes = async (clave = adminKey) => {
    setCargando(true);
    setError('');
    try {
      const res = await fetch(`${API_URL}/api/admin/pendientes`, {
        headers: { 'x-admin-key': clave }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Clave incorrecta');
      
      localStorage.setItem('menuya_admin_key', clave);
      setAutenticado(true);
      setPendientes(data);
    } catch (err) {
      setError(err.message);
      setAutenticado(false);
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    if (adminKey) cargarPendientes(adminKey);
  }, []);

  const gestionarRestaurante = async (rest, accion) => {
    try {
      const res = await fetch(`${API_URL}/api/admin/aprobar/${rest.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-key': adminKey
        },
        body: JSON.stringify({ accion })
      });
      if (!res.ok) throw new Error('No se pudo actualizar');

      setPendientes((prev) => prev.filter((item) => item.id !== rest.id));

      // Si se aprueba y tiene WhatsApp, abre WhatsApp listo para avisarle con un toque
      if (accion === 'aprobar' && rest.whatsapp) {
        const tel = rest.whatsapp.replace(/\D/g, '');
        const numeroPeru = tel.startsWith('51') ? tel : `51${tel}`;
        const texto = encodeURIComponent(
          `¡Hola ${rest.nombre}! ✅ Tu pago Yape (código ${rest.codigo_seguridad_yape}) fue verificado. Ya puedes iniciar sesión en Menú Ya y publicar el menú de hoy: https://menu-ya-eta.vercel.app`
        );
        window.open(`https://wa.me/${numeroPeru}?text=${texto}`, '_blank');
      }
    } catch (err) {
      alert(err.message);
    }
  };

  if (!autenticado) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-xl">
          <h1 className="text-xl font-bold text-slate-800 mb-1">Panel Admin Menú Ya</h1>
          <p className="text-sm text-slate-500 mb-4">Ingresa tu clave secreta (ADMIN_KEY)</p>
          {error && <p className="bg-red-50 text-red-600 text-xs p-2.5 rounded-lg mb-3">{error}</p>}
          <input
            type="password"
            placeholder="Ej. MenuYa2026"
            value={adminKey}
            onChange={(e) => setAdminKey(e.target.value)}
            className="w-full border border-slate-300 rounded-xl px-4 py-2.5 mb-3"
          />
          <button
            onClick={() => cargarPendientes()}
            disabled={cargando}
            className="w-full bg-orange-600 text-white font-semibold py-2.5 rounded-xl"
          >
            {cargando ? 'Verificando...' : 'Entrar al Panel'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 p-4 pb-16">
      <div className="max-w-md mx-auto">
        <div className="flex justify-between items-center mb-4">
          <div>
            <h1 className="text-xl font-bold text-slate-800">Validar Yapes (S/ 50)</h1>
            <p className="text-xs text-slate-500">Yape receptor: 917 668 184</p>
          </div>
          <button
            onClick={() => cargarPendientes()}
            className="text-xs bg-white border border-slate-200 px-3 py-1.5 rounded-lg shadow-sm font-medium"
          >
            ↻ Actualizar
          </button>
        </div>

        {pendientes.length === 0 ? (
          <div className="bg-white rounded-2xl p-8 text-center shadow-sm">
            <p className="text-slate-600 font-medium">No hay restaurantes pendientes por aprobar.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {pendientes.map((rest) => (
              <div key={rest.id} className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200">
                <div className="flex justify-between items-start mb-2">
                  <div>
                    <h2 className="font-bold text-slate-800 text-base">{rest.nombre}</h2>
                    <p className="text-xs text-slate-500">{rest.email}</p>
                    <p className="text-xs text-slate-600 mt-0.5">📱 WhatsApp: {rest.whatsapp || 'No indicó'}</p>
                  </div>
                  <div className="bg-purple-100 border border-purple-200 text-purple-800 px-3 py-1.5 rounded-xl text-center">
                    <span className="block text-[10px] uppercase font-semibold">Cód. Yape</span>
                    <span className="text-lg font-extrabold tracking-widest">{rest.codigo_seguridad_yape}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 mt-3 pt-3 border-t border-slate-100">
                  <button
                    onClick={() => gestionarRestaurante(rest, 'rechazar')}
                    className="py-2 rounded-xl border border-red-200 text-red-600 text-sm font-semibold hover:bg-red-50"
                  >
                    ✕ Rechazar
                  </button>
                  <button
                    onClick={() => gestionarRestaurante(rest, 'aprobar')}
                    className="py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
                  >
                    ✓ Aprobar y Avisar
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}