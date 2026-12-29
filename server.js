
const express = require('express');
const path = require('path');
require('dotenv').config();

const app = express();
const port = Number(process.env.PORT) || 3000;
const publicDirectory = path.join(__dirname, 'public');

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use(express.static(publicDirectory));

const systemInstruction = `You are Nova, a helpful, thoughtful AI assistant. Give clear, accurate and practical answers. Be friendly, explain things clearly and be transparent about uncertainty.`;

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    provider: 'Google Gemini',
    configured: Boolean(process.env.GEMINI_API_KEY)
  });
});

app.post('/api/chat', async (req, res) => {
  const messages = req.body?.messages;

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

  if (!conversation.length ||
      conversation.at(-1).role !== 'user') {
    return res.status(400).json({
      error: 'Your latest message must be from you.'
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

app.get('*', (_req, res) => {
  res.sendFile(path.join(publicDirectory, 'index.html'));
});

app.listen(port, () => {
  console.log(`Nova AI running on port ${port}`);
});
