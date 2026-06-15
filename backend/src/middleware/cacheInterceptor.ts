import { Request, Response, NextFunction } from 'express';
import { getLocalEmbedding } from '../config/embedder';
import { pool } from '../config/db';
import { runContextualGuardrail } from '../guardrails/nlpGaurd';

export const SYSTEM_GLOBALS = {
  CURRENT_CACHE_VERSION: 1
};

/**
 * High-performance interception middleware for matching user intents before hitting LLMs
 */
export async function semanticCacheInterceptor(req: Request, res: Response, next: NextFunction): Promise<any> {
  const { query } = req.body;

  if (!query || typeof query !== 'string') {
    return res.status(400).json({ success: false, error: "Invalid payload string property 'query' is required." });
  }

  const startTime = Date.now();

  try {
    // 1. Generate local embedding in server memory (15ms, $0 Cost)
    const queryVector = await getLocalEmbedding(query);
    
    // Format vector to explicit pgvector string syntax: '[0.123,0.456,...]'
    const formattedVector = `[${queryVector.join(',')}]`;

    // 2. Query Postgres vector index with an optimized, production-tested threshold (< 0.18)
    const dbQuery = `
      SELECT id, query_text, response_text, important_keywords, cache_version
      FROM semantic_cache
      WHERE (embedding <=> $1::vector) < 0.18 
        AND cache_version = $2 
        AND expires_at > NOW()
      ORDER BY (embedding <=> $1::vector) ASC
      LIMIT 1;
    `;

    const dbResult = await pool.query(dbQuery, [
      formattedVector,
      SYSTEM_GLOBALS.CURRENT_CACHE_VERSION
    ]);

    // 3. Evaluate Cache Existence
    if (dbResult.rows.length > 0) {
      const cachedRecord = dbResult.rows[0];

      // 4. Run the Dynamic NLP Guardrail Verification
      const isGuardrailPassed = runContextualGuardrail(query, cachedRecord.important_keywords);

      if (isGuardrailPassed) {
        const latencyMs = Date.now() - startTime;
        console.log(`⚡ [Tier 1 CACHE HIT]: Request intercepted and served in ${latencyMs}ms!`);

        // Async Telemetry Log
        pool.query(`
          INSERT INTO pipeline_metrics (query_tier, latency_ms, token_count, actual_cost_usd, baseline_cost_usd)
          VALUES ($1, $2, $3, $4, $5);
        `, ['tier_1', latencyMs, query.split(' ').length + cachedRecord.response_text.split(' ').length, 0.000000, 0.015000])
        .catch(err => console.error("Telemetry failed log:", err));

        return res.status(200).json({
          success: true,
          executionTier: 'tier_1',
          latencyMs,
          responseText: cachedRecord.response_text,
          verifiedKeywords: cachedRecord.important_keywords
        });
      } else {
        console.log(`⚠️ [Guardrail Eviction]: Vector matched, but NLP rules failed verification. Forcing Cache Miss.`);
      }
    }

    // Attach payloads to pass down the pipe
    (req as any).queryVector = queryVector;
    (req as any).pipelineStartTime = startTime;
    
    return next();

  } catch (error) {
    console.error("💥 Critical Failure inside Cache Interceptor Middleware:", error);
    return next();
  }
}