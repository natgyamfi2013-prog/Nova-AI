
const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
const port = Number(process.env.PORT) || 3000;
const publicDirectory = path.join(__dirname, 'public');

app.disable('x-powered-by');

// Allow JSON requests, including image uploads
app.use(express.json({ limit: '12mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    provider: 'Google Gemini',
    configured: Boolean(process.env.GEMINI_API_KEY)
  });
});

// Android Digital Asset Links
app.get('/.well-known/assetlinks.json', (_req, res) => {
  const assetLinksFile = path.join(
    publicDirectory,
    '.well-known',
    'assetlinks.json'
  );

  if (!fs.existsSync(assetLinksFile)) {
    return res.status(404).json({
      error: 'Asset Links file not found'
    });
  }

  res.type('application/json');
  return res.sendFile(assetLinksFile);
});

// Nova AI chat endpoint
app.post('/api/chat', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        error: 'Nova AI is not configured. Please add your Gemini API key.'
      });
    }

    const messages = req.body?.messages;
    const image = req.body?.image;

    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({
        error: 'Please send a message.'
      });
    }

    if (messages.length > 50) {
      return res.status(400).json({
        error: 'Chat history is too long. Please start a new chat.'
      });
    }

    // Convert messages into Gemini format
    const contents = [];

    for (const message of messages) {
      if (!message || typeof message !== 'object') continue;

      const role =
        message.role === 'assistant' || message.role === 'model'
          ? 'model'
          : 'user';

      const content =
        typeof message.content === 'string'
          ? message.content
          : typeof message.text === 'string'
            ? message.text
            : '';

      if (!content.trim()) continue;

      contents.push({
        role,
        parts: [{ text: content.trim() }]
      });
    }

    if (contents.length === 0) {
      return res.status(400).json({
        error: 'Your message is empty.'
      });
    }

    // Nova's personality and instructions
    const systemInstruction = {
      parts: [{
        text:
          'You are Nova AI, a helpful, friendly and intelligent AI assistant. ' +
          'Answer clearly, accurately and naturally. ' +
          'Be respectful and explain complicated topics simply. ' +
          'When users send images, carefully analyze them and answer ' +
          'questions about what is visible. Never invent information.'
      }]
    };

    // Image processing
    if (image) {
      const allowedTypes = [
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/gif'
      ];

      if (
        typeof image.mimeType !== 'string' ||
        !allowedTypes.includes(image.mimeType) ||
        typeof image.data !== 'string'
      ) {
        return res.status(400).json({
          error: 'Unsupported image format.'
        });
      }

      const base64Data = image.data.replace(
        /^data:image\/[a-zA-Z0-9.+-]+;base64,/,
        ''
      );

      if (
        !base64Data ||
        !/^[A-Za-z0-9+/]*={0,2}$/.test(base64Data)
      ) {
        return res.status(400).json({
          error: 'Invalid image data.'
        });
      }

      const imageBuffer = Buffer.from(base64Data, 'base64');

      if (
        imageBuffer.length === 0 ||
        imageBuffer.length > 7 * 1024 * 1024
      ) {
        return res.status(400).json({
          error: 'Image is too large. Please use an image under 7MB.'
        });
      }

      const lastUserMessage = [...contents]
        .reverse()
        .find(message => message.role === 'user');

      if (lastUserMessage) {
        lastUserMessage.parts.push({
          inline_data: {
            mime_type: image.mimeType,
            data: base64Data
          }
        });
      }
    }

    // Gemini model
    const model =
      process.env.GEMINI_MODEL || 'gemini-2.5-flash';

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60000);

    let response;

    try {
      response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          signal: controller.signal,
          body: JSON.stringify({
            system_instruction: systemInstruction,
            contents,
            generationConfig: {
              temperature: 0.7,
              maxOutputTokens: 2048
            }
          })
        }
      );
    } finally {
      clearTimeout(timeout);
    }

    const data = await response.json();

    if (!response.ok) {
      console.error(
        'Gemini API error:',
        data?.error?.message || response.status
      );

      return res.status(502).json({
        error:
          data?.error?.message ||
          'Nova could not connect to Gemini. Please try again.'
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

    return res.json({ reply });

  } catch (error) {
    console.error('Nova server error:', error.message);

    return res.status(500).json({
      error: error.name === 'AbortError'
        ? 'Nova took too long to respond. Please try again.'
        : 'Something went wrong. Please try again.'
    });
  }
});

// Serve frontend files
app.use(express.static(publicDirectory));

app.get('*', (_req, res) => {
  res.sendFile(path.join(publicDirectory, 'index.html'));
});

// Start server
app.listen(port, () => {
  console.log(`Nova AI running on port ${port}`);
});
