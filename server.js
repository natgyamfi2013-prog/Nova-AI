
const express = require('express');
const path = require('path');

const app = express();
const port = Number(process.env.PORT) || 3000;
const publicDirectory = path.join(__dirname, 'public');

app.disable('x-powered-by');

// Increased limit to allow photo uploads
app.use(express.json({ limit: '12mb' }));
app.use(express.static(publicDirectory));

const systemInstruction = `
You are Nova, a helpful, thoughtful AI assistant.
Give clear, accurate and practical answers.
Be friendly, explain things clearly and be transparent about uncertainty.
When a user sends an image, carefully analyse it and answer questions about it.
`;

const allowedImageTypes = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif'
];

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    provider: 'Google Gemini',
    configured: Boolean(process.env.GEMINI_API_KEY)
  });
});

app.post('/api/chat', async (req, res) => {
  const messages = req.body?.messages;
  const image = req.body?.image;

  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({
      error: 'Add a message to get started.'
    });
  }

  const conversation = messages
    .filter(item =>
      item &&
      ['user', 'assistant'].includes(item.role) &&
      typeof item.content === 'string'
    )
    .slice(-20)
    .map(item => ({
      role: item.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: item.content.slice(0, 12000) }]
    }));

  if (
    !conversation.length ||
    conversation[conversation.length - 1].role !== 'user'
  ) {
    return res.status(400).json({
      error: 'Your latest message must be from you.'
    });
  }

  // Validate an attached photo
  if (image !== null && image !== undefined) {
    if (
      typeof image !== 'object' ||
      typeof image.data !== 'string' ||
      typeof image.mimeType !== 'string'
    ) {
      return res.status(400).json({
        error: 'Invalid image attachment.'
      });
    }

    if (!allowedImageTypes.includes(image.mimeType)) {
      return res.status(400).json({
        error: 'Please upload a JPEG, PNG, WebP or GIF image.'
      });
    }

    // Limit decoded image size to approximately 7 MB
    const estimatedSize = Math.ceil(image.data.length * 0.75);

    if (
      image.data.length === 0 ||
      image.data.length > 10 * 1024 * 1024 ||
      estimatedSize > 7 * 1024 * 1024 ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(image.data)
    ) {
      return res.status(400).json({
        error: 'The image is too large or invalid. Please choose another image.'
      });
    }

    // Attach the image to the latest user message
    conversation[conversation.length - 1].parts.push({
      inlineData: {
        mimeType: image.mimeType,
        data: image.data
      }
    });
  }

  if (!process.env.GEMINI_API_KEY) {
    return res.status(503).json({
      error: 'Gemini API key is not configured.'
    });
  }

  try {
    const model =
      process.env.GEMINI_MODEL || 'gemini-2.5-flash';

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': process.env.GEMINI_API_KEY
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemInstruction }]
          },
          contents: conversation,
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 1200
          }
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error('Gemini error:', data.error?.message);

      return res.status(502).json({
        error: 'Nova could not connect to Gemini.'
      });
    }

    const reply = data.candidates?.[0]?.content?.parts
      ?.map(part => part.text || '')
      .join('')
      .trim();

    if (!reply) {
      return res.status(502).json({
        error: 'Gemini returned an empty response.'
      });
    }

    return res.json({
      reply,
      mode: 'live',
      provider: 'gemini'
    });

  } catch (error) {
    console.error('Chat error:', error.message);

    return res.status(502).json({
      error: 'Something went wrong. Please try again.'
    });
  }
});

app.get('/.well-known/assetlinks.json', (_req, res) => {
  res.sendFile(
    path.join(__dirname, '.well-known', 'assetlinks.json')
  );
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(publicDirectory, 'index.html'));
});

app.listen(port, () => {
  console.log(`Nova AI running on port ${port}`);
});