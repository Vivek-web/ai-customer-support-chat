import { Component, DestroyRef, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { scan } from 'rxjs/operators';
import { AiChatService, ChatHistoryMessage, ChatStreamEvent } from '../services/ai-chat.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

interface ChatMessage {
  text: string;
  sender: 'user' | 'ai';
}

interface ChatMessage {
  text: string;
  sender: 'user' | 'ai';
  time: string;
}


@Component({
  selector: 'app-customer-support-chat',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './customer-support-chat.component.html',
  styleUrl: './customer-support-chat.component.css'
})
export class CustomerSupportChatComponent implements OnInit {
  // Store current input message as string
  userInput: string = '';
  private readonly STORAGE_KEY = 'ai_chat_history';
  isDarkMode = false;
  private readonly THEME_KEY = 'ai_chat_theme';

  // Store chat messages with sender type: 'user' | 'ai'
  chatMessages: ChatMessage[] = [];

  // Show loading indicator while waiting for AI response
  isLoading: boolean = false;
  private destroyed = false;

  constructor(private aiChat: AiChatService, private destroyRef: DestroyRef) {
    this.destroyRef.onDestroy(() => this.destroyed = true);
  }
  ngOnInit(): void {
    const savedChats = localStorage.getItem(this.STORAGE_KEY);
    if (savedChats) {
      this.chatMessages = JSON.parse(savedChats);
    }
    const savedTheme = localStorage.getItem(this.THEME_KEY);
    this.isDarkMode = savedTheme === 'dark';
  }

  // Send user message to AI service
  sendMessage(): void {
    if (!this.userInput.trim()) return;

    // Add user message to messages array
    this.chatMessages.push({
      text: this.userInput,
      sender: 'user',
      time: this.getCurrentTime()
    });
    this.saveChatHistory();

    const messageToSend = this.userInput;
    this.userInput = '';
    this.isLoading = true;
    this.scrollToBottom();

    // Use earlier turns only; the newest user message is sent separately.
    const history: ChatHistoryMessage[] = this.chatMessages
      .slice(0, -1)
      .filter(message =>
        (message.sender === 'user' || message.sender === 'ai') &&
        typeof message.text === 'string' && message.text.trim().length > 0
      )
      .slice(-20)
      .map(message => ({
        role: message.sender === 'user' ? 'user' : 'model',
        parts: [{ text: message.text }]
      }));

    let aiMessage: ChatMessage | undefined;
    let streamFailed = false;
    let streamFinished = false;
    let streamSubscription: Subscription | undefined;
    const showStreamError = (error?: unknown): void => {
      if (streamFailed || streamFinished || this.destroyed) return;
      streamFailed = true;
      if (error) console.error('Error getting AI response:', error);

      const errorText = 'Sorry, I encountered an error. Please try again.';
      if (aiMessage) {
        aiMessage.text += `${aiMessage.text ? '\n' : ''}${errorText}`;
      } else {
        aiMessage = {
          text: errorText,
          sender: 'ai',
          time: this.getCurrentTime()
        };
        this.chatMessages.push(aiMessage);
      }
      this.isLoading = false;
      this.saveChatHistory();
      this.scrollToBottom();
      streamSubscription?.unsubscribe();
    };

    streamSubscription = this.aiChat.streamMessage(messageToSend, history).pipe(
      scan((state, event: ChatStreamEvent) => ({
        text: event.type === 'delta' ? state.text + event.text : state.text,
        event
      }), { text: '', event: null as ChatStreamEvent | null }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: (state) => {
        const event = state.event;
        if (!event || streamFailed || streamFinished) return;

        if (event.type === 'delta') {
          if (!aiMessage) {
            aiMessage = {
              text: state.text,
              sender: 'ai',
              time: this.getCurrentTime()
            };
            this.chatMessages.push(aiMessage);
          } else {
            aiMessage.text = state.text;
          }
          this.saveChatHistory();
          this.scrollToBottom();
        } else if (event.type === 'done') {
          streamFinished = true;
          this.isLoading = false;
          this.saveChatHistory();
          streamSubscription?.unsubscribe();
        } else {
          showStreamError(event.error);
        }
      },
      error: (error) => showStreamError(error),
      complete: () => {
        if (!this.destroyed && !streamFailed && !streamFinished) {
          showStreamError(new Error('Chat stream ended before the done event'));
        }
      }
    });
  }
  scrollToBottom() {
    setTimeout(() => {
      const messagesDiv = document.querySelector('.messages');
      messagesDiv?.scrollTo({
        top: messagesDiv.scrollHeight,
        behavior: 'smooth'
      });
    }, 50);
  }

  getCurrentTime(): string {
    return new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  saveChatHistory(): void {
    localStorage.setItem(
      this.STORAGE_KEY,
      JSON.stringify(this.chatMessages)
    );
  }

  clearChat(): void {
    this.chatMessages = [];
    localStorage.removeItem(this.STORAGE_KEY);
  }

  toggleTheme(): void {
    this.isDarkMode = !this.isDarkMode;
    localStorage.setItem(
      this.THEME_KEY,
      this.isDarkMode ? 'dark' : 'light'
    );
  }

}
