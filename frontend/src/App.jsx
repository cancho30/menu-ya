import { useState, useEffect, useRef } from 'react';
import ComensalesView from './components/ComensalesView';
import AdminAprobaciones from './components/AdminAprobaciones';
import {
  Utensils, PlusCircle, TrendingUp, Navigation, User, Store,
  LogOut, CheckCircle2, CreditCard, ShieldCheck, Clock, ArrowRight, Lock
} from 'lucide-react';
import L from 'leaflet';

const API_BASE = import.meta.env.VITE_API_URL || 'https://menu-ya-production.up.railway.app/api';

const DATOS_RESPALDO = [
  {
    id: 1,
    nombre: "Restaurante Tradición Huamanguina",
    direccion: "Jr. Asamblea 245, Huamanga",
    zona: "Centro Histórico",
    whatsapp: "51966111222",
    horario: "12:00 PM - 3:30 PM",
    lat: -13.1605,
    lng: -74.2248,
    entrada: "Sopa de quinua / Ensalada fresca",
    fondo: "Arroz con pollo + Papa a la huancaína",
    bebida: "Refresco de cebada",
    precio: 10.00,
    disponible: true,
    promocionado: true,
    acepta_delivery: true,
    metodos_pago: "Yape / Plin / Efectivo",
    actualizado: "Hoy, 11:30 AM"
  },
  {
    id: 2,
    nombre: "Sabores de San Cristóbal",
    direccion: "Portal Independencia 64 (Plaza Mayor)",
    zona: "Centro Histórico",
    whatsapp: "51966333444",
    horario: "12:15 PM - 4:00 PM",
    lat: -13.1635,
    lng: -74.2230,
    entrada: "Tequeños con guacamole",
    fondo: "Trucha frita con papas doradas y ensalada",
    bebida: "Chicha morada",
    precio: 14.00,
    disponible: true,
    promocionado: true,
    acepta_delivery: true,
    metodos_pago: "Yape / Plin / Efectivo",
    actualizado: "Hoy, 11:45 AM"
  },
  {
    id: 3,
    nombre: "Menú Universitario El Buen Gusto",
    direccion: "Av. Independencia 310 (Cerca a UNSCH)",
    zona: "UNSCH / Ciudad Univ.",
    whatsapp: "51966555666",
    horario: "11:45 AM - 3:00 PM",
    lat: -13.1512,
    lng: -74.2215,
    entrada: "Sopa de casa",
    fondo: "Tallarines rojos con presa de pollo",
    bebida: "Refresco de maracuyá",
    precio: 8.00,
    disponible: true,
    promocionado: false,
    acepta_delivery: true,
    metodos_pago: "Yape / Efectivo",
    actualizado: "Hoy, 11:10 AM"
  }
];

function calcularDistanciaKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

