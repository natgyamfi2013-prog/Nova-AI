


const express = require('express');
const app = express();

app.use(express.json({ limit: '1mb' }));

// Allow Netlify to communicate with Render
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }

  next();
});

// Backend health check
app.get('/', (req, res) => {
  res.json({
    status: 'online',
    service: 'Nova AI',
    mode: 'live'
  });
});

// Nova AI chat endpoint
app.post('/api/chat', async (req, res) => {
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

YOUR RESPONSIBILITIES:

- Answer the actual question directly.
- Understand what the user is asking.
- Explain educational topics clearly.
- Help with mathematics and science.
- Assist with writing and creativity.
- Help with programming and technology.
- Remember the context within the conversation.
- Give examples when useful.
- Provide accurate and relevant information.
- Ask questions only when clarification is necessary.

IMPORTANT:
Never replace a direct answer with unrelated motivational advice.
Never give generic tips when the user asks for a definition.
Never pretend to be in preview mode.
Never claim to have completed an action you have not performed.
Never invent information.

RESPONSE STYLE:
Friendly, intelligent, natural, clear and professional.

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
        error: data?.error?.message ||
          'Unable to contact Gemini AI.'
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

    res.json({
      reply,
      mode: 'live'
    });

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
