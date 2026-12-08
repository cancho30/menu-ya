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

// Inicializar cuentas demo por defecto si no existen en la base de datos
async function inicializarCuentasDemo() {
  try {
    await pool.query(
      `INSERT IGNORE INTO usuarios (nombre, email, password, rol, suscripcion_pagada, metodo_pago, monto_pagado)
       VALUES 
       ('Cliente Huamanga', 'cliente@menuya.pe', '123456', 'cliente', 1, 'Gratuito', 0.00),
       ('Restaurante Demo Huamanga', 'restaurante@menuya.pe', '123456', 'restaurante', 1, 'Yape', 50.00)`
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

// ==================== AUTENTICACIÓN (2 NODOS: CLIENTE Y RESTAURANTE) ====================

// Registro con regla de negocio y limpieza automática de espacios/mayúsculas
app.post('/api/registro', async (req, res) => {
  const { nombre, email, password, rol, metodo_pago, codigo_operacion } = req.body;

  if (!nombre || !email || !password || !rol) {
    return res.status(400).json({ error: 'Completa todos los campos obligatorios.' });
  }

  const nombreLimpio = nombre.trim();
  const emailLimpio = email.trim().toLowerCase();
  const passwordLimpio = password.trim();
  let suscripcionPagada = true;
  let montoPagado = 0.00;

  if (rol === 'restaurante') {
    if (!metodo_pago || !codigo_operacion || codigo_operacion.trim().length < 4) {
      return res.status(402).json({
        error: 'Para ingresar como Restaurante debes completar el pago de suscripción mensual (S/ 50.00).'
      });
    }
    montoPagado = 50.00;
  }

  try {
    const [result] = await pool.query(
      `INSERT INTO usuarios (nombre, email, password, rol, suscripcion_pagada, metodo_pago, codigo_operacion, monto_pagado)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [nombreLimpio, emailLimpio, passwordLimpio, rol, suscripcionPagada ? 1 : 0, metodo_pago || 'Gratuito', codigo_operacion ? codigo_operacion.trim() : null, montoPagado]
    );

    res.status(201).json({
      usuario: {
        id: result.insertId,
        nombre: nombreLimpio,
        email: emailLimpio,
        rol,
        suscripcion_pagada: true,
        monto_pagado: montoPagado
      }
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ error: 'Este correo electrónico ya está registrado. Ve a "Iniciar Sesión".' });
    }
    res.status(500).json({ error: error.message });
  }
});

// Inicio de sesión tolerante a espacios y mayúsculas
app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Ingresa tu correo y contraseña.' });
  }

  const emailLimpio = email.trim().toLowerCase();
  const passwordLimpio = password.trim();

  try {
    const [rows] = await pool.query(
      'SELECT id, nombre, email, rol, suscripcion_pagada, monto_pagado FROM usuarios WHERE LOWER(TRIM(email)) = ? AND TRIM(password) = ?',
      [emailLimpio, passwordLimpio]
    );

    if (rows.length === 0) {
      return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
    }

    const usuario = rows[0];
    if (usuario.rol === 'restaurante' && !usuario.suscripcion_pagada) {
      return res.status(402).json({ error: 'Tu suscripción mensual de S/ 50.00 está pendiente de pago.' });
    }

    res.json({ usuario });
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