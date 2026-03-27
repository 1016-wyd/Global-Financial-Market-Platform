import fetch from 'node-fetch';

const backendUrl = 'http://localhost:8787'; // Assuming backend runs on port 8787

async function ingestNews(newsItem) {
  try {
    const response = await fetch(`${backendUrl}/library/evidence`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        type: 'news',
        title: newsItem.title,
        url: newsItem.url,
        text: newsItem.text,
        metadata: newsItem.metadata,
      }),
    });

    if (response.ok) {
      const result = await response.json();
      console.log(`News ingested successfully: ${result.id}`);
    } else {
      const error = await response.json();
      console.error(`Failed to ingest news: ${response.status} ${response.statusText}`, error);
    }
  } catch (error) {
    console.error('Error ingesting news:', error);
  }
}

// Example usage:
async function addSampleNews() {
  const sampleNews1 = {
    title: '中国央行降息，刺激经济增长',
    url: 'http://example.com/china-rate-cut',
    text: '中国人民银行宣布下调主要利率，旨在提振经济。',
    metadata: { country: 'China', topic: 'interest_rate_hike', sentiment: 'positive' },
  };

  const sampleNews2 = {
    title: '美联储主席暗示未来可能加息',
    url: 'http://example.com/fed-hike-hint',
    text: '美联储主席在最新讲话中表示，通胀压力可能导致未来进一步加息。',
    metadata: { country: 'USA', topic: 'interest_rate_hike', sentiment: 'neutral' },
  };

  const sampleNews3 = {
    title: '全球主要央行关注通胀，加息预期升温',
    url: 'http://example.com/global-inflation-hike',
    text: '多国央行正密切关注全球通胀趋势，市场普遍预期未来将有更多加息行动。',
    metadata: { country: 'International', topic: 'interest_rate_hike', sentiment: 'negative' },
  };

  await ingestNews(sampleNews1);
  await ingestNews(sampleNews2);
  await ingestNews(sampleNews3);
}

// You can run this function to add sample news
addSampleNews();

export { ingestNews, addSampleNews };
