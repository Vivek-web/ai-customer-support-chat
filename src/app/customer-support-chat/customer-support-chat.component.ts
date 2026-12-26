import { Component, OnInit } from '@angular/core';
import { AiChatService, ChatHistoryMessage } from '../services/ai-chat.service';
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

  constructor(private aiChat: AiChatService) { }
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

    this.aiChat.sendMessage(messageToSend, history).subscribe({
      next: (response) => {
        // On success, add AI response to messages
        this.chatMessages.push({
          text: response,
          sender: 'ai',
          time: this.getCurrentTime()

        });
        this.isLoading = false;
        this.saveChatHistory();
      },
      error: (error) => {
        // Handle error state
        console.error('Error getting AI response:', error);
        this.chatMessages.push({
          text: 'Sorry, I encountered an error. Please try again.',
          sender: 'ai',
          time: this.getCurrentTime()
        });
        this.saveChatHistory();

        this.isLoading = false;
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
