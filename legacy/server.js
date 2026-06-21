// Mini Health Tracker - Express + PostgreSQL
// Amaç: Docker'ı öğretmek. Bu yüzden kod bilinçli olarak sade tutulmuştur.

const express = require('express');
const path = require('path');
const { Pool } = require('pg');

const app = express();
const PORT = process.env.PORT || 3000;

// ---- PostgreSQL Bağlantısı ----
// docker-compose'da tanımlı "db" servisine bağlanıyoruz.
// Tüm bilgiler environment variable'lardan gelir; bu sayede
// uygulamayı farklı ortamlarda değiştirmeden kullanabiliriz.
const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 5432,
  user: process.env.DB_USER || 'health',
  password: process.env.DB_PASSWORD || 'healthpass',
  database: process.env.DB_NAME || 'healthdb',
});

// Pool hatalarını logla (aksi halde sessizce yutulur)
pool.on('error', (err) => {
  console.error('PostgreSQL pool hatası:', err);
});

// ---- Şema Kurulumu ----
// Tabloyu idempotent (tekrar tekrar çalıştırılabilir) şekilde oluşturur.
async function initSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS records (
      id           SERIAL PRIMARY KEY,
      full_name    TEXT NOT NULL,
      record_date  DATE NOT NULL,
      height_cm    REAL,
      weight_kg    REAL,
      notes        TEXT,
      created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  console.log('PostgreSQL şeması hazır (records tablosu).');
}

// Middleware
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ---- API Rotaları ----

// Sağlık listesi
app.get('/api/records', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM records ORDER BY record_date DESC, id DESC'
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// Yeni kayıt ekle
app.post('/api/records', async (req, res) => {
  const { full_name, record_date, height_cm, weight_kg, notes } = req.body || {};

  // Basit doğrulama
  if (!full_name || !record_date) {
    return res.status(400).json({ error: 'Ad Soyad ve Tarih zorunludur.' });
  }

  try {
    const { rows } = await pool.query(
      `INSERT INTO records (full_name, record_date, height_cm, weight_kg, notes)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [
        String(full_name).trim(),
        record_date,
        height_cm === '' || height_cm == null ? null : Number(height_cm),
        weight_kg === '' || weight_kg == null ? null : Number(weight_kg),
        notes ? String(notes) : null,
      ]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// Kayıt sil
app.delete('/api/records/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Geçersiz id' });
  }

  try {
    const result = await pool.query('DELETE FROM records WHERE id = $1', [id]);
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Kayıt bulunamadı' });
    }
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// ---- Sunucu Başlatma ----
async function start() {
  // Postgres hemen hazır olmayabilir; birkaç saniye bekleyip tekrar deneyelim.
  // Compose'daki "depends_on: condition: service_healthy" bunu büyük ölçüde çözer,
  // ancak burada da ufak bir güvenlik ağı bırakıyoruz.
  let attempts = 0;
  const maxAttempts = 20;
  while (attempts < maxAttempts) {
    try {
      await pool.query('SELECT 1');
      break;
    } catch (err) {
      attempts++;
      console.log(`PostgreSQL bekleniyor... (deneme ${attempts}/${maxAttempts})`);
      await new Promise((r) => setTimeout(r, 1000));
    }
  }

  await initSchema();

  app.listen(PORT, () => {
    console.log(`Mini Health Tracker çalışıyor: http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Başlatma hatası:', err);
  process.exit(1);
});
