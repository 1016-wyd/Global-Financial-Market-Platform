import fetch from 'node-fetch';

const backendUrl = 'http://localhost:8787';

async function verifyIngestion() {
  try {
    const response = await fetch(`${backendUrl}/analysis`);
    if (response.ok) {
      const payload = await response.json();
      const methods = Array.isArray(payload) ? payload : (Array.isArray(payload?.methods) ? payload.methods : []);
      console.log("Successfully fetched analysis methods:", JSON.stringify(methods, null, 2));
      console.log(`Total methods fetched: ${methods.length}`);
      if (payload?.catalog) {
        console.log(`Catalog groups available: ${Object.keys(payload.catalog).join(", ")}`);
      }
    } else {
      const errorData = await response.json();
      console.error("Failed to fetch analysis methods:", errorData);
    }
  } catch (error) {
    console.error("Error verifying ingestion:", error);
  }
}

verifyIngestion();
