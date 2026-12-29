
const express = require('express');
const admin = require('firebase-admin');

const app = express();

app.use(express.json({ limit: '1mb' }));

// Initialize Firebase Admin securely using Render environment variable
try {
  const serviceAccount = JSON.parse(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON
  );

  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
} catch (error) {
  console.error('Firebase Admin initialization failed:', error.message);
}

// Restrict access to Nova's Netlify website
app.use((req, res, next) => {
  const allowedOrigin = 'https://amazing-llama-e2ff4a.netlify.app';
  const origin = req.headers.origin;

  if (origin && origin !== allowedOrigin) {
    return res.status(403).json({
      error: 'Access denied.'
    });
  }

  res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }

  next();
});

  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }

  next();
});

// Health check
app.get('/', (req, res) => {
  res.json({
    status: 'online',
    service: 'Nova AI',
    mode: 'live'
  });
});

// Verify Firebase sign-in
async function verifyFirebaseUser(req, res, next) {
  try {
    if (!admin.apps.length) {
      return res.status(503).json({
        error: 'Authentication service is not configured.'
      });
    }

    const authHeader = req.headers.authorization || '';

    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        error: 'Please sign in to use Nova.'
      });
    }

    const idToken = authHeader.split('Bearer ')[1];

    const decodedToken = await admin.auth().verifyIdToken(idToken);

    req.user = decodedToken;
    next();

  } catch (error) {
    return res.status(401).json({
      error: 'Your sign-in session is invalid. Please sign in again.'
    });
  }
}

// Protected Nova chat endpoint
app.post('/api/chat', verifyFirebaseUser, async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        error: 'Gemini API key is missing.'
      });
    }

    const messages = Array.isArray(req.body.messages)
      ? req.body.messages
      : [];

    const contents = messages
      .filter(m =>
        m &&
        ['user', 'assistant'].includes(m.role) &&
        typeof m.content === 'string' &&
        m.content.trim()
      )
      .slice(-30)
      .map(m => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content.trim().slice(0, 12000) }]
      }));

    if (!contents.length || contents[contents.length - 1].role !== 'user') {
      return res.status(400).json({
        error: 'Please enter a message.'
      });
    }

    const systemInstruction = `
You are Nova, a powerful, intelligent and helpful AI assistant.

Answer the actual question directly.
Explain educational topics clearly.
Help with mathematics, science, writing and programming.
Remember context within the conversation.
Give accurate and relevant information.
Never invent information or claim to have completed an action you have not performed.

Response style: Friendly, intelligent, natural, clear and professional.
Always prioritize answering the user's actual request.
`;

    const url =
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemInstruction }]
        },
        contents,
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 2048
        }
      })
    });

    const data = await response.json();

    if (!response.ok) {
      console.error('Gemini error:', data);
      return res.status(502).json({
        error: data?.error?.message || 'Unable to contact Gemini AI.'
      });
    }

    const reply = data?.candidates?.[0]?.content?.parts
      ?.map(part => part.text || '')
      .join('')
      .trim();

    if (!reply) {
      return res.status(502).json({
        error: 'Nova could not generate a response. Please try again.'
      });
    }

    res.json({ reply, mode: 'live' });

  } catch (error) {
    console.error('Nova error:', error);
    res.status(500).json({
      error: 'Nova encountered a server error.'
    });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Nova AI running on port ${PORT}`);
});
