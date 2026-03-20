const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs/promises');
const { exec } = require('child_process');
const { promisify } = require('util');
const { v4: uuidv4 } = require('uuid');
const cors = require('cors');

const execP = promisify(exec);
require('dotenv').config();
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const { PDFDocument } = require('pdf-lib');

const app = express();
const PORT = process.env.PORT || 3000;

// Security and logging
app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(morgan(process.env.MORGAN_FORMAT || 'combined'));

// Basic rate limiting: default 100 requests per 15 minutes per IP
const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || String(15 * 60 * 1000)),
  max: parseInt(process.env.RATE_LIMIT_MAX || '100'),
  standardHeaders: true,
  legacyHeaders: false,
});
app.use(limiter);

// Uploads folder
const uploadDir = path.join(__dirname, 'uploads');

async function ensureUploads() {
  try {
    await fs.mkdir(uploadDir, { recursive: true });
    console.log('Ensured uploads directory:', uploadDir);
  } catch (err) {
    console.error('Failed creating uploads directory', err);
    throw err;
  }
}

ensureUploads().catch(() => process.exit(1));

// Multer setup: limit 5MB per file, accept only jpg/jpeg/png
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const id = uuidv4();
    const ext = path.extname(file.originalname) || '';
    cb(null, `${id}${ext}`);
  }
});

function fileFilter(req, file, cb) {
  const allowed = ['image/jpeg', 'image/png', 'image/jpg'];
  if (!allowed.includes(file.mimetype)) {
    console.log('Rejected file type:', file.originalname, file.mimetype);
    return cb(new Error('Only JPG and PNG images are allowed'), false);
  }
  cb(null, true);
}

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB per file
  fileFilter,
});

// POST /convert -> accept multiple images under field 'images'
app.post('/convert', upload.array('images', 50), async (req, res) => {
  console.log('Received /convert request');
  try {
    const files = req.files || [];
    if (!files.length) return res.status(400).json({ error: 'No images uploaded (field name: images)' });

    console.log(`Uploaded ${files.length} files`);

    const pdfDoc = await PDFDocument.create();

    for (const file of files) {
      console.log('Processing file:', file.filename, file.mimetype);
      const imgBytes = await fs.readFile(file.path);

      let embeddedImage;
      if (file.mimetype === 'image/png') {
        embeddedImage = await pdfDoc.embedPng(imgBytes);
      } else {
        // treat jpeg/jpg
        embeddedImage = await pdfDoc.embedJpg(imgBytes);
      }

      const dims = embeddedImage.scale(1);
      const page = pdfDoc.addPage([dims.width, dims.height]);
      page.drawImage(embeddedImage, { x: 0, y: 0, width: dims.width, height: dims.height });
    }

    const pdfBytes = await pdfDoc.save();

    // Cleanup uploaded images
    (async () => {
      for (const file of files) {
        try { await fs.unlink(file.path); console.log('Deleted temp file', file.path); } catch (e) { console.warn('Failed to delete', file.path, e.message); }
      }
    })();

    // Send PDF
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename=images.pdf');
    return res.send(Buffer.from(pdfBytes));

  } catch (err) {
    console.error('Error in /convert:', err);
    // Attempt to remove any uploaded files on error
    try {
      const files = req.files || [];
      for (const file of files) { await fs.unlink(file.path).catch(()=>{}); }
    } catch (cleanupErr) {
      console.error('Cleanup failed:', cleanupErr);
    }
    return res.status(500).json({ error: 'Conversion failed', details: err.message });
  }
});

app.get('/', (req, res) => res.json({ message: 'Images to PDF service', docs: '/convert (POST multipart form-data, field: images)' }));

// Health endpoint for orchestration
app.get('/health', async (req, res) => {
  try {
    const uptime = process.uptime();
    // check uploads dir exists and is writable
    await fs.access(uploadDir).catch(() => { throw new Error('uploads dir not accessible'); });
    return res.json({ status: 'ok', uptime, now: Date.now() });
  } catch (err) {
    return res.status(500).json({ status: 'error', details: err.message });
  }
});

app.listen(PORT, () => console.log(`Server listening on port ${PORT}`));
