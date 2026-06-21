// Mini Health Tracker - Frontend (Vanilla JS)
// Form işlemleri, listeleme ve silme işlemleri.

const form = document.getElementById('record-form');
const recordsContainer = document.getElementById('records-container');
const messageEl = document.getElementById('message');
const refreshBtn = document.getElementById('refresh-btn');

// Bugünün tarihini form açılışında varsayılan yap
const today = new Date().toISOString().split('T')[0];
form.record_date.value = today;

// Yardımcı: Mesaj göster
function showMessage(text, type = 'success') {
  messageEl.textContent = text;
  messageEl.className = `message ${type}`;
  messageEl.classList.remove('hidden');
  setTimeout(() => messageEl.classList.add('hidden'), 3000);
}

// Kayıtları yükle ve ekrana bas
async function loadRecords() {
  recordsContainer.innerHTML = '<p class="empty">Yükleniyor...</p>';
  try {
    const res = await fetch('/api/records');
    if (!res.ok) throw new Error('Sunucudan kayıtlar alınamadı');
    const records = await res.json();

    if (records.length === 0) {
      recordsContainer.innerHTML = '<p class="empty">Henüz kayıt yok. Yukarıdaki formdan ilk kaydı ekleyin.</p>';
      return;
    }

    recordsContainer.innerHTML = '<div class="records"></div>';
    const list = recordsContainer.querySelector('.records');

    records.forEach((r) => {
      const item = document.createElement('div');
      item.className = 'record';
      item.innerHTML = `
        <div class="record-info">
          <h3>${escapeHtml(r.full_name)}</h3>
          <div class="record-meta">
            <span>📅 <strong>${escapeHtml(r.record_date)}</strong></span>
            ${r.height_cm != null ? `<span>📏 <strong>${r.height_cm} cm</strong></span>` : ''}
            ${r.weight_kg != null ? `<span>⚖️ <strong>${r.weight_kg} kg</strong></span>` : ''}
          </div>
          ${r.notes ? `<div class="record-notes">${escapeHtml(r.notes)}</div>` : ''}
        </div>
        <button class="btn danger" data-id="${r.id}">Sil</button>
      `;
      list.appendChild(item);
    });

    // Silme butonlarına olay bağla
    list.querySelectorAll('button[data-id]').forEach((btn) => {
      btn.addEventListener('click', () => deleteRecord(btn.dataset.id));
    });
  } catch (err) {
    recordsContainer.innerHTML = `<p class="empty">Hata: ${escapeHtml(err.message)}</p>`;
  }
}

// Yeni kayıt ekle
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const formData = new FormData(form);
  const payload = Object.fromEntries(formData.entries());

  try {
    const res = await fetch('/api/records', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Kayıt eklenemedi');
    }
    form.reset();
    form.record_date.value = today;
    showMessage('Kayıt başarıyla eklendi.', 'success');
    await loadRecords();
  } catch (err) {
    showMessage(err.message, 'error');
  }
});

// Kayıt sil
async function deleteRecord(id) {
  if (!confirm('Bu kaydı silmek istediğinize emin misiniz?')) return;
  try {
    const res = await fetch(`/api/records/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Silinemedi');
    }
    showMessage('Kayıt silindi.', 'success');
    await loadRecords();
  } catch (err) {
    showMessage(err.message, 'error');
  }
}

// Yenile butonu
refreshBtn.addEventListener('click', loadRecords);

// XSS'e karşı basit kaçış
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// İlk yükleme
loadRecords();
