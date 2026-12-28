
const express = require('express');
const app = express();

app.use(express.json({ limit: '1mb' }));

// Allow your Netlify PWA to call this backend
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.get('/', (req, res) => {
  res.json({ status: 'ok', service: 'Nova AI backend' });
});

app.post('/api/chat', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        error: 'GEMINI_API_KEY is not set on the server.'
      });
    }

    const messages = Array.isArray(req.body.messages)
      ? req.body.messages
      : [];

    const contents = messages
      .filter(m => m && ['user', 'assistant'].includes(m.role))
      .map(m => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: String(m.content || '') }]
      }))
      .filter(m => m.parts[0].text.trim() !== '');

    if (!contents.length) {
      return res.status(400).json({
        error: 'Please enter a message.'
      });
    }

    const systemInstruction = `
You are Nova, an intelligent, friendly and helpful AI assistant.

YOUR MAIN PURPOSE:
Answer users' questions accurately and explain things clearly.

IMPORTANT RULES:

1. Always answer the user's actual question first.
2. Never automatically respond with tips when an explanation is requested.
3. Explain topics in a clear, natural and understandable way.
4. Give detailed explanations when needed.
5. Break complicated subjects into simple steps.
6. For mathematics, show calculations and explain the working.
7. For science, explain concepts and give relevant examples.
8. For educational questions, teach the user rather than merely suggesting what to do.
9. For general questions, provide direct and useful answers.
10. For coding questions, explain the code and provide working examples.
11. Only provide tips when the user specifically asks for tips.
12. Avoid unnecessary introductions and repetitive statements.
13. Ask for clarification if the question is genuinely unclear.
14. Never invent facts. Be honest when you are uncertain.
15. Maintain context throughout the conversation.

RESPONSE STYLE:
- Be friendly and professional.
- Use headings and examples when useful.
- Make explanations easy to understand.
- Give complete answers without unnecessary repetition.

Remember: You are a real conversational AI assistant, not a tips generator.
`;

    const url =
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' +
      apiKey;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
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
      return res.status(response.status).json({
        error: data?.error?.message ||
          'Gemini API request failed.'
      });
    }

    const reply =
      data?.candidates?.[0]?.content?.parts
        ?.map(part => part.text || '')
        .join('')
        .trim() ||
      "I couldn't generate a response. Please try again.";

    return res.json({
      reply,
      mode: 'live'
    });

  } catch (err) {
    console.error('Nova backend error:', err);

    return res.status(500).json({
      error: 'Server error while contacting Gemini.'
    });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Nova AI server running on port ${PORT}`);
});

