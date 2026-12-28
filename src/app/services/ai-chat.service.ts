import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from 'src/environments/environment';

export interface ChatHistoryMessage {
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
}

export type ChatStreamEvent =
  | { type: 'delta'; text: string }
  | { type: 'done'; model: string; servedModel: string }
  | { type: 'error'; error: string };

interface ChatRequest {
  message: string;
  history?: ChatHistoryMessage[];
}

@Injectable({
  providedIn: 'root'
})
export class AiChatService {
  // TODO: Replace with real AI API endpoint
  private apiUrl = environment.apiUrl;



  constructor(private http: HttpClient) { }

  sendMessage(userMessage: string, history: ChatHistoryMessage[] = []): Observable<string> {
    const payload: ChatRequest = { message: userMessage, history };

    return this.http.post<any>(this.apiUrl, payload).pipe(
      map(res => res.answer)
    );
  }

  streamMessage(userMessage: string, history: ChatHistoryMessage[] = []): Observable<ChatStreamEvent> {
    return new Observable<ChatStreamEvent>(observer => {
      const controller = new AbortController();
      let cancelled = false;

      const parseEvent = (lines: string[]): void => {
        let eventType = 'message';
        const data: string[] = [];
        let hasData = false;

        for (const line of lines) {
          if (!line || line.startsWith(':')) continue;
          const separator = line.indexOf(':');
          const field = separator < 0 ? line : line.slice(0, separator);
          let value = separator < 0 ? '' : line.slice(separator + 1);
          if (value.startsWith(' ')) value = value.slice(1);

          if (field === 'event') eventType = value;
          if (field === 'data') {
            data.push(value);
            hasData = true;
          }
        }

        if (!hasData) return;

        let payload: unknown;
        try {
          payload = JSON.parse(data.join('\n'));
        } catch {
          throw new Error(`Invalid JSON in SSE ${eventType} event`);
        }

        if (eventType === 'delta' && this.isRecord(payload) && typeof payload.text === 'string') {
          observer.next({ type: 'delta', text: payload.text });
        } else if (eventType === 'done' && this.isRecord(payload) &&
                   typeof payload.model === 'string' && typeof payload.servedModel === 'string') {
          observer.next({ type: 'done', model: payload.model, servedModel: payload.servedModel });
        } else if (eventType === 'error' && this.isRecord(payload) && typeof payload.error === 'string') {
          observer.next({ type: 'error', error: payload.error });
        } else if (eventType === 'delta' || eventType === 'done' || eventType === 'error') {
          throw new Error(`Invalid payload in SSE ${eventType} event`);
        }
      };

      let eventLines: string[] = [];
      const consume = (buffer: string, final: boolean): string => {
        let lineStart = 0;
        let lineEnd: number;

        while (lineStart < buffer.length) {
          lineEnd = lineStart;
          while (lineEnd < buffer.length && buffer[lineEnd] !== '\n' && buffer[lineEnd] !== '\r') lineEnd++;
          if (lineEnd === buffer.length) break;
          if (buffer[lineEnd] === '\r' && lineEnd + 1 === buffer.length && !final) break;

          const line = buffer.slice(lineStart, lineEnd);
          const next = lineEnd + (buffer[lineEnd] === '\r' && buffer[lineEnd + 1] === '\n' ? 2 : 1);
          if (line === '') {
            parseEvent(eventLines);
            eventLines = [];
          } else {
            eventLines.push(line);
          }
          lineStart = next;
        }

        const remainder = buffer.slice(lineStart);
        if (final) {
          if (remainder) eventLines.push(remainder);
          parseEvent(eventLines);
          eventLines = [];
          return '';
        }
        return remainder;
      };

      (async () => {
        let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
        try {
          const response = await fetch(this.apiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'text/event-stream' },
            body: JSON.stringify({ message: userMessage, history, stream: true }),
            signal: controller.signal
          });

          if (!response.ok) throw new Error(`Chat request failed with HTTP ${response.status}`);
          if (!response.body) throw new Error('Chat response did not include a stream body');

          reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          let atStreamStart = true;
          const stripLeadingBom = (text: string): string => {
            if (!atStreamStart || text.length === 0) return text;
            atStreamStart = false;
            return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
          };

          while (!cancelled) {
            const result = await reader.read();
            if (result.done) break;
            buffer += stripLeadingBom(decoder.decode(result.value, { stream: true }));
            buffer = consume(buffer, false);
          }

          if (!cancelled) {
            buffer += stripLeadingBom(decoder.decode());
            consume(buffer, true);
            observer.complete();
          }
        } catch (error) {
          if (!cancelled) observer.error(error instanceof Error ? error : new Error(String(error)));
        } finally {
          reader?.releaseLock();
        }
      })();

      return () => {
        cancelled = true;
        controller.abort();
      };
    });
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
  }
}

