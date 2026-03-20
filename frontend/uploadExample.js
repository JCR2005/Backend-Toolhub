// Ejemplo de integración desde un componente React
// Usa fetch para subir y descargar el .docx resultante

async function uploadPdfWithFetch(file) {
  const url = 'http://localhost:3000/convert';
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch(url, {
    method: 'POST',
    body: formData,
  });

  if (!res.ok) {
    const err = await res.json().catch(()=>({ error: 'unknown' }));
    throw new Error('Conversion failed: ' + (err.error || JSON.stringify(err)));
  }

  // Recibir como blob y forzar descarga
  const blob = await res.blob();
  const downloadUrl = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = downloadUrl;
  a.download = (file.name.replace(/\.pdf$/i, '') || 'result') + '.docx';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(downloadUrl);
}

// Ejemplo con axios (node/browser). Requiere 'axios' y en el navegador debes recibir blob:
// axios({
//   method: 'post',
//   url: 'http://localhost:3000/convert',
//   data: formData,
//   responseType: 'blob'
// }).then(res => { ...save blob... })

export { uploadPdfWithFetch };
