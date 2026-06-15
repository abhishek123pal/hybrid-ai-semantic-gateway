import { GoogleGenerativeAI } from '@google/generative-ai';
import { pool } from '../config/db';
import dotenv from 'dotenv';
import { Response } from 'express';

dotenv.config(); 

if (!process.env.GEMINI_API_KEY) {
  throw new Error("❌ GEMINI_API_KEY environmental variable is missing!");
}

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

/**
 * Executes a live cloud LLM fallback, streaming tokens straight to the client via SSE
 */
export async function executeTier2StreamingRAG(query: string, res: Response, startTime: number): Promise<void> {
  try {
    const systemPrompt = `You are a high-performance corporate data agent. 
    Answer the user's inquiry accurately, concisely, and professionally.
    User Query: "${query}"`;

    const resultStream = await model.generateContentStream(systemPrompt);
    
    let completeResponseText = '';
    let isFirstByte = true;
    let ttfbMs = 0;

    // Iterate through tokens as they arrive live from the cloud
    for await (const chunk of resultStream.stream) {
      // ⏱️ CAPTURE TIME TO FIRST BYTE (TTFB)
      if (isFirstByte) {
        ttfbMs = Date.now() - startTime;
        isFirstByte = false;
        console.log(`⏱️  [Streaming Metrics] TTFB (Time to First Byte): ${ttfbMs}ms`);
      }

      const chunkText = chunk.text();
      completeResponseText += chunkText;
      res.write(`data: ${JSON.stringify({ chunk: chunkText })}\n\n`);
    }

    const totalTimeMs = Date.now() - startTime;
    console.log(`🏁 [Streaming Metrics] Stream Complete! Total Duration: ${totalTimeMs}ms`);

    // --- Isolated Telemetry Block ---
    try {
      const tokenMetadata = await model.countTokens(systemPrompt + completeResponseText);
      const totalTokens = tokenMetadata.totalTokens || 0;
      const ACTUAL_COST_PER_TOKEN = 0.000000075; 
      const BASELINE_GPT4O_COST_PER_TOKEN = 0.000005000;

      // Update database with totalTimeMs to log accurate operational metrics
      await pool.query(`
        INSERT INTO pipeline_metrics (query_tier, latency_ms, token_count, actual_cost_usd, baseline_cost_usd)
        VALUES ($1, $2, $3, $4, $5);
      `, ['tier_2', totalTimeMs, totalTokens, totalTokens * ACTUAL_COST_PER_TOKEN, totalTokens * BASELINE_GPT4O_COST_PER_TOKEN]);
    } catch (dbErr) {
      console.warn("⚠️ Telemetry failed to log to DB:", dbErr);
    }

    res.write(`data: [DONE]\n\n`);
    res.end();

  } catch (error) {
    console.error("💥 Critical Cloud Streaming Engine Failure:", error);
    res.write(`data: ${JSON.stringify({ error: "Streaming chunk failed down-circuit." })}\n\n`);
    res.end();
  }
}