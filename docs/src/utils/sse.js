// Read OpenAI-compatible SSE or NDJSON response streams.
function emitChunk(chunk, onDelta) {
    const content = chunk.choices?.[0]?.delta?.content
        ?? chunk.choices?.[0]?.message?.content
        ?? chunk.choices?.[0]?.text;
    if (typeof content === 'string' && content) return onDelta(content) !== false;
    return true;
}

function parsePayload(payload, onDelta) {
    const trimmed = payload.trim();
    if (!trimmed || trimmed === '[DONE]') return true;

    let chunk;
    try {
        chunk = JSON.parse(trimmed);
    } catch (_) {
        return true;
    }
    return emitChunk(chunk, onDelta);
}

export async function readOpenAIStream(response, onDelta) {
    if (!response?.body || typeof response.body.getReader !== 'function') {
        throw new Error('API 未返回可读取的流式响应');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    const isNdjson = (response.headers?.get('content-type') || '').toLowerCase().includes('application/x-ndjson');
    let buffer = '';

    const consumeSSEEvents = flush => {
        const events = [];
        const delimiter = /\r\n\r\n|\n\n|\r\r/;
        let match;
        while ((match = delimiter.exec(buffer))) {
            events.push(buffer.slice(0, match.index));
            buffer = buffer.slice(match.index + match[0].length);
        }
        if (flush && buffer.trim()) {
            events.push(buffer);
            buffer = '';
        }

        for (const event of events) {
            const data = event.split(/\r\n|\r|\n/)
                .filter(line => line.startsWith('data:'))
                .map(line => line.slice(5).replace(/^ /, ''))
                .join('\n');
            if (parsePayload(data, onDelta) === false) return false;
        }
        return true;
    };

    const consumeNdjsonLines = flush => {
        const lines = buffer.split(/\r\n|\r|\n/);
        buffer = flush ? '' : lines.pop();
        for (const line of lines) {
            const payload = line.startsWith('data:') ? line.slice(5).trimStart() : line;
            if (parsePayload(payload, onDelta) === false) return false;
        }
        return true;
    };

    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const shouldContinue = isNdjson ? consumeNdjsonLines(false) : consumeSSEEvents(false);
            if (!shouldContinue) {
                await reader.cancel();
                return false;
            }
        }

        buffer += decoder.decode();
        const completed = isNdjson ? consumeNdjsonLines(true) : consumeSSEEvents(true);
        return completed;
    } finally {
        reader.releaseLock();
    }
}
