
const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
const port = Number(process.env.PORT) || 3000;
const publicDirectory = path.join(__dirname, 'public');

app.disable('x-powered-by');

app.use(express.json({ limit: '12mb' }));

// Check that Nova's Gemini connection is configured
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    provider: 'Google Gemini',
    configured: Boolean(process.env.GEMINI_API_KEY)
  });
});

// Serve Android Digital Asset Links if the file exists
app.get('/.well-known/assetlinks.json', (_req, res) => {
  const assetLinksFile = path.join(
    publicDirectory,
    '.well-known',
    'assetlinks.json'
  );

  if (fs.existsSync(assetLinksFile)) {
    return res.sendFile(assetLinksFile);
  }

  return res.status(404).json({
    error: 'Asset Links file not found'
  });
});

// Chat endpoint
app.post('/api/chat', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        error: 'Nova AI is not configured. Please add the Gemini API key.'
      });
    }

    const messages = req.body?.messages;
    const image = req.body?.image;

    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({
        error: 'Please send a message.'
      });
    }

    // Convert chat history into Gemini format
    const contents = messages.map((message) => {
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

      return {
        role,
        parts: [{ text: content }]
      };
    }).filter((message) =>
      message.parts[0].text.trim().length > 0
    );

    if (contents.length === 0) {
      return res.status(400).json({
        error: 'Your message is empty.'
      });
    }

    // Add Nova's instructions to the conversation
    const systemInstruction = {
      parts: [{
        text:
          'You are Nova AI, a helpful, friendly and intelligent AI assistant. ' +
          'Answer clearly and accurately. Be respectful and explain things ' +
          'in a simple way when needed. When users send images, carefully ' +
          'analyze the image and answer their questions about it.'
      }]
    };

    // Attach an image to the latest user message
    if (image) {
      const allowedTypes = [
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/gif'
      ];

      if (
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

      const imageBuffer = Buffer.from(base64Data, 'base64');

      if (
        imageBuffer.length === 0 ||
        imageBuffer.length > 7 * 1024 * 1024
      ) {
        return res.status(400).json({
          error: 'The image is empty or too large. Please use an image under 7MB.'
        });
      }

      const lastUserMessage = [...contents]
        .reverse()
        .find((message) => message.role === 'user');

      if (lastUserMessage) {
        lastUserMessage.parts.push({
          inline_data: {
            mime_type: image.mimeType,
            data: base64Data
          }
        });
      }
    }

    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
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

    const data = await response.json();

    if (!response.ok) {
      console.error('Gemini API error:', data);

      return res.status(response.status).json({
        error:
          data?.error?.message ||
          'Nova could not connect to Gemini. Please try again.'
      });
    }

    const reply = data?.candidates?.[0]?.content?.parts
      ?.map((part) => part.text || '')
      .join('')
      .trim();

    if (!reply) {
      return res.status(502).json({
        error: 'Nova could not generate a response. Please try again.'
      });
    }

    return res.json({ reply });

  } catch (error) {
    console.error('Nova server error:', error);

    return res.status(500).json({
      error: 'Something went wrong. Please try again.'
    });
  }
});

// Serve Nova's frontend
app.use(express.static(publicDirectory));

app.get('*', (_req, res) => {
  res.sendFile(path.join(publicDirectory, 'index.html'));
});

app.listen(port, () => {
  console.log(`Nova AI running on port ${port}`);
});
