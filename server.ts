import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '15mb' }));

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/ocr-kyc', async (req, res) => {
  try {
    const { docType, mimeType, base64Data } = req.body as {
      docType?: 'aadhaar' | 'pan' | 'nominee_aadhaar';
      mimeType?: string;
      base64Data?: string;
    };

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Gemini API key is not configured. Please check Settings > Secrets.',
      });
      return;
    }

    if (!docType || !mimeType || !base64Data) {
      res.status(400).json({ error: 'docType, mimeType, and base64Data are required.' });
      return;
    }

    const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
    if (!allowedTypes.has(mimeType)) {
      res.status(400).json({ error: `Unsupported file type: ${mimeType}. Upload JPG, PNG, WebP, or PDF.` });
      return;
    }

    const schema =
      docType === 'pan'
        ? {
            type: 'object',
            properties: {
              fullName: { type: 'string', description: 'Cardholder full name in English uppercase/title case' },
              fatherName: { type: 'string', description: 'Father name if printed, in English' },
              dob: { type: 'string', description: 'Date of birth in YYYY-MM-DD format or empty string' },
              panNumber: { type: 'string', description: '10-character alphanumeric PAN number uppercase' },
            },
            required: ['fullName', 'panNumber'],
          }
        : {
            type: 'object',
            properties: {
              fullName: { type: 'string', description: 'Full name transliterated into pure English ASCII letters' },
              dob: { type: 'string', description: 'Date of birth in YYYY-MM-DD format (if only year printed use YYYY-01-01)' },
              gender: { type: 'string', description: 'Male, Female, Other, or empty string' },
              aadhaarNumber: { type: 'string', description: '12-digit Aadhaar number (digits only)' },
              address: { type: 'string', description: 'Postal address transliterated into pure English ASCII' },
              phone: { type: 'string', description: '10-digit mobile number if printed, else empty string' },
            },
            required: ['fullName', 'aadhaarNumber'],
          };

    const prompt =
      docType === 'pan'
        ? 'Extract the cardholder name, father name, date of birth (YYYY-MM-DD), and 10-character PAN number from this Indian PAN card. Convert any regional script text strictly into standard English ASCII characters. Return empty string for any field not clearly visible.'
        : 'Extract the person full name, date of birth (YYYY-MM-DD), gender, 12-digit Aadhaar number (digits only), address, and mobile number (if visible) from this Indian Aadhaar card. Convert any Marathi/Hindi/regional script strictly into readable English ASCII characters. Return empty string for any field not clearly visible.';

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'You are a precise Indian KYC document OCR parser. Extract only visible text from the supplied Aadhaar or PAN card image/document and always output pure English ASCII strings (no Devanagari or non-ASCII characters).',
      input: [
        {
          type: docType && mimeType === 'application/pdf' ? 'document' : 'image',
          mime_type: mimeType,
          data: base64Data,
        },
        {
          type: 'text',
          text: prompt,
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
    });

    const raw = interaction.output_text?.trim() || '{}';
    const parsed = JSON.parse(raw) as Record<string, string>;

    // Ensure every returned string is clean printable ASCII
    const cleaned: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      cleaned[k] = typeof v === 'string' ? v.replace(/[^\x20-\x7E]/g, '').trim() : '';
    }

    res.json({ ok: true, docType, data: cleaned });
  } catch (err) {
    console.error('OCR Error:', err);
    const msg = err instanceof Error ? err.message : 'Failed to extract document details.';
    res.status(500).json({ error: msg });
  }
});

async function startServer() {
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Globedyne Employee Society server running on http://localhost:${port}`);
  });
}

void startServer();
