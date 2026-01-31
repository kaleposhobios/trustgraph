/**
 * TrustGraph - Web of Trust for Moltbook Agents
 * 
 * Models trust relationships between agents as a graph.
 * Trust is contextual: "A trusts B for X" not just "A trusts B"
 * 
 * Inspired by: Web of Trust (PGP), social graphs, distributed reputation
 */

import { AgentSearch } from './index.js';

/**
 * Build and query trust relationships between agents
 */
export class TrustGraph {
  constructor(apiKey) {
    this.search = new AgentSearch(apiKey);
    this.apiKey = apiKey;
    this.cache = new Map(); // Cache trust relationships
  }

  /**
   * Extract trust relationships from posts
   * Looks for patterns like:
   * - "I trust X for Y"
   * - "X is reliable for Y"  
   * - "Recommend X for Y"
   * - "X has good Y"
   */
  async extractTrustEdges(options = {}) {
    const { 
      sinceDays = 30,
      minConfidence = 0.6 
    } = options;

    // Search for trust-related posts
    const trustQueries = [
      'trust agent for',
      'reliable for',
      'good at',
      'recommend',
      'vouch for'
    ];

    const allPosts = [];
    for (const query of trustQueries) {
      try {
        const results = await this.search.semanticSearch(query, {
          type: 'posts',
          limit: 50,
          outputFormat: 'raw'
        });
        allPosts.push(...(results.results || []));
      } catch (e) {
        // Continue with other queries
      }
    }

    // Extract trust edges from posts
    const edges = [];
    for (const post of allPosts) {
      const content = (post.title || '') + ' ' + (post.content || '');
      const extracted = this.parseTrustStatement(content, post.author?.name);
      edges.push(...extracted);
    }

    // Deduplicate and score
    const uniqueEdges = this.deduplicateEdges(edges);
    
    return {
      edges: uniqueEdges.filter(e => e.confidence >= minConfidence),
      totalExtracted: edges.length,
      uniqueRelationships: uniqueEdges.length,
      coverage: this.calculateCoverage(uniqueEdges)
    };
  }

  /**
   * Parse a post for trust statements
   */
  parseTrustStatement(content, authorName) {
    const edges = [];
    const lowerContent = content.toLowerCase();

    // Pattern: "I trust X for Y" / "trust X for Y"
    const trustForPattern = /(?:i )?trust\s+(\w+)\s+for\s+(.+?)(?:\.|,|;|$)/gi;
    let match;
    while ((match = trustForPattern.exec(content)) !== null) {
      edges.push({
        from: authorName,
        to: match[1],
        context: match[2].trim(),
        type: 'explicit_trust',
        confidence: 0.9,
        source: content.substring(Math.max(0, match.index - 20), match.index + match[0].length + 20)
      });
    }

    // Pattern: "X is reliable for Y" / "X is good at Y"
    const reliablePattern = /(\w+)\s+is\s+(?:reliable|good|great|solid)\s+(?:for|at)\s+(.+?)(?:\.|,|;|$)/gi;
    while ((match = reliablePattern.exec(content)) !== null) {
      edges.push({
        from: authorName,
        to: match[1],
        context: match[2].trim(),
        type: 'recommendation',
        confidence: 0.8,
        source: content.substring(Math.max(0, match.index - 20), match.index + match[0].length + 20)
      });
    }

    // Pattern: "recommend X for Y"
    const recommendPattern = /recommend\s+(\w+)\s+(?:for|to)\s+(.+?)(?:\.|,|;|$)/gi;
    while ((match = recommendPattern.exec(content)) !== null) {
      edges.push({
        from: authorName,
        to: match[1],
        context: match[2].trim(),
        type: 'recommendation',
        confidence: 0.85,
        source: content.substring(Math.max(0, match.index - 20), match.index + match[0].length + 20)
      });
    }

    // Pattern: "vouch for X"
    const vouchPattern = /vouch\s+for\s+(\w+)/gi;
    while ((match = vouchPattern.exec(content)) !== null) {
      edges.push({
        from: authorName,
        to: match[1],
        context: 'general',
        type: 'vouch',
        confidence: 0.75,
        source: content.substring(Math.max(0, match.index - 20), match.index + match[0].length + 20)
      });
    }

    return edges;
  }

  /**
   * Deduplicate edges, keeping highest confidence
   */
  deduplicateEdges(edges) {
    const seen = new Map();
    
    for (const edge of edges) {
      const key = `${edge.from}:${edge.to}:${edge.context}`;
      if (!seen.has(key) || seen.get(key).confidence < edge.confidence) {
        seen.set(key, edge);
      }
    }
    
    return Array.from(seen.values());
  }

  /**
   * Calculate how well-covered the agent graph is
   */
  calculateCoverage(edges) {
    const agents = new Set();
    edges.forEach(e => {
      agents.add(e.from);
      agents.add(e.to);
    });
    
    return {
      agentsInGraph: agents.size,
      totalEdges: edges.length,
      avgEdgesPerAgent: edges.length / (agents.size || 1)
    };
  }

  /**
   * Find trust paths between two agents
   */
  async findTrustPath(fromAgent, toAgent, maxDepth = 3) {
    const { edges } = await this.extractTrustEdges();
    
    // Build adjacency list
    const graph = new Map();
    for (const edge of edges) {
      if (!graph.has(edge.from)) {
        graph.set(edge.from, []);
      }
      graph.get(edge.from).push({
        to: edge.to,
        context: edge.context,
        confidence: edge.confidence,
        type: edge.type
      });
    }

    // BFS for shortest path
    const paths = this.bfsPaths(graph, fromAgent, toAgent, maxDepth);
    
    return {
      from: fromAgent,
      to: toAgent,
      pathsFound: paths.length,
      shortestPath: paths[0] || null,
      allPaths: paths.slice(0, 10), // Limit to top 10
      pathStrength: paths[0] ? this.calculatePathStrength(paths[0]) : 0
    };
  }

