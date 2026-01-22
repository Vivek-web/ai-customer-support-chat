import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from 'src/environments/environment';

@Injectable({
  providedIn: 'root'
})
export class AiChatService {
  // TODO: Replace with real AI API endpoint
  private apiUrl = environment.apiUrl;



  constructor(private http: HttpClient) { }

  sendMessage(userMessage: string): Observable<string> {
    const payload = {
      message: userMessage
    };


    return this.http.post<any>(this.apiUrl, payload).pipe(
      map(res => res.answer)

    );
  }
}

