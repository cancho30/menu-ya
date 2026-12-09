const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

const pool = mysql.createPool({
  host: process.env.MYSQLHOST || 'localhost',
  port: process.env.MYSQLPORT || 3306,
  user: process.env.MYSQLUSER || 'root',
  password: process.env.MYSQLPASSWORD || 'cancho30',
  database: process.env.MYSQLDATABASE || 'menu_ya_db',
  waitForConnections: true,
  connectionLimit: 10
});

// ==================== NOTIFICACIÓN PUSH AL CELULAR (TELEGRAM) ====================
async function notificarAdminTelegram({ nombre, email, whatsapp, codigoYape }) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  const frontendUrl = (process.env.FRONTEND_URL || 'https://menu-ya-eta.vercel.app').replace(/\/$/, '');

  if (!token || !chatId) return;

  const mensaje = [
    `🔔 *NUEVO RESTAURANTE EN MENÚ YA*`,
    `🏪 *Local/Dueño:* ${nombre}`,
    `📱 *WhatsApp:* ${whatsapp || 'No registrado'}`,
    `📧 *Correo:* ${email}`,
    `💜 *Código Seguridad Yape:* \`${codigoYape}\``,
    ``,
    `👉 *Aprobar desde tu celular:* ${frontendUrl}/admin`
  ].join('\n');

  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: mensaje,
        parse_mode: 'Markdown'
      })
    });
  } catch (err) {
    console.error('Error enviando aviso a Telegram:', err.message);
  }
}

// Inicializar cuentas demo por defecto si no existen en la base de datos
async function inicializarCuentasDemo() {
  try {
    await pool.query(
      `INSERT IGNORE INTO usuarios (nombre, email, password, rol, estado, suscripcion_pagada, metodo_pago, monto_pagado)
       VALUES 
       ('Cliente Huamanga', 'cliente@menuya.pe', '123456', 'cliente', 'activo', 1, 'Gratuito', 0.00),
       ('Restaurante Demo Huamanga', 'restaurante@menuya.pe', '123456', 'restaurante', 'activo', 1, 'Yape', 50.00)`
    );
  } catch (err) {
    console.warn('Aviso al verificar cuentas demo:', err.message);
  }
}
inicializarCuentasDemo();

// Ruta de verificación rápida de salud del servidor y MySQL
app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, mensaje: 'Backend y MySQL conectados correctamente' });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

// ==================== AUTENTICACIÓN (CLIENTE Y RESTAURANTE CON YAPE 3 DÍGITOS) ====================

