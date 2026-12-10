import React, { useState, useEffect, useMemo } from 'react';

const ZONAS = [
  'Todas',
  'Cerca de mí (GPS)',
  'UNSCH / Ciudad Univ.',
  'Centro Histórico',
  'San Juan Bautista',
  'Jesús Nazareno',
  'Carmen Alto'
];

const PRESUPUESTOS = [
  { label: 'Todos los precios', max: Infinity },
  { label: 'Hasta S/ 8.00', max: 8 },
  { label: 'Hasta S/ 10.00', max: 10 },
  { label: 'Ejecutivo (S/ 12+)', min: 12, max: Infinity }
];

function calcularDistanciaMetros(lat1, lon1, lat2, lon2) {
  if (!lat1 || !lon1 || !lat2 || !lon2) return null;
  const R = 6371e3;
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export default function ComensalesView({ menus = [], esDemo = false, onSolicitarRegistro }) {
  const [busqueda, setBusqueda] = useState('');
  const [zonaActiva, setZonaActiva] = useState('Todas');
  const [presupuestoIdx, setPresupuestoIdx] = useState(0);
  const [soloDisponibles, setSoloDisponibles] = useState(false);
  const [ubicacionUsuario, setUbicacionUsuario] = useState(null);
  const [eventoInstalacionPWA, setEventoInstalacionPWA] = useState(null);
  const [mostrarAvisoRegistro, setMostrarAvisoRegistro] = useState(false);

  const [favoritos, setFavoritos] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('menuya_favoritos') || '[]');
    } catch {
      return [];
    }
  });

  // Modal de pedido por WhatsApp
  const [menuSeleccionado, setMenuSeleccionado] = useState(null);
  const [cantidad, setCantidad] = useState(1);
  const [modalidad, setModalidad] = useState('Para llevar');
  const [direccionEntrega, setDireccionEntrega] = useState('');
  const [metodoPago, setMetodoPago] = useState('Yape');

  // Protector para acciones restringidas en Cuenta Demo
  const verificarPermisoAccion = (accionEjecutar) => {
    if (esDemo) {
      setMostrarAvisoRegistro(true);
      return;
    }
    accionEjecutar();
  };

  // Capturar evento de instalación PWA cuando el navegador lo disponga
  useEffect(() => {
    const manejarAntesDeInstalar = (e) => {
      e.preventDefault();
      setEventoInstalacionPWA(e);
    };
    window.addEventListener('beforeinstallprompt', manejarAntesDeInstalar);
    return () => window.removeEventListener('beforeinstallprompt', manejarAntesDeInstalar);
  }, []);

  // Instalar directamente si el navegador lo permite o mostrar instrucciones según dispositivo
  const instalarAppPWA = async () => {
    if (eventoInstalacionPWA) {
      eventoInstalacionPWA.prompt();
      const { outcome } = await eventoInstalacionPWA.userChoice;
      if (outcome === 'accepted') setEventoInstalacionPWA(null);
    } else {
      alert(
        'Para instalar Menú Ya como App:\n\n' +
        '• En Android (Chrome): toca los 3 puntos (⋮) arriba a la derecha → "Instalar aplicación".\n' +
        '• En iPhone (Safari): toca el botón Compartir (↑) → "Agregar a inicio".\n' +
        '• En PC (Chrome): haz clic en el ícono de instalar en la barra de direcciones.'
      );
    }
  };

  const solicitarGPS = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUbicacionUsuario({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setZonaActiva('Cerca de mí (GPS)');
      },
      () => alert('Activa el permiso de ubicación en tu navegador para ordenar por cercanía.')
    );
  };

  const toggleFavorito = (id) => {
    const nuevos = favoritos.includes(id)
      ? favoritos.filter((f) => f !== id)
      : [...favoritos, id];
    setFavoritos(nuevos);
    localStorage.setItem('menuya_favoritos', JSON.stringify(nuevos));
  };

  const menusFiltrados = useMemo(() => {
    const rango = PRESUPUESTOS[presupuestoIdx];
    return menus
      .map((item) => ({
        ...item,
        distancia: ubicacionUsuario
          ? calcularDistanciaMetros(
              ubicacionUsuario.lat,
              ubicacionUsuario.lng,
              Number(item.lat),
              Number(item.lng)
            )
          : null
      }))
      .filter((item) => {
        const texto = `${item.nombre} ${item.entrada} ${item.fondo} ${item.direccion || ''} ${item.zona || ''}`.toLowerCase();
        if (busqueda && !texto.includes(busqueda.toLowerCase())) return false;
        if (soloDisponibles && !item.disponible) return false;
        const precio = Number(item.precio);
        if (rango.min && precio < rango.min) return false;
        if (precio > rango.max) return false;
        if (zonaActiva !== 'Todas' && zonaActiva !== 'Cerca de mí (GPS)') {
          if ((item.zona || 'UNSCH / Ciudad Univ.') !== zonaActiva) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (!esDemo) {
          const favA = favoritos.includes(a.id) ? 0 : 1;
          const favB = favoritos.includes(b.id) ? 0 : 1;
          if (favA !== favB) return favA - favB;
        }
        if (Boolean(a.disponible) !== Boolean(b.disponible)) return a.disponible ? -1 : 1;
        if (Boolean(a.promocionado) !== Boolean(b.promocionado)) return a.promocionado ? -1 : 1;
        if (zonaActiva === 'Cerca de mí (GPS)' && a.distancia !== null && b.distancia !== null) {
          return a.distancia - b.distancia;
        }
        return 0;
      });
  }, [menus, busqueda, zonaActiva, presupuestoIdx, soloDisponibles, ubicacionUsuario, favoritos, esDemo]);

  const enviarPedidoWhatsApp = (e) => {
    e.preventDefault();
    if (esDemo) {
      setMenuSeleccionado(null);
      setMostrarAvisoRegistro(true);
      return;
    }
    if (!menuSeleccionado) return;
    const total = (Number(menuSeleccionado.precio) * cantidad).toFixed(2);
    const extraDireccion = modalidad === 'Delivery' && direccionEntrega ? `\n• Dirección: ${direccionEntrega}` : '';

    const mensaje =
      `Hola *${menuSeleccionado.nombre}*, vi su menú en *Menú Ya Huamanga*:\n` +
      `• *${cantidad}x Menú* (${menuSeleccionado.entrada} + ${menuSeleccionado.fondo})\n` +
      `• Total: *S/ ${total}*\n` +
      `• Modalidad: *${modalidad}*${extraDireccion}\n` +
      `• Pago con: *${metodoPago}*`;

    const tel = String(menuSeleccionado.whatsapp || '').replace(/\D/g, '');
    const numeroFinal = tel.startsWith('51') ? tel : `51${tel}`;
    window.open(`https://wa.me/${numeroFinal}?text=${encodeURIComponent(mensaje)}`, '_blank', 'noopener,noreferrer');
    setMenuSeleccionado(null);
  };

  return (
    <div className="space-y-4 pb-12">
      {/* Banner de Instalación Directa como App (PWA) siempre visible */}
      <div className="bg-slate-900 text-white rounded-2xl p-3.5 flex items-center justify-between gap-3 shadow-md">
        <div className="text-xs">
          <p className="font-bold text-amber-400">📲 Instala / Descarga Menú Ya en tu celular o PC</p>
          <p className="text-slate-300 text-[11px]">Accede directo a los menús del día y platos especiales sin abrir el navegador.</p>
        </div>
        <button
          type="button"
          onClick={instalarAppPWA}
          className="shrink-0 bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold px-3.5 py-2 rounded-xl shadow transition"
        >
          Instalar App
        </button>
      </div>

      {/* Barra de búsqueda y filtros */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar plato (puca picante, caldo, segundo) o restaurante..."
            className="flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm focus:bg-white focus:border-orange-500 focus:outline-none"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={solicitarGPS}
              className="px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition"
            >
              {ubicacionUsuario ? '📍 GPS Activo' : '📍 Cercanía GPS'}
            </button>
            <button
              type="button"
              onClick={() => setSoloDisponibles(!soloDisponibles)}
              className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold border transition ${
                soloDisponibles
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-slate-700 border-slate-300'
              }`}
            >
              Solo disponibles
            </button>
          </div>
        </div>

        {/* Zonas de Huamanga */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          {ZONAS.map((z) => (
            <button
              key={z}
              type="button"
              onClick={() => (z === 'Cerca de mí (GPS)' ? solicitarGPS() : setZonaActiva(z))}
              className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition ${
                zonaActiva === z
                  ? 'bg-orange-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {z}
            </button>
          ))}
        </div>

        {/* Rangos de Presupuesto */}
        <div className="flex gap-2 overflow-x-auto">
          {PRESUPUESTOS.map((p, idx) => (
            <button
              key={p.label}
              type="button"
              onClick={() => setPresupuestoIdx(idx)}
              className={`shrink-0 px-3 py-1 rounded-lg text-xs font-medium border transition ${
                presupuestoIdx === idx
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Franja superior: Destacados del día en hora punta */}
      {menusFiltrados.some((m) => m.promocionado && m.disponible) && (
        <section className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-300 rounded-2xl p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <h3 className="text-xs font-extrabold uppercase tracking-wide text-amber-900">
              ⭐ Destacados del día • Menú Recomendado
            </h3>
            <span className="text-[11px] font-semibold text-orange-700">Hora punta 12:00 m. – 2:00 p. m.</span>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {menusFiltrados
              .filter((m) => m.promocionado && m.disponible)
              .map((dest) => (
                <div
                  key={`dest-${dest.id}`}
                  className="shrink-0 w-64 bg-white rounded-xl border border-amber-300 p-3 shadow-sm flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex justify-between items-start gap-1">
                      <span className="font-bold text-xs text-slate-900 line-clamp-1">{dest.nombre}</span>
                      <span className="text-xs font-extrabold text-orange-600 shrink-0">
                        S/ {Number(dest.precio).toFixed(2)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 line-clamp-1 mt-1">{dest.fondo}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      verificarPermisoAccion(() => {
                        setMenuSeleccionado(dest);
                        setCantidad(1);
                      })
                    }
                    className={`w-full py-1.5 rounded-lg text-white text-[11px] font-bold transition ${
                      esDemo
                        ? 'bg-slate-700 hover:bg-slate-800'
                        : 'bg-orange-600 hover:bg-orange-700'
                    }`}
                  >
                    {esDemo ? '🔒 Regístrate para pedir' : 'Pedir rápido por WhatsApp'}
                  </button>
                </div>
              ))}
          </div>
        </section>
      )}

      {/* Listado de Tarjetas */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {menusFiltrados.map((menu) => {
          const disponible = Boolean(menu.disponible);
          const esFav = !esDemo && favoritos.includes(menu.id);

          return (
            <article
              key={menu.id}
              className={`bg-white rounded-2xl border overflow-hidden shadow-sm flex flex-col justify-between transition ${
                menu.promocionado ? 'border-amber-400 ring-1 ring-amber-300' : 'border-slate-200'
              } ${!disponible ? 'opacity-70' : ''}`}
            >
              <div>
                <div className="relative h-32 bg-gradient-to-r from-orange-500 to-amber-500">
                  {menu.imagen_url && (
                    <img src={menu.imagen_url} alt={menu.fondo} className="w-full h-full object-cover" />
                  )}
                  <span className="absolute top-2.5 left-2.5 bg-slate-900/90 text-white text-sm font-bold px-3 py-1 rounded-xl">
                    S/ {Number(menu.precio).toFixed(2)}
                  </span>

                  {Boolean(menu.promocionado) && (
                    <span className="absolute bottom-2 left-2.5 bg-amber-400 text-slate-950 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-md">
                      ⭐ Recomendado
                    </span>
                  )}

                  <span
                    className={`absolute top-2.5 right-11 text-[11px] font-semibold px-2.5 py-1 rounded-full ${
                      disponible ? 'bg-emerald-500 text-white' : 'bg-slate-700 text-slate-200'
                    }`}
                  >
                    {disponible ? '● Disponible' : '● Agotado'}
                  </span>

                  <button
                    type="button"
                    title={esDemo ? 'Regístrate para guardar favoritos' : 'Guardar en favoritos'}
                    onClick={() => verificarPermisoAccion(() => toggleFavorito(menu.id))}
                    className="absolute top-2 right-2 w-7 h-7 rounded-full bg-white/95 flex items-center justify-center text-sm shadow"
                  >
                    {esFav ? '❤️' : '🤍'}
                  </button>
                </div>

                <div className="p-4 space-y-2.5">
                  <div>
                    <h3 className="font-bold text-slate-900 text-base leading-tight">{menu.nombre}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {menu.direccion} • {menu.horario}
                      {menu.distancia !== null && ` • a ${menu.distancia} m`}
                    </p>
                  </div>

                  <div className="bg-slate-50 rounded-xl p-3 space-y-1 text-xs border border-slate-100">
                    <p className="text-slate-700">
                      <span className="font-semibold text-slate-900">Entrada:</span> {menu.entrada}
                    </p>
                    <p className="text-slate-700">
                      <span className="font-semibold text-slate-900">Segundo:</span> {menu.fondo}
                    </p>
                    {menu.bebida && (
                      <p className="text-slate-600">
                        <span className="font-semibold text-slate-800">Bebida:</span> {menu.bebida}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-600">
                    <span className="bg-slate-100 px-2 py-0.5 rounded-md">
                      {menu.metodos_pago || 'Yape / Plin / Efectivo'}
                    </span>
                    {Boolean(menu.acepta_delivery) && (
                      <span className="bg-blue-50 text-blue-700 px-2 py-0.5 rounded-md">Delivery</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="px-4 pb-4 pt-1 flex gap-2">
                {menu.lat && menu.lng && (
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${menu.lat},${menu.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    🗺️ Ruta
                  </a>
                )}
                <button
                  type="button"
                  disabled={!disponible}
                  onClick={() =>
                    verificarPermisoAccion(() => {
                      setMenuSeleccionado(menu);
                      setCantidad(1);
                    })
                  }
                  className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold text-white transition ${
                    !disponible
                      ? 'bg-slate-300 cursor-not-allowed'
                      : esDemo
                        ? 'bg-slate-700 hover:bg-slate-800 shadow-sm'
                        : 'bg-emerald-600 hover:bg-emerald-700 shadow-sm'
                  }`}
                >
                  {!disponible
                    ? 'Agotado hoy'
                    : esDemo
                      ? '🔒 Regístrate para pedir'
                      : 'Pedir por WhatsApp'}
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {/* Modal de Pedido por WhatsApp (Solo usuarios registrados) */}
      {menuSeleccionado && !esDemo && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-4">
          <form onSubmit={enviarPedidoWhatsApp} className="bg-white w-full max-w-md rounded-2xl p-5 space-y-4 shadow-xl">
            <div className="flex justify-between items-start">
              <div>
                <h4 className="font-bold text-slate-900 text-base">Pedir en {menuSeleccionado.nombre}</h4>
                <p className="text-xs text-slate-500">
                  {menuSeleccionado.entrada} + {menuSeleccionado.fondo}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMenuSeleccionado(null)}
                className="text-slate-400 hover:text-slate-700 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            <div className="flex items-center justify-between bg-slate-50 p-3 rounded-xl">
              <span className="text-xs font-semibold text-slate-700">Cantidad</span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setCantidad(Math.max(1, cantidad - 1))}
                  className="w-8 h-8 rounded-lg bg-white border border-slate-300 font-bold"
                >
                  -
                </button>
                <span className="font-bold text-sm">{cantidad}</span>
                <button
                  type="button"
                  onClick={() => setCantidad(cantidad + 1)}
                  className="w-8 h-8 rounded-lg bg-white border border-slate-300 font-bold"
                >
                  +
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Modalidad</label>
              <div className="grid grid-cols-3 gap-2">
                {['Comer en local', 'Para llevar', 'Delivery'].map((op) => (
                  <button
                    key={op}
                    type="button"
                    onClick={() => setModalidad(op)}
                    className={`py-2 px-2 rounded-xl text-xs font-semibold border ${
                      modalidad === op
                        ? 'bg-orange-600 text-white border-orange-600'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {op}
                  </button>
                ))}
              </div>
            </div>

            {modalidad === 'Delivery' && (
              <input
                type="text"
                required
                value={direccionEntrega}
                onChange={(e) => setDireccionEntrega(e.target.value)}
                placeholder="Tu dirección o referencia en Ayacucho..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Método de pago</label>
              <div className="grid grid-cols-3 gap-2">
                {['Yape', 'Plin', 'Efectivo'].map((pago) => (
                  <button
                    key={pago}
                    type="button"
                    onClick={() => setMetodoPago(pago)}
                    className={`py-2 rounded-xl text-xs font-semibold border ${
                      metodoPago === pago
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {pago}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow"
            >
              Enviar pedido por WhatsApp • S/ {(Number(menuSeleccionado.precio) * cantidad).toFixed(2)}
            </button>
          </form>
        </div>
      )}

      {/* Modal de Restricción para Cuenta Demo */}
      {mostrarAvisoRegistro && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-xl text-center space-y-4">
            <div className="w-12 h-12 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center mx-auto font-extrabold text-xl">
              🔒
            </div>
            <h3 className="text-lg font-extrabold text-slate-900">Función exclusiva para usuarios registrados</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Estás usando la <strong>Cuenta Demo (Solo lectura)</strong>. Para realizar pedidos directos por WhatsApp o guardar restaurantes favoritos, crea tu cuenta de comensal <strong>100% gratis</strong>.
            </p>
            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setMostrarAvisoRegistro(false);
                  if (onSolicitarRegistro) onSolicitarRegistro();
                }}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 rounded-xl text-xs shadow transition"
              >
                Crear mi Cuenta Gratis Ahora
              </button>
              <button
                type="button"
                onClick={() => setMostrarAvisoRegistro(false)}
                className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2 rounded-xl text-xs transition"
              >
                Seguir explorando en Modo Demo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}