export default function App() {
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')) {
    return <AdminAprobaciones />;
  }

  const [usuario, setUsuario] = useState(() => {
    const guardado = localStorage.getItem('menuya_usuario');
    return guardado ? JSON.parse(guardado) : null;
  });

  const [modoAuth, setModoAuth] = useState('login');
  const [nodoSeleccionado, setNodoSeleccionado] = useState('cliente');
  const [authForm, setAuthForm] = useState({
    nombre: '',
    email: '',
    whatsapp: '',
    password: '',
    metodo_pago: 'Yape',
    codigo_operacion: ''
  });
  const [authError, setAuthError] = useState('');
  const [registroPendiente, setRegistroPendiente] = useState(null);
  const [enviandoAuth, setEnviandoAuth] = useState(false);

  const [vista, setVista] = useState('comensal');
  const [menus, setMenus] = useState(DATOS_RESPALDO);
  const [ubicacion, setUbicacion] = useState({ lat: -13.1631, lng: -74.2236 });

  const [formMenu, setFormMenu] = useState({
    nombre: '',
    direccion: '',
    zona: 'UNSCH / Ciudad Univ.',
    whatsapp: '',
    horario: '12:00 PM - 3:30 PM',
    entrada: '',
    fondo: '',
    bebida: '',
    precio: '',
    promocionado: false
  });

  const mapRef = useRef(null);
  const mapInstance = useRef(null);
  const markersLayer = useRef(null);

  // Acceso en Modo Demo (Solo exploración, sin permisos para pedir ni guardar favoritos)
  const ingresarComoComensalDemo = () => {
    const comensalDemo = {
      id: 0,
      nombre: 'Comensal Demo (Solo Vista)',
      email: 'demo@menuya.pe',
      rol: 'cliente',
      suscripcion_pagada: false,
      es_demo: true
    };
    localStorage.setItem('menuya_usuario', JSON.stringify(comensalDemo));
    setUsuario(comensalDemo);
  };

  // Redirige desde Modo Demo hacia el formulario de registro gratuito de Cliente
  const irARegistroCliente = () => {
    localStorage.removeItem('menuya_usuario');
    setUsuario(null);
    setModoAuth('registro');
    setNodoSeleccionado('cliente');
    setAuthError('');
  };

  useEffect(() => {
    if (usuario) {
      setVista(usuario.rol === 'restaurante' ? 'restaurante' : 'comensal');
      if (usuario.rol === 'restaurante') {
        setFormMenu(prev => ({
          ...prev,
          nombre: usuario.nombre,
          whatsapp: usuario.whatsapp ? String(usuario.whatsapp).replace(/^51/, '') : prev.whatsapp
        }));
      }
    }
  }, [usuario]);

  useEffect(() => {
    if (!usuario) return;
    fetch(`${API_BASE}/menus`)
      .then(res => res.ok ? res.json() : Promise.reject())
      .then(data => {
        if (data.length > 0) {
          setMenus(data.map(m => ({
            ...m,
            lat: Number(m.lat),
            lng: Number(m.lng),
            precio: Number(m.precio),
            disponible: m.disponible !== undefined ? Boolean(m.disponible) : true,
            promocionado: Boolean(m.promocionado),
            actualizado: 'Actualizado hoy'
          })));
        }
      })
      .catch(() => console.log('Usando datos locales de respaldo'));
  }, [usuario]);

  useEffect(() => {
    if (usuario && vista === 'comensal' && mapRef.current && !mapInstance.current) {
      mapInstance.current = L.map(mapRef.current).setView([ubicacion.lat, ubicacion.lng], 15);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap'
      }).addTo(mapInstance.current);
      markersLayer.current = L.layerGroup().addTo(mapInstance.current);
    }
    return () => {
      if (mapInstance.current) {
        mapInstance.current.remove();
        mapInstance.current = null;
      }
    };
  }, [usuario, vista]);

  const menusConDistancia = menus.map(m => ({
    ...m,
    distancia: calcularDistanciaKm(ubicacion.lat, ubicacion.lng, m.lat, m.lng)
  }));

  useEffect(() => {
    if (!mapInstance.current || !markersLayer.current) return;
    markersLayer.current.clearLayers();
    menusConDistancia.forEach(m => {
      if (m.lat && m.lng) {
        L.marker([m.lat, m.lng])
          .addTo(markersLayer.current)
          .bindPopup(`<b>${m.nombre}</b><br>${m.fondo} - <b>S/ ${Number(m.precio).toFixed(2)}</b>`);
      }
    });
  }, [menusConDistancia, vista]);

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');

    if (modoAuth === 'registro') {
      if (nodoSeleccionado === 'restaurante') {
        if (!/^\d{3}$/.test(authForm.codigo_operacion.trim())) {
          setAuthError('Ingresa exactamente los 3 dígitos numéricos del Código de Seguridad que aparece en tu comprobante Yape.');
          return;
        }
        if (authForm.whatsapp.replace(/\D/g, '').length < 9) {
          setAuthError('Ingresa tu número de WhatsApp de 9 dígitos para avisarte cuando tu cuenta sea aprobada.');
          return;
        }
      }

      setEnviandoAuth(true);
      try {
        const res = await fetch(`${API_BASE}/registro`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...authForm,
            codigo_seguridad_yape: nodoSeleccionado === 'restaurante' ? authForm.codigo_operacion.trim() : null,
            rol: nodoSeleccionado
          })
        });
        const data = await res.json();
        if (!res.ok) {
          setEnviandoAuth(false);
          return setAuthError(data.error || 'Error al registrar');
        }

        if (nodoSeleccionado === 'restaurante' || data.estado === 'pendiente') {
          setRegistroPendiente({
            nombre: authForm.nombre,
            codigoYape: authForm.codigo_operacion.trim(),
            whatsapp: authForm.whatsapp
          });
          setEnviandoAuth(false);
          return;
        }

        localStorage.setItem('menuya_usuario', JSON.stringify(data.usuario));
        setUsuario(data.usuario);
      } catch {
        setAuthError('No se pudo conectar con el servidor. Verifica tu conexión e inténtalo de nuevo.');
      } finally {
        setEnviandoAuth(false);
      }
    } else {
      setEnviandoAuth(true);
      try {
        const res = await fetch(`${API_BASE}/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: authForm.email, password: authForm.password })
        });
        const data = await res.json();
        if (!res.ok) {
          setEnviandoAuth(false);
          return setAuthError(data.error || 'Credenciales inválidas');
        }

        localStorage.setItem('menuya_usuario', JSON.stringify(data.usuario));
        setUsuario(data.usuario);
      } catch {
        setAuthError('No se pudo verificar tus credenciales. Intenta nuevamente.');
      } finally {
        setEnviandoAuth(false);
      }
    }
  };

  const cerrarSesion = () => {
    localStorage.removeItem('menuya_usuario');
    setUsuario(null);
    setRegistroPendiente(null);
    setAuthForm({ nombre: '', email: '', whatsapp: '', password: '', metodo_pago: 'Yape', codigo_operacion: '' });
    setAuthError('');
  };

  const centrarMapaEnGps = () => {
    if (!navigator.geolocation) return alert('GPS no disponible');
    navigator.geolocation.getCurrentPosition(
      pos => {
        const nuevaUbi = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUbicacion(nuevaUbi);
        if (mapInstance.current) mapInstance.current.setView([nuevaUbi.lat, nuevaUbi.lng], 16);
      },
      () => alert('Usando ubicación central: Plaza Mayor de Huamanga')
    );
  };

  const handlePublicarMenu = async (e) => {
    e.preventDefault();
    const nuevoMenu = {
      id: Date.now(),
      nombre: formMenu.nombre,
      direccion: formMenu.direccion,
      zona: formMenu.zona,
      whatsapp: '51' + formMenu.whatsapp.replace(/\D/g, ''),
      horario: formMenu.horario,
      lat: -13.1631 + (Math.random() - 0.5) * 0.01,
      lng: -74.2236 + (Math.random() - 0.5) * 0.01,
      entrada: formMenu.entrada,
      fondo: formMenu.fondo,
      bebida: formMenu.bebida,
      precio: parseFloat(formMenu.precio),
      disponible: true,
      promocionado: formMenu.promocionado,
      acepta_delivery: true,
      metodos_pago: 'Yape / Plin / Efectivo',
      actualizado: 'Hace un momento'
    };

    try {
      await fetch(`${API_BASE}/menus`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nuevoMenu)
      });
    } catch (_) {}

    setMenus([nuevoMenu, ...menus]);
    setFormMenu({ ...formMenu, entrada: '', fondo: '', bebida: '', precio: '', promocionado: false });
    setVista('comensal');
  };

  // ==================== PANTALLA 1: ACCESO DEMO LIMITADO + REGISTRO COMPLETO ====================
  if (!usuario) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-orange-50 via-white to-amber-50 flex flex-col justify-center p-4">
        <div className="max-w-4xl w-full mx-auto grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
          
          <div className="space-y-4 p-2">
            <div className="inline-flex items-center gap-2 bg-orange-100 text-orange-700 px-3 py-1 rounded-full text-xs font-bold">
              <Utensils className="w-4 h-4" /> Plataforma Local • Huamanga, Ayacucho
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 leading-tight">
              Encuentra y compara los <span className="text-orange-600">menús del día</span> cerca de ti.
            </h1>
            <p className="text-sm text-slate-600">
              Conectamos a comensales de la zona urbana de Huamanga con restaurantes locales que publican su oferta diaria actualizada.
            </p>

            {/* VISTA PREVIA EN MODO DEMO (CON RESTRICCIÓN DE PEDIDOS) */}
            <div className="bg-emerald-600 text-white p-4 rounded-2xl shadow-md space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide bg-emerald-700 px-2.5 py-0.5 rounded-full">
                  <User className="w-3.5 h-3.5" /> Explorar Catálogo
                </span>
                <span className="text-[11px] font-bold bg-amber-300 text-slate-900 px-2 py-0.5 rounded">
                  MODO DEMO • SOLO LECTURA
                </span>
              </div>
              <p className="text-xs text-emerald-50">
                Revisa precios, platos y mapa sin registrarte. <strong>Para realizar pedidos por WhatsApp o guardar favoritos debes crear tu cuenta gratis.</strong>
              </p>
              <button
                type="button"
                onClick={ingresarComoComensalDemo}
                className="w-full bg-white hover:bg-emerald-50 text-emerald-800 font-extrabold py-2.5 px-4 rounded-xl shadow-sm transition text-sm flex items-center justify-center gap-2"
              >
                Explorar Menús (Cuenta Demo) <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm">
                <div className="flex items-center gap-2 font-bold text-slate-800 text-sm mb-1">
                  <User className="w-4 h-4 text-emerald-600" /> Nodo Comensal
                </div>
                <p className="text-xs text-slate-500">Registro <strong>100% gratuito</strong>. Desbloquea pedidos por WhatsApp y favoritos.</p>
              </div>
              <div className="bg-white p-3.5 rounded-xl border border-amber-300 shadow-sm">
                <div className="flex items-center gap-2 font-bold text-slate-800 text-sm mb-1">
                  <Store className="w-4 h-4 text-orange-600" /> Nodo Restaurante
                </div>
                <p className="text-xs text-slate-500">Suscripción de <strong>S/ 50.00/mes</strong>. Publica tu menú diario y destaca ofertas.</p>
              </div>
            </div>
          </div>

          <div className="bg-white p-6 rounded-2xl shadow-lg border border-slate-200">
            {registroPendiente ? (
              <div className="text-center space-y-4 py-4">
                <div className="w-14 h-14 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center mx-auto">
                  <Clock className="w-8 h-8" />
                </div>
                <h2 className="text-xl font-extrabold text-slate-900">¡Registro Recibido!</h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Hemos recibido la solicitud de <strong>{registroPendiente.nombre}</strong> con el Código de Seguridad Yape{' '}
                  <span className="font-extrabold text-purple-700 bg-purple-100 px-2 py-0.5 rounded">
                    {registroPendiente.codigoYape}
                  </span>.
                </p>
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900">
                  El administrador está verificando tu Yape de <strong>S/ 50.00</strong>. En pocos minutos recibirás un mensaje a tu WhatsApp (<strong>{registroPendiente.whatsapp}</strong>) confirmando la activación.
                </div>
                <div className="flex flex-col gap-2 pt-2">
                  <a
                    href={`https://wa.me/51917668184?text=${encodeURIComponent(`Hola, acabo de registrar mi restaurante "${registroPendiente.nombre}" en Menú Ya con código Yape ${registroPendiente.codigoYape}.`)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 rounded-xl text-xs transition"
                  >
                    Avisar por WhatsApp al Administrador
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setRegistroPendiente(null);
                      setModoAuth('login');
                    }}
                    className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2 rounded-xl text-xs transition"
                  >
                    Volver a Iniciar Sesión
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 bg-slate-100 p-1 rounded-xl mb-5 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => { setModoAuth('login'); setAuthError(''); }}
                    className={`py-2 rounded-lg transition ${modoAuth === 'login' ? 'bg-white text-orange-600 shadow' : 'text-slate-600'}`}
                  >
                    Iniciar Sesión
                  </button>
                  <button
                    type="button"
                    onClick={() => { setModoAuth('registro'); setAuthError(''); }}
                    className={`py-2 rounded-lg transition ${modoAuth === 'registro' ? 'bg-white text-orange-600 shadow' : 'text-slate-600'}`}
                  >
                    Crear Cuenta
                  </button>
                </div>

                {modoAuth === 'registro' && (
                  <div className="mb-4">
                    <label className="block text-xs font-bold text-slate-700 mb-2">Selecciona tu tipo de cuenta (Nodo):</label>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => { setNodoSeleccionado('cliente'); setAuthError(''); }}
                        className={`p-3 rounded-xl border text-left transition ${
                          nodoSeleccionado === 'cliente'
                            ? 'border-emerald-600 bg-emerald-50 ring-1 ring-emerald-500'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <User className="w-4 h-4 text-emerald-600" />
                          <span className="text-[10px] font-bold bg-emerald-200 text-emerald-900 px-1.5 py-0.5 rounded">GRATIS</span>
                        </div>
                        <div className="text-xs font-bold text-slate-900">Soy Cliente</div>
                        <div className="text-[11px] text-slate-500">Pedir y guardar favoritos</div>
                      </button>

                      <button
                        type="button"
                        onClick={() => { setNodoSeleccionado('restaurante'); setAuthError(''); }}
                        className={`p-3 rounded-xl border text-left transition ${
                          nodoSeleccionado === 'restaurante'
                            ? 'border-orange-600 bg-orange-50 ring-1 ring-orange-500'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <Store className="w-4 h-4 text-orange-600" />
                          <span className="text-[10px] font-bold bg-orange-200 text-orange-900 px-1.5 py-0.5 rounded">S/ 50/MES</span>
                        </div>
                        <div className="text-xs font-bold text-slate-900">Soy Restaurante</div>
                        <div className="text-[11px] text-slate-500">Publicar oferta diaria</div>
                      </button>
                    </div>
                  </div>
                )}

                {authError && (
                  <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg">
                    {authError}
                  </div>
                )}

                <form onSubmit={handleAuthSubmit} className="space-y-3.5">
                  {modoAuth === 'registro' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {nodoSeleccionado === 'restaurante' ? 'Nombre del Restaurante *' : 'Tu Nombre Completo *'}
                      </label>
                      <input
                        type="text"
                        required
                        placeholder={nodoSeleccionado === 'restaurante' ? 'Ej. El Rincón Huamanguino' : 'Ej. Juan Pérez'}
                        value={authForm.nombre}
                        onChange={e => setAuthForm({ ...authForm, nombre: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-orange-500"
                      />
                    </div>
                  )}

                  {modoAuth === 'registro' && nodoSeleccionado === 'restaurante' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        WhatsApp del Restaurante (para confirmación) *
                      </label>
                      <input
                        type="tel"
                        required
                        maxLength={9}
                        placeholder="Ej. 966123456"
                        value={authForm.whatsapp}
                        onChange={e => setAuthForm({ ...authForm, whatsapp: e.target.value.replace(/\D/g, '').slice(0, 9) })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-orange-500"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Correo Electrónico *</label>
                    <input
                      type="email"
                      required
                      placeholder="correo@ejemplo.com"
                      value={authForm.email}
                      onChange={e => setAuthForm({ ...authForm, email: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-orange-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Contraseña *</label>
                    <input
                      type="password"
                      required
                      placeholder="••••••••"
                      value={authForm.password}
                      onChange={e => setAuthForm({ ...authForm, password: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-orange-500"
                    />
                  </div>

                  {modoAuth === 'registro' && nodoSeleccionado === 'restaurante' && (
                    <div className="p-4 bg-gradient-to-br from-purple-50 via-amber-50 to-orange-50 border border-amber-300 rounded-xl space-y-3 shadow-inner">
                      <div className="flex items-center justify-between border-b border-amber-200/80 pb-2">
                        <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                          <CreditCard className="w-4 h-4 text-purple-600" /> Suscripción Mensual
                        </span>
                        <span className="bg-orange-600 text-white text-xs font-extrabold px-2.5 py-0.5 rounded-full shadow-sm">
                          S/ 50.00
                        </span>
                      </div>

                      <div className="bg-white p-3 rounded-xl border border-slate-200 flex flex-col sm:flex-row items-center gap-3.5 shadow-sm">
                        <div className="p-1.5 bg-white border-2 border-purple-500 rounded-xl shrink-0">
                          <img
                            src="/yape-qr.jpeg"
                            alt="QR Yape Plin Carlos Cancho"
                            className="w-24 h-24 rounded-lg object-contain"
                          />
                        </div>

                        <div className="text-center sm:text-left space-y-1 flex-1">
                          <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider bg-purple-100 text-purple-800 px-2 py-0.5 rounded">
                            Escanea con Yape o Plin
                          </div>
                          <p className="text-xs text-slate-700">
                            Titular: <strong className="text-slate-900">Carlos Cancho</strong>
                          </p>
                          <div className="flex items-center justify-center sm:justify-start gap-2">
                            <span className="text-sm font-extrabold text-purple-700 tracking-wide">
                              917 668 184
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText('917668184');
                                alert('Número 917668184 copiado al portapapeles');
                              }}
                              className="text-[10px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 px-2 py-0.5 rounded border border-slate-300 transition"
                            >
                              Copiar
                            </button>
                          </div>
                          <p className="text-[10px] text-slate-500 leading-tight">
                            Yapea <strong>S/ 50.00</strong> e ingresa los <strong>3 dígitos del Código de Seguridad</strong> de tu comprobante.
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <select
                          value={authForm.metodo_pago}
                          onChange={e => setAuthForm({ ...authForm, metodo_pago: e.target.value })}
                          className="px-2.5 py-2 bg-white border border-amber-300 rounded-lg text-xs font-semibold text-slate-700 focus:outline-none focus:border-orange-500"
                        >
                          <option value="Yape">Yape (917668184)</option>
                          <option value="Plin">Plin (917668184)</option>
                        </select>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={3}
                          required
                          placeholder="Cód. Seguridad (3 dígitos)"
                          value={authForm.codigo_operacion}
                          onChange={e => setAuthForm({ ...authForm, codigo_operacion: e.target.value.replace(/\D/g, '').slice(0, 3) })}
                          className="px-2.5 py-2 bg-white border border-purple-400 rounded-lg text-xs font-extrabold tracking-widest text-center text-purple-900 focus:outline-none focus:border-purple-600"
                        />
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={enviandoAuth}
                    className="w-full bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white font-bold py-2.5 rounded-xl shadow transition text-sm"
                  >
                    {enviandoAuth
                      ? 'Procesando...'
                      : modoAuth === 'login'
                        ? 'Iniciar Sesión'
                        : nodoSeleccionado === 'restaurante'
                          ? 'Enviar Comprobante Yape y Registrarme'
                          : 'Registrarme Gratis e Ingresar'}
                  </button>
                </form>

                <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-500 text-center">
                  <button
                    type="button"
                    onClick={ingresarComoComensalDemo}
                    className="text-emerald-700 font-bold hover:underline"
                  >
                    Ver menús sin registrarme (Cuenta Demo con acceso limitado) →
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ==================== PANTALLA 2: APLICACIÓN PRINCIPAL (SEGÚN NODO) ====================
  const totalLocales = menus.length;
  const totalPromos = menus.filter(m => m.promocionado).length;
  const ingresoMensual = (totalLocales * 50) + (totalPromos * 15);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      <header className="bg-orange-600 text-white shadow-md sticky top-0 z-50">
        <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap justify-between items-center gap-2">
          <div className="flex items-center gap-2">
            <Utensils className="w-6 h-6" />
            <div>
              <h1 className="text-lg font-bold leading-none">Menú Ya</h1>
              <span className="text-[11px] text-orange-100">
                {usuario.es_demo
                  ? 'Modo Demo (Solo lectura • Regístrate gratis para pedir)'
                  : `Hola, ${usuario.nombre} (${usuario.rol === 'restaurante' ? 'Restaurante Suscrito' : 'Comensal Verificado'})`}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs font-semibold">
            {usuario.es_demo && (
              <button
                onClick={irARegistroCliente}
                className="bg-emerald-500 hover:bg-emerald-600 text-white px-3 py-1.5 rounded-lg shadow transition"
              >
                Registrarme Gratis
              </button>
            )}

            {usuario.rol === 'restaurante' && (
              <>
                <button
                  onClick={() => setVista('restaurante')}
                  className={`px-3 py-1.5 rounded-lg transition flex items-center gap-1 ${vista === 'restaurante' ? 'bg-white text-orange-600 shadow' : 'bg-orange-700 hover:bg-orange-800'}`}
                >
                  <PlusCircle className="w-3.5 h-3.5" /> Mi Panel
                </button>
                <button
                  onClick={() => setVista('comensal')}
                  className={`px-3 py-1.5 rounded-lg transition ${vista === 'comensal' ? 'bg-white text-orange-600 shadow' : 'bg-orange-700 hover:bg-orange-800'}`}
                >
                  Ver Catálogo
                </button>
              </>
            )}

            <button
              onClick={cerrarSesion}
              title="Salir"
              className="bg-slate-900/30 hover:bg-slate-900/50 text-white px-2.5 py-1.5 rounded-lg flex items-center gap-1"
            >
              <LogOut className="w-3.5 h-3.5" /> {usuario.es_demo ? 'Salir Demo' : 'Salir'}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto p-4">
        {vista === 'comensal' ? (
          <div className="space-y-4">
            {/* AVISO DE RESTRICCIÓN CUANDO SE USA LA CUENTA DEMO */}
            {usuario.es_demo && (
              <div className="bg-amber-50 border border-amber-300 p-3.5 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                <div className="flex items-start gap-2.5 text-amber-950">
                  <Lock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="block text-sm">Estás navegando en Modo Demo (Solo lectura)</strong>
                    <span>Puedes explorar precios, platos y el mapa en tiempo real, pero para <strong>realizar pedidos por WhatsApp o guardar favoritos</strong> necesitas crear tu cuenta gratuita.</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={irARegistroCliente}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3.5 py-2 rounded-xl shrink-0 transition"
                >
                  Crear Cuenta Gratis
                </button>
              </div>
            )}

            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
              <div>
                <h2 className="font-bold text-slate-900">¿Qué vas a almorzar hoy en Huamanga?</h2>
                <p className="text-xs text-slate-500">Filtra por zona, precio y verifica disponibilidad en tiempo real.</p>
              </div>
              <button onClick={centrarMapaEnGps} className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium px-3 py-2 rounded-xl flex items-center gap-1.5">
                <Navigation className="w-3.5 h-3.5" /> Centrar mapa en mi GPS
              </button>
            </div>

            <div className="bg-white p-2 rounded-2xl border border-slate-200 shadow-sm">
              <div ref={mapRef} className="h-60 w-full rounded-xl z-0" />
            </div>

            <ComensalesView
              menus={menusConDistancia}
              esDemo={Boolean(usuario.es_demo)}
              onSolicitarRegistro={irARegistroCliente}
            />
          </div>
        ) : (
          /* ==================== PANEL EXCLUSIVO NODO RESTAURANTE ==================== */
          <div className="space-y-5">
            <div className="bg-emerald-50 border border-emerald-200 p-3.5 rounded-xl flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 text-emerald-900">
                <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                <span>
                  <strong>Suscripción Mensual Activa (S/ 50.00 pagados):</strong> Tu local está habilitado para publicar menús diarios en Huamanga.
                </span>
              </div>
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            </div>

            {menus.filter(m => m.nombre === formMenu.nombre).length > 0 && (
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-2.5">
                <h3 className="text-sm font-bold text-slate-900">Control en vivo de tus menús publicados</h3>
                <div className="divide-y divide-slate-100">
                  {menus.filter(m => m.nombre === formMenu.nombre).map(item => (
                    <div key={item.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-bold text-slate-800">{item.entrada} + {item.fondo}</p>
                        <p className="text-slate-500">S/ {Number(item.precio).toFixed(2)} • {item.zona || 'Huamanga'}</p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const nuevoEstado = !item.disponible;
                          setMenus(prev => prev.map(m => m.id === item.id ? { ...m, disponible: nuevoEstado } : m));
                          try {
                            await fetch(`${API_BASE}/menus/${item.id}/estado`, {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ disponible: nuevoEstado })
                            });
                          } catch (_) {}
                        }}
                        className={`px-3 py-1.5 rounded-lg font-bold transition ${
                          item.disponible
                            ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                            : 'bg-red-100 text-red-700 hover:bg-red-200'
                        }`}
                      >
                        {item.disponible ? '● Disponible (Tocar para agotar)' : '● Agotado (Reactivar)'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h2 className="text-lg font-bold text-slate-900">Publicar Menú del Día</h2>
                {menus.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const ultimo = menus.find(m => m.nombre === formMenu.nombre) || menus[0];
                      setFormMenu(prev => ({
                        ...prev,
                        direccion: ultimo.direccion || prev.direccion,
                        whatsapp: String(ultimo.whatsapp || '').replace(/^51/, '') || prev.whatsapp,
                        zona: ultimo.zona || prev.zona,
                        entrada: ultimo.entrada || '',
                        fondo: ultimo.fondo || '',
                        bebida: ultimo.bebida || '',
                        precio: ultimo.precio || ''
                      }));
                    }}
                    className="text-xs font-bold bg-orange-100 text-orange-700 hover:bg-orange-200 px-3 py-1.5 rounded-lg transition"
                  >
                    ⚡ Repetir menú anterior (1 clic)
                  </button>
                )}
              </div>

              <form onSubmit={handlePublicarMenu} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <input required placeholder="Nombre del Restaurante *" value={formMenu.nombre} onChange={e => setFormMenu({ ...formMenu, nombre: e.target.value })} className="px-3 py-2 border rounded-lg text-sm" />
                  <input required placeholder="WhatsApp (ej. 966123456) *" value={formMenu.whatsapp} onChange={e => setFormMenu({ ...formMenu, whatsapp: e.target.value })} className="px-3 py-2 border rounded-lg text-sm" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <input required placeholder="Dirección en Huamanga *" value={formMenu.direccion} onChange={e => setFormMenu({ ...formMenu, direccion: e.target.value })} className="px-3 py-2 border rounded-lg text-sm" />
                  <select value={formMenu.zona} onChange={e => setFormMenu({ ...formMenu, zona: e.target.value })} className="px-3 py-2 border rounded-lg text-sm bg-white">
                    <option value="UNSCH / Ciudad Univ.">UNSCH / Ciudad Univ.</option>
                    <option value="Centro Histórico">Centro Histórico</option>
                    <option value="San Juan Bautista">San Juan Bautista</option>
                    <option value="Jesús Nazareno">Jesús Nazareno</option>
                    <option value="Carmen Alto">Carmen Alto</option>
                  </select>
                  <input placeholder="Horario de atención" value={formMenu.horario} onChange={e => setFormMenu({ ...formMenu, horario: e.target.value })} className="px-3 py-2 border rounded-lg text-sm" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-orange-50 p-3 rounded-lg border border-orange-200">
                  <input required placeholder="Entrada *" value={formMenu.entrada} onChange={e => setFormMenu({ ...formMenu, entrada: e.target.value })} className="px-3 py-2 border bg-white rounded-lg text-sm" />
                  <input required placeholder="Plato de Fondo *" value={formMenu.fondo} onChange={e => setFormMenu({ ...formMenu, fondo: e.target.value })} className="px-3 py-2 border bg-white rounded-lg text-sm" />
                  <input placeholder="Bebida (opcional)" value={formMenu.bebida} onChange={e => setFormMenu({ ...formMenu, bebida: e.target.value })} className="px-3 py-2 border bg-white rounded-lg text-sm" />
                  <input required type="number" step="0.50" placeholder="Precio S/ *" value={formMenu.precio} onChange={e => setFormMenu({ ...formMenu, precio: e.target.value })} className="px-3 py-2 border bg-white rounded-lg text-sm" />
                </div>
                <label className="flex items-start gap-3 p-3 bg-amber-50 border border-amber-300 rounded-lg cursor-pointer text-xs">
                  <input type="checkbox" checked={formMenu.promocionado} onChange={e => setFormMenu({ ...formMenu, promocionado: e.target.checked })} className="mt-0.5 h-4 w-4" />
                  <span>
                    <strong className="text-amber-900 block">⭐ Destacado del día (+ S/ 15.00 por publicación)</strong>
                    Aparece fijado en el carrusel superior "Menú Recomendado" durante la hora punta (12:00 m. – 2:00 p. m.).
                  </span>
                </label>
                <button type="submit" className="w-full bg-orange-600 hover:bg-orange-700 text-white font-bold py-2.5 rounded-lg shadow">
                  Publicar Menú Ahora
                </button>
              </form>
            </div>

            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col sm:flex-row items-center gap-4">
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent('https://menu-ya-eta.vercel.app')}`}
                alt="QR Menú Ya para mesas"
                className="w-28 h-28 rounded-xl border border-slate-200 p-1.5 shrink-0"
              />
              <div className="space-y-1.5 text-center sm:text-left">
                <span className="inline-block bg-purple-100 text-purple-800 text-[10px] font-bold px-2 py-0.5 rounded uppercase">
                  Kit QR para tus mesas
                </span>
                <h3 className="font-bold text-slate-900 text-sm">Fideliza a tus comensales con instalación directa</h3>
                <p className="text-xs text-slate-600">
                  Imprime este código QR y colócalo en las mesas de <strong>{formMenu.nombre || 'tu restaurante'}</strong>. Tus clientes podrán instalar <strong>Menú Ya</strong> en su celular con un toque y ver tu menú diario sin esperar carta física.
                </p>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="mt-1 inline-flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-3 py-1.5 rounded-lg"
                >
                  🖨️ Imprimir cartel QR para mesa
                </button>
              </div>
            </div>

            <div className="bg-slate-900 text-slate-200 p-4 rounded-xl text-xs flex flex-wrap justify-between items-center gap-4">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-emerald-400" />
                <div>
                  <span className="text-slate-400 block">Proyección SOM (Meta: 15 locales):</span>
                  <strong className="text-sm text-white">{totalLocales} locales activos • {totalPromos} destacados</strong>
                </div>
              </div>
              <div>
                <span className="text-slate-400 block">Ingreso Bruto Mensual:</span>
                <strong className="text-base text-emerald-400">S/ {ingresoMensual.toFixed(2)}</strong>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}