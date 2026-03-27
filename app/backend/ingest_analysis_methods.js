import fetch from 'node-fetch';
import { analysisMethodSeeds } from "./services/causalCatalog.js";

const backendUrl = 'http://localhost:8787';

async function ingestAnalysisMethods() {
  for (const method of analysisMethodSeeds) {
    try {
      const response = await fetch(`${backendUrl}/analysis`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(method),
      });

      if (response.ok) {
        console.log(`Successfully ingested method: ${method.name}`);
      } else {
        const errorData = await response.json();
        console.error(`Failed to ingest method ${method.name}:`, errorData);
      }
    } catch (error) {
      console.error(`Error ingesting method ${method.name}:`, error);
    }
  }
}

ingestAnalysisMethods();
