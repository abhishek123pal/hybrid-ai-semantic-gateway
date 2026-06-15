import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { initLocalEmbedder } from './config/embedder';
import { semanticCacheInterceptor, SYSTEM_GLOBALS } from './middleware/cacheInterceptor';
// 🛠️ Typo Fix: सुनिश्चित करें कि स्पेलिंग आपके फोल्डर से मैच करे (nlpGuard या nlpGaurd)
import { extractDynamicKeywords } from './guardrails/nlpGaurd'; 
// 🚀 FIXED IMPORT: पुराने नॉन-स्ट्रीम फंक्शन को हटाकर नया स्ट्रीमिंग इंजन इम्पोर्ट किया
import { executeTier2StreamingRAG } from './orchestrator/geminiEngine'; 
import { pool } from './config/db';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'healthy', timestamp: new Date() });
});

// Seed route (Caching validation के लिए बिल्कुल सेम है)
app.post('/api/admin/seed-cache', async (req, res) => {
  const { queryText, responseText } = req.body;
  try {
    const vector = await initLocalEmbedder().then(() => require('./config/embedder').getLocalEmbedding(queryText));
    const keywords = extractDynamicKeywords(responseText);

    await pool.query(`
      INSERT INTO semantic_cache (query_text, response_text, embedding, important_keywords, cache_version)
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (query_text) DO NOTHING;
    `, [queryText, responseText, JSON.stringify(vector), keywords, SYSTEM_GLOBALS.CURRENT_CACHE_VERSION]);

    res.status(200).json({ success: true, message: "Testing asset seeded successfully.", extractedKeywords: keywords });
  } catch (err) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

/**
 * LIVE PRIMARY ROUTE (Streaming Architecture Enabled)
 * अगर कैशे मिस (Tier 1 Miss) होता है, तो यह कनेक्शन को खुला रखकर 
 * क्लाइंट को सीधे वर्ड-बाय-वर्ड डेटा स्ट्रीम करना शुरू कर देता है।
 */
app.post('/api/query', semanticCacheInterceptor, async (req: express.Request, res: express.Response) => {
  const { query } = req.body;
  const startTime = (req as any).pipelineStartTime || Date.now();

  try {
    // 📌 CRITICAL: Use writeHead to force raw protocol compliance over standard Express abstractions
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform', // 'no-transform' breaks proxy compressions
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no' // 🚀 Forces NGINX / Gateway layer to flush chunks instantly
    });

    // Run the streaming execution pipeline
    await executeTier2StreamingRAG(query, res, startTime);

  } catch (error) {
    console.error("💥 Route streaming failure:", error);
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: "Gateway streaming initialization failed." }));
    }
  }
});
async function startServer() {
  try {
    await initLocalEmbedder();
    app.listen(PORT, () => {
      console.log(`🚀 [AI Gateway Server]: Running live on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error('💥 Failed to initialize infrastructure:', error);
    process.exit(1);
  }
}

startServer();