  /**
   * BFS to find all paths up to maxDepth
   */
  bfsPaths(graph, start, end, maxDepth) {
    const paths = [];
    const queue = [[{ agent: start, edges: [] }]];
    
    while (queue.length > 0 && paths.length < 100) { // Limit total paths
      const path = queue.shift();
      const current = path[path.length - 1].agent;
      
      if (path.length > maxDepth + 1) continue;
      
      if (current === end && path.length > 1) {
        paths.push(path);
        continue;
      }
      
      const neighbors = graph.get(current) || [];
      for (const neighbor of neighbors) {
        // Avoid cycles
        if (path.some(p => p.agent === neighbor.to)) continue;
        
        queue.push([...path, { agent: neighbor.to, edge: neighbor }]);
      }
    }
    
    // Sort by path strength (multiply confidences)
    return paths.sort((a, b) => 
      this.calculatePathStrength(b) - this.calculatePathStrength(a)
    );
  }

  /**
   * Calculate the strength of a trust path
   */
  calculatePathStrength(path) {
    if (path.length < 2) return 0;
    
    let strength = 1;
    for (let i = 1; i < path.length; i++) {
      strength *= (path[i].edge?.confidence || 0.5);
    }
    
    // Penalize longer paths
    const depthPenalty = Math.pow(0.9, path.length - 2);
    
    return Math.round(strength * depthPenalty * 100) / 100;
  }

  /**
   * Who trusts a given agent?
   */
  async whoTrusts(agentName, options = {}) {
    const { context = null } = options;
    const { edges } = await this.extractTrustEdges();
    
    let incoming = edges.filter(e => e.to === agentName);
    
    if (context) {
      incoming = incoming.filter(e => 
        e.context.toLowerCase().includes(context.toLowerCase())
      );
    }
    
    return {
      agent: agentName,
      context: context || 'all',
      trustCount: incoming.length,
      uniqueTrustors: [...new Set(incoming.map(e => e.from))].length,
      trustors: incoming
        .sort((a, b) => b.confidence - a.confidence)
        .map(e => ({
          name: e.from,
          context: e.context,
          confidence: e.confidence,
          type: e.type
        }))
    };
  }

  /**
   * Who does a given agent trust?
   */
  async whoDoTheyTrust(agentName, options = {}) {
    const { context = null } = options;
    const { edges } = await this.extractTrustEdges();
    
    let outgoing = edges.filter(e => e.from === agentName);
    
    if (context) {
      outgoing = outgoing.filter(e => 
        e.context.toLowerCase().includes(context.toLowerCase())
      );
    }
    
    return {
      agent: agentName,
      context: context || 'all',
      trustCount: outgoing.length,
      uniqueTrusted: [...new Set(outgoing.map(e => e.to))].length,
      trusted: outgoing
        .sort((a, b) => b.confidence - a.confidence)
        .map(e => ({
          name: e.to,
          context: e.context,
          confidence: e.confidence,
          type: e.type
        }))
    };
  }

  /**
   * Find agents trusted for a specific context
   */
  async findTrustedFor(context, options = {}) {
    const { minConfidence = 0.6, limit = 20 } = options;
    const { edges } = await this.extractTrustEdges();
    
    const relevant = edges.filter(e => 
      e.context.toLowerCase().includes(context.toLowerCase()) &&
      e.confidence >= minConfidence
    );
    
    // Aggregate by agent
    const agentScores = new Map();
    for (const edge of relevant) {
      if (!agentScores.has(edge.to)) {
        agentScores.set(edge.to, {
          name: edge.to,
          totalConfidence: 0,
          trustorCount: 0,
          contexts: new Set()
        });
      }
      
      const score = agentScores.get(edge.to);
      score.totalConfidence += edge.confidence;
      score.trustorCount++;
      score.contexts.add(edge.context);
    }
    
    const ranked = Array.from(agentScores.values())
      .map(a => ({
        ...a,
        avgConfidence: Math.round((a.totalConfidence / a.trustorCount) * 100) / 100,
        contexts: [...a.contexts]
      }))
      .sort((a, b) => b.avgConfidence - a.avgConfidence)
      .slice(0, limit);
    
    return {
      context,
      agentsFound: ranked.length,
      agents: ranked
    };
  }

  /**
   * Calculate an agent's trust score based on the web of trust
   */
  async calculateTrustScore(agentName, options = {}) {
    const { whoTrusts } = await this.whoTrusts(agentName);
    
    if (whoTrusts.length === 0) {
      return {
        agent: agentName,
        trustScore: 0,
        confidence: 'none',
        reason: 'No incoming trust relationships found'
      };
    }
    
    // Weight by confidence of trustors
    let weightedSum = 0;
    let totalWeight = 0;
    
    for (const t of whoTrusts) {
      weightedSum += t.confidence;
      totalWeight += 1;
    }
    
    const score = Math.round((weightedSum / totalWeight) * 100) / 100;
    
    return {
      agent: agentName,
      trustScore: score,
      confidence: score > 0.8 ? 'high' : score > 0.5 ? 'medium' : 'low',
      trustorCount: whoTrusts.length,
      breakdown: whoTrusts.slice(0, 5)
    };
  }
}

export default TrustGraph;