app.post('/api/registro', async (req, res) => {
  const { nombre, email, whatsapp, password, rol, metodo_pago, codigo_operacion, codigo_seguridad_yape } = req.body;

  if (!nombre || !email || !password || !rol) {
    return res.status(400).json({ error: 'Completa todos los campos obligatorios.' });
  }

  const nombreLimpio = nombre.trim();
  const emailLimpio = email.trim().toLowerCase();
  const passwordLimpio = password.trim();
  const whatsappLimpio = whatsapp ? whatsapp.trim() : null;

  // Acepta el código de 3 dígitos enviado como codigo_seguridad_yape o codigo_operacion
  const codigoYape = String(codigo_seguridad_yape || codigo_operacion || '').trim();

  let estadoInicial = 'activo';
  let suscripcionPagada = 1;
  let montoPagado = 0.00;

  if (rol === 'restaurante') {
    if (!/^\d{3}$/.test(codigoYape)) {
      return res.status(402).json({
        error: 'Ingresa el código de seguridad numérico de 3 dígitos de tu comprobante Yape.'
      });
    }
    estadoInicial = 'pendiente';
    suscripcionPagada = 0;
    montoPagado = 50.00;
  }

  try {
    const [result] = await pool.query(
      `INSERT INTO usuarios 
       (nombre, email, whatsapp, password, rol, estado, suscripcion_pagada, metodo_pago, codigo_operacion, codigo_seguridad_yape, monto_pagado)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        nombreLimpio,
        emailLimpio,
        whatsappLimpio,
        passwordLimpio,
        rol,
        estadoInicial,
        suscripcionPagada,
        rol === 'restaurante' ? (metodo_pago || 'Yape') : 'Gratuito',
        rol === 'restaurante' ? codigoYape : null,
        rol === 'restaurante' ? codigoYape : null,
        montoPagado
      ]
    );

    if (rol === 'restaurante') {
      await notificarAdminTelegram({
        nombre: nombreLimpio,
        email: emailLimpio,
        whatsapp: whatsappLimpio,
        codigoYape
      });

      return res.status(201).json({
        mensaje: 'Registro recibido. Espera la confirmación de tu pago Yape por el administrador.',
        estado: 'pendiente',
        usuario: {
          id: result.insertId,
          nombre: nombreLimpio,
          email: emailLimpio,
          whatsapp: whatsappLimpio,
          rol,
          estado: 'pendiente',
          suscripcion_pagada: false,
          monto_pagado: montoPagado
        }
      });
    }

    res.status(201).json({
      usuario: {
        id: result.insertId,
        nombre: nombreLimpio,
        email: emailLimpio,
        rol,
        estado: 'activo',
        suscripcion_pagada: true,
        monto_pagado: 0.00
      }
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ error: 'Este correo electrónico ya está registrado. Ve a "Iniciar Sesión".' });
    }
    res.status(500).json({ error: error.message });
  }
});

// Ruta compatible por si el frontend llama a /api/registro-restaurante
app.post('/api/registro-restaurante', (req, res, next) => {
  req.body.rol = 'restaurante';
  req.url = '/api/registro';
  app.handle(req, res, next);
});

// Inicio de sesión verificando estado de aprobación
app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Ingresa tu correo y contraseña.' });
  }

  const emailLimpio = email.trim().toLowerCase();
  const passwordLimpio = password.trim();

  try {
    const [rows] = await pool.query(
      'SELECT id, nombre, email, whatsapp, rol, estado, suscripcion_pagada, monto_pagado FROM usuarios WHERE LOWER(TRIM(email)) = ? AND TRIM(password) = ?',
      [emailLimpio, passwordLimpio]
    );

    if (rows.length === 0) {
      return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
    }

    const usuario = rows[0];

    if (usuario.rol === 'restaurante') {
      if (usuario.estado === 'pendiente') {
        return res.status(403).json({
          error: 'Tu cuenta está pendiente de verificación de pago Yape. Te avisaremos por WhatsApp en unos minutos.',
          estado: 'pendiente'
        });
      }
      if (usuario.estado === 'rechazado') {
        return res.status(403).json({
          error: 'El código de seguridad Yape no coincidió. Escríbenos por WhatsApp para validarlo.',
          estado: 'rechazado'
        });
      }
      if (!usuario.suscripcion_pagada && usuario.estado !== 'activo') {
        return res.status(402).json({ error: 'Tu suscripción mensual de S/ 50.00 está pendiente de pago.' });
      }
    }

    res.json({ usuario });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==================== PANEL ADMINISTRADOR (/admin EN EL CELULAR) ====================

function verificarAdmin(req, res, next) {
  const key = req.headers['x-admin-key'];
  const adminKey = process.env.ADMIN_KEY || 'MenuYa2026';
  if (!key || key !== adminKey) {
    return res.status(401).json({ error: 'Clave de administrador incorrecta.' });
  }
  next();
}

// Listar restaurantes pendientes de aprobación
app.get('/api/admin/pendientes', verificarAdmin, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, nombre, email, whatsapp, metodo_pago, codigo_seguridad_yape, monto_pagado, estado
       FROM usuarios
       WHERE rol = 'restaurante' AND estado = 'pendiente'
       ORDER BY id DESC`
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Aprobar o rechazar restaurante con un toque
app.patch('/api/admin/aprobar/:id', verificarAdmin, async (req, res) => {
  const { id } = req.params;
  const { accion } = req.body; // 'aprobar' o 'rechazar'

  if (!['aprobar', 'rechazar'].includes(accion)) {
    return res.status(400).json({ error: 'Acción no válida.' });
  }

  const nuevoEstado = accion === 'aprobar' ? 'activo' : 'rechazado';
  const pagado = accion === 'aprobar' ? 1 : 0;

  try {
    await pool.query(
      'UPDATE usuarios SET estado = ?, suscripcion_pagada = ? WHERE id = ?',
      [nuevoEstado, pagado, id]
    );
    res.json({ mensaje: `Restaurante ${nuevoEstado} correctamente`, estado: nuevoEstado });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==================== MENÚS Y RESTAURANTES ====================

// Obtener menús para comensales (ordenados por disponibilidad, promocionados y actualización)
app.get('/api/menus', async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT 
        m.id,
        r.nombre,
        r.direccion,
        r.telefono_whatsapp AS whatsapp,
        r.horario_atencion AS horario,
        r.latitud AS lat,
        r.longitud AS lng,
        r.zona,
        r.acepta_delivery,
        r.metodos_pago,
        r.imagen_url,
        m.entrada,
        m.plato_fondo AS fondo,
        m.bebida,
        m.precio,
        m.disponible,
        m.es_promocionado AS promocionado
      FROM menus_diarios m
      JOIN restaurantes r ON m.restaurante_id = r.id
      WHERE r.suscripcion_activa = TRUE
      ORDER BY m.disponible DESC, m.es_promocionado DESC, m.actualizado_en DESC
    `);
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Publicar nuevo menú (reutiliza el restaurante si ya existe para evitar duplicados)
app.post('/api/menus', async (req, res) => {
  const {
    nombre,
    direccion,
    whatsapp,
    horario,
    lat,
    lng,
    zona,
    acepta_delivery,
    metodos_pago,
    imagen_url,
    entrada,
    fondo,
    bebida,
    precio,
    promocionado
  } = req.body;

  try {
    const [existentes] = await pool.query(
      'SELECT id FROM restaurantes WHERE LOWER(TRIM(nombre)) = ? LIMIT 1',
      [nombre.trim().toLowerCase()]
    );

    let restauranteId;

    if (existentes.length > 0) {
      restauranteId = existentes[0].id;
      await pool.query(
        `UPDATE restaurantes 
         SET direccion = ?, telefono_whatsapp = ?, horario_atencion = ?, zona = ?, acepta_delivery = ?, metodos_pago = ?
         WHERE id = ?`,
        [
          direccion,
          whatsapp,
          horario || '12:00 PM - 3:30 PM',
          zona || 'UNSCH / Ciudad Univ.',
          acepta_delivery !== undefined ? (acepta_delivery ? 1 : 0) : 1,
          metodos_pago || 'Yape / Plin / Efectivo',
          restauranteId
        ]
      );
    } else {
      const [restResult] = await pool.query(
        `INSERT INTO restaurantes 
         (nombre, direccion, telefono_whatsapp, horario_atencion, latitud, longitud, zona, acepta_delivery, metodos_pago, imagen_url) 
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          nombre.trim(),
          direccion,
          whatsapp,
          horario || '12:00 PM - 3:30 PM',
          lat || null,
          lng || null,
          zona || 'UNSCH / Ciudad Univ.',
          acepta_delivery !== undefined ? (acepta_delivery ? 1 : 0) : 1,
          metodos_pago || 'Yape / Plin / Efectivo',
          imagen_url || null
        ]
      );
      restauranteId = restResult.insertId;
    }

    const [menuResult] = await pool.query(
      `INSERT INTO menus_diarios (restaurante_id, entrada, plato_fondo, bebida, precio, disponible, es_promocionado) 
       VALUES (?, ?, ?, ?, ?, 1, ?)`,
      [restauranteId, entrada, fondo, bebida || null, precio, promocionado ? 1 : 0]
    );

    res.status(201).json({ id: menuResult.insertId, mensaje: 'Guardado en MySQL' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Cambiar estado Disponible / Agotado con un toque
app.patch('/api/menus/:id/estado', async (req, res) => {
  const { id } = req.params;
  const { disponible } = req.body;
  try {
    await pool.query('UPDATE menus_diarios SET disponible = ? WHERE id = ?', [disponible ? 1 : 0, id]);
    res.json({ mensaje: 'Estado actualizado' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`✅ Backend Menú Ya activo en puerto ${PORT}`));