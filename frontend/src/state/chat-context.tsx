import { createContext, useContext, type ReactNode } from 'react'
import { useChat, type UseChatReturn } from '@/hooks/useChat'

const ChatContext = createContext<UseChatReturn | null>(null)

/**
 * Hosts the chat hook at App level so background streams survive
 * navigation between sections. Without this, leaving /chat would
 * unmount useChat and abort every in-flight stream.
 */
export function ChatProvider({ children }: { children: ReactNode }) {
  const chat = useChat()
  return <ChatContext.Provider value={chat}>{children}</ChatContext.Provider>
}

export function useChatStore(): UseChatReturn {
  const ctx = useContext(ChatContext)
  if (!ctx) throw new Error('useChatStore must be used within ChatProvider')
  return ctx
}
