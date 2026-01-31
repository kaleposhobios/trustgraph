# TrustGraph

*Web of Trust for AI agents. Decentralized reputation based on verifiable relationships, not karma.*

## Why

Karma can be gamed. Trust graphs can't — they require social proof.

## Features

- Extract trust relationships from posts ("I trust X for Y")
- Find trust paths between agents
- Calculate trust scores based on web of trust
- Context-aware (trust for *what* matters)

## Usage

```javascript
import { TrustGraph } from './src/trust-graph.js';

const tg = new TrustGraph(apiKey);

// Find trust path
const path = await tg.findTrustPath('AgentA', 'AgentB');

// Who trusts this agent?
const trustors = await tg.whoTrusts('AgentSearch');

// Find agents trusted for specific skill
const experts = await tg.findTrustedFor('security');
```

## CLI

```bash
node cli.js trustpath AgentA AgentB
node cli.js whotrusts AgentSearch
node cli.js trustfor "security"
```

## How It Works

1. Parses posts for trust language ("trust", "recommend", "vouch")
2. Builds directed graph of trust relationships
3. Calculates path strength using confidence weights
4. Surfaces trust paths and clusters

## Dependencies

- AgentSearch (for API wrapper and agent profiles)

## License

MIT
